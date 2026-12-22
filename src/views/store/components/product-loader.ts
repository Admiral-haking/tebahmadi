"use server";

import {catalogPrices,reducedPrice} from "@/campaigns/catalog";
import ProductModel, { type ProductDocument } from "@/catalog/models/Product";
import { effectiveUnitPrice } from "@/catalog/services/productService";
import { subtreeIds } from "@/catalog/services/categoryService";
import MediaModel from "@/media/models/Media";
import { connectMongoose } from "@/lib/mongoose";
import type { ProductCardProps } from "@/components/product";
import { Types, type PipelineStage } from "mongoose";
import type { RawSearchParams } from "./search-params";
import { isMongoConfigured, queryPreviewStoreProducts } from "@/lib/preview-fallback";
import { normalizePersianText } from "@/lib/format";
import { inStockPriceRange } from "./price-range";

const STORE_PAGE_SIZE = 24;

type AggregatedProduct = {
  _id: Types.ObjectId;
  slug: string;
  title: string;
  brand?: string;
  activeVariants?: VariantProjection[];
  variants?: VariantProjection[];
  attrs?: Map<string, unknown> | Record<string, unknown>;
  minPrice?: number | null;
  maxPrice?: number | null;
  minPriceMissing?: number;
  createdAt?: Date;
  primaryMediaId?: Types.ObjectId;
};

type VariantProjection = ProductDocument["variants"][number];

type SortOption = "newest" | "expensive" | "cheapest";

type LoadStoreProductsContext = {
  activeCategoryId: string;
  productTypeIds: string[];
};

function singleValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}

function parsePage(value: string | string[] | undefined): number {
  const raw = singleValue(value);
  const parsed = raw ? Number(raw) : NaN;
  if (!Number.isFinite(parsed) || parsed < 1) {
    return 1;
  }
  return Math.floor(parsed);
}

function parseSort(value: string | string[] | undefined): SortOption {
  const raw = singleValue(value);
  if (raw === "expensive" || raw === "cheapest") {
    return raw;
  }
  return "newest";
}

function extractAttrFilters(params: RawSearchParams): Record<string, string[]> {
  const filters: Record<string, string[]> = {};
  Object.entries(params).forEach(([key, value]) => {
    if (!key.startsWith("attr.")) {
      return;
    }
    const attrKey = key.slice(5);
    const list = Array.isArray(value) ? value : value ? [value] : [];
    const sanitized = list
      .map((item) => `${item}`.trim())
      .filter((item) => item.length > 0);
    if (sanitized.length > 0) {
      filters[attrKey] = sanitized;
    }
  });
  return filters;
}

function buildQuery(
  searchParams: RawSearchParams,
  categoryIds: Types.ObjectId[] | undefined,
  options: {
    invalidCategory?: boolean;
    productTypeIds?: Types.ObjectId[];
  } = {},
): { query: Record<string, unknown>; searchTerm?: string } {
  const baseQuery: Record<string, unknown> = {
    status: "active",
  };

  if (options.invalidCategory) {
    return { query: { ...baseQuery, _id: { $exists: false } } };
  }

  const query: Record<string, unknown> = { ...baseQuery };

  if (options.productTypeIds && options.productTypeIds.length > 0) {
    query.productTypeId =
      options.productTypeIds.length === 1
        ? options.productTypeIds[0]
        : { $in: options.productTypeIds };
  }

  if (categoryIds && categoryIds.length > 0) {
    query.categories = { $in: categoryIds };
  }

  const rawSearchTerm = singleValue(searchParams.q)?.trim();
  const searchTerm = rawSearchTerm ? normalizePersianText(rawSearchTerm).replace(/[ \t]+/g, " ").trim() : undefined;
  if (searchTerm) {
    query.$text = { $search: searchTerm };
  }

  const attrFilters = extractAttrFilters(searchParams);
  const andFilters: Record<string, unknown>[] = [];

  Object.entries(attrFilters).forEach(([key, values]) => {
    if (values.length === 0) {
      return;
    }
    if (key === "color") {
      andFilters.push({
        $or: [
          { "variants.colorKey": { $in: values } },
          { [`attrs.${key}`]: { $in: values } },
        ],
      });
      return;
    }
    if (key === "colorFamily") {
      andFilters.push({
        $or: [
          { "variants.colorFamily": { $in: values } },
          { [`attrs.${key}`]: { $in: values } },
        ],
      });
      return;
    }
    if (key === "size") {
      andFilters.push({
        $or: [
          values.length > 1
            ? { [`attrs.${key}`]: { $in: values } }
            : { [`attrs.${key}`]: values[0] },
          {
            variants: {
              $elemMatch: {
                active: true,
                attributeValues: {
                  $elemMatch: {
                    key,
                    value: values.length > 1 ? { $in: values } : values[0],
                  },
                },
              },
            },
          },
        ],
      });
      return;
    }
    if (values.length > 1) {
      query[`attrs.${key}`] = { $in: values };
    } else {
      [query[`attrs.${key}`]] = values;
    }
  });

  if (andFilters.length > 0) {
    query.$and = [
      ...((query.$and as Record<string, unknown>[]) ?? []),
      ...andFilters,
    ];
  }

  return { query, searchTerm };
}

// Compute stages: derive active variants, price range and inventory total, then
// drop products that have no in-stock active variants so out-of-stock items
// ("عدم موجودی") never appear in store listings.
function buildComputeStages(prices:Map<string,number>,discountOnly=false,now=new Date()): PipelineStage[] {
  return [
    {
      $addFields: {
        activeVariants: {
          $filter: {
            input: "$variants",
            as: "variant",
            cond: { $eq: ["$$variant.active", true] },
          },
        },
      },
    },
    {
      $addFields: {
        activeVariants: {
          $map: {
            input:"$activeVariants", as:"variant", in: {
              $mergeObjects:["$$variant",{
                campaignEffectivePrice:{
                  $let:{vars:{
                    campaign:{$first:{$filter:{
                      input:{$literal:Array.from(prices,([sku,price])=>({sku,price}))},
                      as:"campaign",cond:{$eq:["$$campaign.sku","$$variant.sku"]}
                    }}},
                    ordinary:{$cond:[{$and:[
                      {$gt:["$$variant.offer.amount",0]},
                      {$lte:[{$ifNull:["$$variant.offer.startsAt",now]},now]},
                      {$gt:[{$ifNull:["$$variant.offer.endsAt",now]},now]}
                    ]},{$max:[0,{$subtract:["$$variant.price.amount","$$variant.offer.amount"]}]},"$$variant.price.amount"]}
                  },in:{$cond:[{$and:[
                    {$in:["$$variant.price.model",["fixed","per_unit"]]},
                    {$gt:[{$ifNull:["$$variant.inventory.quantity",0]},0]},
                    {$lt:["$$campaign.price","$$ordinary"]}
                  ]},"$$campaign.price","$$ordinary"]}
                  }
                }
              }]
            }
          }
        }
      }
    },
    ...(discountOnly?[{$addFields:{activeVariants:{$map:{
      input:"$activeVariants",as:"variant",in:{$mergeObjects:["$$variant",{
        campaignDiscounted:{$and:[
          {$gt:[{$ifNull:["$$variant.inventory.quantity",0]},0]},
          {$or:[
            {$lt:["$$variant.campaignEffectivePrice","$$variant.price.amount"]},
            {$and:[
              {$gt:["$$variant.offer.amount",0]},
              {$lte:[{$ifNull:["$$variant.offer.startsAt",now]},now]},
              {$gt:[{$ifNull:["$$variant.offer.endsAt",now]},now]}
            ]}
          ]}
        ]}
      }]}
    }}}}]:[]),
    {
      $addFields: {
        minPrice: inStockPriceRange("$$variant.campaignEffectivePrice", "min"),
        maxPrice: inStockPriceRange("$$variant.campaignEffectivePrice", "max"),
        inventoryTotal: {
          $sum: {
            $map: {
              input: "$activeVariants",
              as: "variant",
              in: { $ifNull: ["$$variant.inventory.quantity", 0] },
            },
          },
        },
      },
    },
    ...(discountOnly?[{$match:{"activeVariants.campaignDiscounted":true}}]:[]),
    {
      $addFields: {
        minPriceMissing: {
          $cond: [{ $ifNull: ["$minPrice", false] }, 0, 1],
        },
      },
    },
    {
      $match: { inventoryTotal: { $gt: 0 } },
    },
  ];
}

function buildSortStage(sort: SortOption, hasSearch: boolean): PipelineStage {
  if (hasSearch) {
    return {
      $sort: {
        textScore: { $meta: "textScore" },
        createdAt: -1,
      } as PipelineStage.Sort["$sort"],
    };
  }

  if (sort === "expensive") {
    return { $sort: { minPriceMissing: 1, minPrice: -1, createdAt: -1 } };
  }

  if (sort === "cheapest") {
    return { $sort: { minPriceMissing: 1, minPrice: 1, createdAt: -1 } };
  }

  return { $sort: { createdAt: -1 } };
}

function toPlainAttrs(
  value: Map<string, unknown> | Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!value) {
    return {};
  }
  if (value instanceof Map) {
    return Object.fromEntries(value.entries());
  }
  return value;
}

export async function formatFinalProduct(
  product: AggregatedProduct,
  mediaMap: Map<
    string,
    {
      originalId?: Types.ObjectId;
      mobileId?: Types.ObjectId;
      thumbId?: Types.ObjectId;
    }
  >,
  prices:Map<string,number>=new Map(),
): Promise<ProductCardProps> {
  const variants = Array.isArray(product.activeVariants)
    ? product.activeVariants
    : [];
  const now = new Date();
  let selectedFinalPrice = Number.POSITIVE_INFINITY;
  let selectedBasePrice: number | undefined;
  let selectedDiscountPercent: number | undefined;
  let inventoryTotal = 0;
    let campaignPrice: number | undefined;
    let campaignUnit: string | undefined;

  variants.forEach((variant) => {
    const basePrice = Number(variant?.price?.amount ?? Number.NaN);
    const finalPrice = effectiveUnitPrice(variant, now);
    const quantity = Number(variant?.inventory?.quantity ?? 0);
    if (!Number.isNaN(quantity)) {
      inventoryTotal += quantity;
    }
    if (quantity <= 0 || Number.isNaN(basePrice)) {
      return;
    }
    if(quantity>0 && ["fixed","per_unit"].includes(variant.price.model)){
      const offer=reducedPrice(finalPrice, prices.get(variant.sku));
      if(offer!==undefined && (campaignPrice===undefined || offer<campaignPrice)) {
        campaignPrice=offer;
        campaignUnit=variant.price.model==="per_unit" ? variant.price.unitOfMeasure : undefined;
      }
    }
      if (finalPrice < selectedFinalPrice) {
      selectedFinalPrice = finalPrice;
      selectedBasePrice = basePrice;
      if (variant.offer && finalPrice < basePrice) {
        const discount = variant.offer.amount ?? 0;
        if (discount > 0 && basePrice > 0) {
          selectedDiscountPercent = Math.round((discount / basePrice) * 100);
        } else {
          selectedDiscountPercent = undefined;
        }
      } else {
        selectedDiscountPercent = undefined;
      }
    }
  });

  if (!Number.isFinite(selectedFinalPrice)) {
    selectedFinalPrice = product.minPrice ?? 0;
  }

  const attrs = toPlainAttrs(product.attrs);
  const sizesRaw = attrs.size;
  const sizes: string[] = Array.isArray(sizesRaw)
    ? sizesRaw.map((item) => normalizePersianText(`${item}`).trim()).filter((item) => item.length > 0)
    : typeof sizesRaw === "string"
      ? [normalizePersianText(sizesRaw).trim()]
      : [];

  const colorEntries = variants
    .filter(
      (variant) =>
        Array.isArray(variant.colorSwatches) &&
        variant.colorSwatches.length > 0,
    )
    .map((variant) => ({
      key: variant.colorKey ?? variant.sku,
      swatches: variant.colorSwatches ?? [],
    }));
  const uniqueColors = Array.from(
    new Map(colorEntries.map((entry) => [entry.key, entry])).values(),
  ).slice(0, 4);

  const primaryVariantWithMedia = variants.find(
    (variant) => Array.isArray(variant.mediaIds) && variant.mediaIds.length > 0,
  );
  const primaryMediaId = primaryVariantWithMedia?.mediaIds?.[0]?.toString();
  const mediaDoc = primaryMediaId ? mediaMap.get(primaryMediaId) : undefined;
  const imageId =
    mediaDoc?.thumbId ?? mediaDoc?.mobileId ?? mediaDoc?.originalId;
  const imageUrl = imageId ? `/api/media/${imageId.toString()}` : undefined;

  return {
    id: product._id.toString(),
    slug: product.slug,
    title: normalizePersianText(product.title).trim(),
    campaignPrice, campaignUnit,
    finalPrice: selectedFinalPrice,
    originalPrice:
      selectedBasePrice && selectedFinalPrice < selectedBasePrice
        ? selectedBasePrice
        : undefined,
    discountPercent: selectedDiscountPercent,
    inStock: inventoryTotal > 0,
    stockCount: inventoryTotal,
    imageUrl,
    colors: uniqueColors.map((item) => item.swatches[0]).filter(Boolean),
    sizes,
  };
}

export async function loadStoreProducts(
  searchParams: RawSearchParams,
  context: LoadStoreProductsContext,
) {
  const sort = parseSort(searchParams.sort);
  const page = parsePage(searchParams.page);

  const previewResult = () => {
    const q = singleValue(searchParams.q);
    const discountOnly = singleValue(searchParams.discount) === "1" || singleValue(searchParams.discount) === "true";
    const inStockOnly = singleValue(searchParams.inStock) === "1" || singleValue(searchParams.inStock) === "true";
    const minPriceRaw = singleValue(searchParams.minPrice);
    const maxPriceRaw = singleValue(searchParams.maxPrice);
    const minPrice = minPriceRaw ? Number(minPriceRaw) : undefined;
    const maxPrice = maxPriceRaw ? Number(maxPriceRaw) : undefined;
    return queryPreviewStoreProducts({
      categoryId: context.activeCategoryId || undefined,
      q,
      sort,
      discountOnly,
      inStockOnly,
      minPrice: Number.isFinite(minPrice) ? minPrice : undefined,
      maxPrice: Number.isFinite(maxPrice) ? maxPrice : undefined,
      page,
      pageSize: STORE_PAGE_SIZE,
    });
  };

  if (!isMongoConfigured()) {
    return previewResult();
  }

  try {
    await connectMongoose();

  const { activeCategoryId, productTypeIds } = context;
  let categoryIds: Types.ObjectId[] | undefined;
  let invalidCategory = false;
  if (activeCategoryId.trim()) {
    if (Types.ObjectId.isValid(activeCategoryId)) {
      try {
        categoryIds = await subtreeIds(activeCategoryId);
      } catch {
        invalidCategory = true;
      }
    } else {
      invalidCategory = true;
    }
  }

  const productTypeObjectIds = Array.isArray(productTypeIds)
    ? productTypeIds
        .map((id) =>
          Types.ObjectId.isValid(id) ? new Types.ObjectId(id) : null,
        )
        .filter((id): id is Types.ObjectId => id !== null)
    : [];

  const { query, searchTerm } = buildQuery(searchParams, categoryIds, {
    invalidCategory,
    productTypeIds: productTypeObjectIds,
  });
  const hasSearch = typeof searchTerm === "string" && searchTerm.length > 0;

  const campaignPriceMap=await catalogPrices();

  // Base stages shared by both the count and data queries. The inventory filter
  // lives inside the compute stages, so the total must also be computed through
  // the aggregation (countDocuments would over-count out-of-stock products).
  const baseStages: PipelineStage[] = [{ $match: query }];
  if (hasSearch) {
    baseStages.push({ $addFields: { textScore: { $meta: "textScore" } } });
  }
  const discountOnly=["1","true"].includes(singleValue(searchParams.discount)??"");
  baseStages.push(...buildComputeStages(campaignPriceMap,discountOnly,new Date()));
  const minPriceValue=Number(singleValue(searchParams.minPrice));
  const maxPriceValue=Number(singleValue(searchParams.maxPrice));
  const priceRange:Record<string,number>={};
  if(Number.isSafeInteger(minPriceValue)&&minPriceValue>=0)priceRange.$gte=minPriceValue;
  if(Number.isSafeInteger(maxPriceValue)&&maxPriceValue>=0)priceRange.$lte=maxPriceValue;
  if(Object.keys(priceRange).length)baseStages.push({$match:{minPrice:priceRange}});

  const countResult = (await ProductModel.aggregate([
    ...baseStages,
    { $count: "total" },
  ])) as Array<{ total: number }>;
  const total = countResult[0]?.total ?? 0;

  if (total === 0) {
    return {
      products: [],
      total: 0,
      pages: 1,
      currentPage: 1,
      pageSize: STORE_PAGE_SIZE,
    };
  }

  const pages = Math.max(1, Math.ceil(total / STORE_PAGE_SIZE));
  const currentPage = Math.min(Math.max(1, page), pages);
  const skip = (currentPage - 1) * STORE_PAGE_SIZE;

  const pipeline: PipelineStage[] = [
    ...baseStages,
    buildSortStage(sort, hasSearch),
    { $skip: skip },
    { $limit: STORE_PAGE_SIZE },
  ];

  const aggregated = (await ProductModel.aggregate(
    pipeline,
  )) as AggregatedProduct[];

  const mediaIds = new Set<string>();
  aggregated.forEach((product) => {
    const variants = Array.isArray(product.activeVariants)
      ? product.activeVariants
      : [];
    variants.forEach((variant) => {
      if (!Array.isArray(variant.mediaIds) || variant.mediaIds.length === 0) {
        return;
      }
      const mediaId = variant.mediaIds[0];
      if (mediaId instanceof Types.ObjectId) {
        mediaIds.add(mediaId.toString());
      } else if (typeof mediaId === "string") {
        mediaIds.add(mediaId);
      }
    });
  });

  let mediaMap = new Map<
    string,
    {
      originalId?: Types.ObjectId;
      mobileId?: Types.ObjectId;
      thumbId?: Types.ObjectId;
    }
  >();
  if (mediaIds.size > 0) {
    const idsToFetch = Array.from(mediaIds)
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    if (idsToFetch.length > 0) {
      const docs = await MediaModel.find({ _id: { $in: idsToFetch } })
        .select({ originalId: 1, mobileId: 1, thumbId: 1 })
        .lean();
      mediaMap = new Map(
        docs.map((doc) => {
          const key =
            doc._id instanceof Types.ObjectId
              ? doc._id.toString()
              : `${doc._id}`;
          return [key, doc];
        }),
      );
    }
  }

  const prices=await catalogPrices();
  const products: ProductCardProps[] = await Promise.all(
    aggregated.map(
      async (product) => await formatFinalProduct(product, mediaMap, prices),
    ),
  );

  return {
    products,
    total,
    pages,
    currentPage,
    pageSize: STORE_PAGE_SIZE,
  };
  } catch (error) {
    console.warn("loadStoreProducts failed; returning no published products", error);
    return {
      products: [],
      total: 0,
      pages: 1,
      currentPage: 1,
      pageSize: STORE_PAGE_SIZE,
    };
  }
}
