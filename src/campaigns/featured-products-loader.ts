import ProductModel from "@/catalog/models/Product";
import MediaModel from "@/media/models/Media";
import { connectMongoose } from "@/lib/mongoose";
import { catalogPrices } from "./catalog";
import { formatFinalProduct } from "@/views/store/components/product-loader";
import { selectFeaturedProducts } from "./featured-products";

export async function loadFeaturedProducts(skus: string[] = []) {
  if (!skus.length) return [];
  try {
    await connectMongoose();
    const [products, prices] = await Promise.all([
      ProductModel.find({ status: "active", "variants.sku": { $in: skus.slice(0, 12) } })
        .select({ slug: 1, title: 1, attrs: 1, variants: 1 }).limit(12).lean(),
      catalogPrices(),
    ]);
    const selected = selectFeaturedProducts(skus.slice(0, 12), products);
    const variants = selected.map(({ product, sku }) => ({
      product, variant: product.variants.find(v => v.sku === sku)!,
    }));
    const ids = [...new Set(variants.flatMap(({ variant }) => variant.mediaIds?.slice(0, 1).map(String) ?? []))];
    const media = ids.length ? await MediaModel.find({ _id: { $in: ids } })
      .select({ originalId: 1, mobileId: 1, thumbId: 1 }).lean() : [];
    const mediaMap = new Map(media.map(row => [String(row._id), row]));
    return await Promise.all(variants.map(async ({ product, variant }) => ({
      ...await formatFinalProduct({ _id: product._id, slug: product.slug, title: product.title,
        attrs: product.attrs, activeVariants: [variant] }, mediaMap, prices),
      href: `/product/${encodeURIComponent(product.slug)}?variantId=${encodeURIComponent(String(variant._id))}`,
    })));
  } catch {
    // A collection is optional. Do not prevent access to the fortune if catalog loading fails.
    return [];
  }
}
