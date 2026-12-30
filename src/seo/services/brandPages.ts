import ProductModel from '@/catalog/models/Product';
import { connectMongoose, isMongoConfigured } from '@/lib/mongoose';
import { brandSlug, normalizeBrandName } from '@/seo/brands';
import { BrandPageModel } from '@/seo/models/BrandPage';

export async function listPublicBrands() {
  if (!isMongoConfigured()) return [];
  await connectMongoose();
  const raw = await ProductModel.distinct('brand', { status: 'active', brand: { $type: 'string', $ne: '' } }) as string[];
  const unique = new Map<string, { slug: string; name: string }>();
  for (const value of raw) {
    const name = normalizeBrandName(value);
    const slug = brandSlug(name);
    if (slug && !unique.has(slug)) unique.set(slug, { slug, name });
  }
  return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name, 'fa'));
}

export async function loadPublicBrand(slug: string) {
  const brand = (await listPublicBrands()).find((entry) => entry.slug === slug);
  if (!brand) return null;
  const [editorial, products] = await Promise.all([
    BrandPageModel.findOne({ slug }).lean(),
    ProductModel.find({ status: 'active', brand: { $type: 'string', $ne: '' } }, { brand: 1, title: 1, slug: 1 }).lean(),
  ]);
  return {
    ...brand,
    editorial,
    products: products.filter((product) => brandSlug(product.brand ?? '') === slug),
  };
}
