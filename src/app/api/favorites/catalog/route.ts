import { NextRequest, NextResponse } from 'next/server';
import ProductModel from '@/catalog/models/Product';
import MediaModel from '@/media/models/Media';
import { connectMongoose } from '@/lib/mongoose';
import { catalogPrices } from '@/campaigns/catalog';
import { formatFinalProduct } from '@/views/store/components/product-loader';
import { favoriteIdsSchema } from '@/features/favorites/validation';

export const dynamic = 'force-dynamic';
const reply = (data: unknown, status = 200) => NextResponse.json(data, {
  status, headers: { 'Cache-Control': 'private, no-store' },
});

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get('ids') ?? '';
  if (raw.length > 2500) return reply({ error: 'invalid' }, 400);
  const parsed = favoriteIdsSchema.safeParse(raw ? raw.split(',') : []);
  if (!parsed.success) return reply({ error: 'invalid' }, 400);
  if (!parsed.data.length) return reply({ products: [] });
  try {
    await connectMongoose();
    const [products, prices] = await Promise.all([
      ProductModel.find({ _id: { $in: parsed.data }, status: 'active' })
        .select({ slug: 1, title: 1, attrs: 1, variants: 1 }).lean(),
      catalogPrices(),
    ]);
    const active = products.map(product => ({ _id: product._id, slug: product.slug, title: product.title,
      attrs: product.attrs, activeVariants: product.variants.filter(variant => variant.active) }));
    const mediaIds = [...new Set(active.flatMap(p => {
      const variant = p.activeVariants.find(v => Array.isArray(v.mediaIds) && v.mediaIds.length > 0);
      return variant?.mediaIds?.slice(0, 1).map(String) ?? [];
    }))];
    const media = mediaIds.length ? await MediaModel.find({ _id: { $in: mediaIds } })
      .select({ originalId: 1, mobileId: 1, thumbId: 1 }).lean() : [];
    const mediaMap = new Map(media.map(row => [String(row._id), row]));
    const byId = new Map(active.map(product => [String(product._id), product]));
    const cards = await Promise.all(parsed.data.flatMap(id => {
      const product = byId.get(id);
      return product ? [formatFinalProduct(product, mediaMap, prices)] : [];
    }));
    return reply({ products: cards });
  } catch { return reply({ error: 'unavailable' }, 503); }
}
