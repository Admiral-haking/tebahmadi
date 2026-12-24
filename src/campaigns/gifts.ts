import type { ClientSession, Db } from "mongodb";
import type { Definition } from "./definition";
import { normalizePersianText } from "@/lib/format";
export function giftRules(data: Definition) {
  return data.groups.flatMap((g) => g.rules.filter((r) => r.action === "gift"));
}
export type Gift = {
  productId?: string;
  variantId?: string;
  sku: string;
  title: string;
  retail: number;
  available: number;
  source: "catalog" | "custom";
  quantity?: number;
  weightGrams?: number;
  mediaId?: string;
  variantAttributes?: { label: string; value: string }[];
};
type GiftRow = Omit<Gift, "variantAttributes" | "source" | "weightGrams"> & {
  attributes?: { key: string; value: unknown }[];
  definitions?: { key: string; label: string; unit?: string; variant?: boolean }[];
  colorName?: string;
};

function attributeValue(value: unknown, depth = 0): string | undefined {
  if (depth > 2) return undefined;
  if (Array.isArray(value)) {
    return value.slice(0, 8).map(item => attributeValue(item, depth + 1))
      .filter((item): item is string => Boolean(item)).join("، ").slice(0, 120) || undefined;
  }
  if (typeof value === "number" && Number.isFinite(value))
    return new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 3 }).format(value);
  if (typeof value === "boolean") return value ? "بله" : "خیر";
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const object = value as Record<string, unknown>;
    return attributeValue(object.rtlName ?? object.label ?? object.name ?? object.value, depth + 1);
  }
  if (typeof value !== "string") return undefined;
  return normalizePersianText(value).trim().slice(0, 120) || undefined;
}

function describeVariant(row: GiftRow): Gift {
  const definitions = new Map((row.definitions ?? []).filter(item => item.variant === true)
    .map(item => [item.key, item]));
  const variantAttributes: NonNullable<Gift["variantAttributes"]> = [];
  for (const attribute of row.attributes ?? []) {
    const definition = definitions.get(attribute.key);
    const value = attributeValue(attribute.value);
    const label = definition && attributeValue(definition.label);
    if (!definition || !label || !value) continue;
    const unit = definition.unit && attributeValue(definition.unit);
    variantAttributes.push({ label, value: unit ? `${value} ${unit}` : value });
    if (variantAttributes.length === 8) break;
  }
  if (!variantAttributes.length && row.colorName) {
    const color = attributeValue(row.colorName);
    if (color) variantAttributes.push({ label: "رنگ", value: color });
  }
  return {
    productId: row.productId, variantId: row.variantId, sku: row.sku, title: row.title,
    retail: row.retail, available: row.available, source: "catalog",
    ...(row.mediaId && /^[a-f0-9]{24}$/.test(row.mediaId) ? { mediaId: row.mediaId } : {}),
    ...(variantAttributes.length ? { variantAttributes } : {}),
  };
}
export async function giftInventory(
  db: Db,
  skus: string[],
  session?: ClientSession,
  options: { includeUnavailable?: boolean } = {},
) {
  const stock = new Map<string, Gift>();
  if (!skus.length) return stock;
  const rows = await db
    .collection("products")
    .aggregate<GiftRow>(
      [
        { $match: { status: "active", "variants.sku": { $in: skus } } },
        { $unwind: "$variants" },
        {
          $match: {
            "variants.active": true,
            "variants.price.model": "fixed",
            "variants.sku": { $in: skus },
          },
        },
        { $lookup: { from: "producttypes", localField: "productTypeId", foreignField: "_id",
          pipeline: [{ $project: { attributes: 1 } }], as: "giftType" } },
        {
          $project: {
            _id: 0,
            productId: { $toString: "$_id" },
            variantId: { $toString: "$variants._id" },
            sku: "$variants.sku",
            title: 1,
            retail: "$variants.price.amount",
            available: "$variants.inventory.quantity",
            mediaId: { $convert: { input: { $arrayElemAt: ["$variants.mediaIds", 0] },
              to: "string", onError: null, onNull: null } },
            attributes: "$variants.attributeValues",
            definitions: { $first: "$giftType.attributes" },
            colorName: "$variants.colorName",
          },
        },
      ],
      { session },
    )
    .toArray();
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.sku)) {
      stock.delete(row.sku);
      continue;
    }
    seen.add(row.sku);
    if (
      Number.isSafeInteger(row.available) &&
      (row.available > 0 || (options.includeUnavailable && row.available === 0)) &&
      Number.isSafeInteger(row.retail) &&
      row.retail >= 0
    )
      stock.set(row.sku, describeVariant(row));
  }
  return stock;
}

type GiftRule = ReturnType<typeof giftRules>[number];

/** Resolve both inventory-backed product variants and campaign-defined gifts. */
export async function giftInventoryForRules(
  db: Db,
  rules: readonly GiftRule[],
  session?: ClientSession,
  options: { includeUnavailable?: boolean } = {},
) {
  const catalogSkus = [...new Set(rules.filter(rule => rule.giftSource !== "custom").map(rule => rule.sku))];
  const stock = await giftInventory(db, catalogSkus, session, options);
  for (const rule of rules) {
    if (rule.giftSource !== "custom") continue;
    stock.set(rule.sku, {
      sku: rule.sku,
      title: rule.title,
      retail: rule.giftRetail ?? rule.cost,
      available: rule.giftStock ?? 0,
      source: "custom",
      weightGrams: rule.giftWeightGrams ?? 200,
    });
  }
  return stock;
}
