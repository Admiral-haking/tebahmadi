import { NextRequest, NextResponse } from 'next/server';

import ProductModel from '@/catalog/models/Product';
import { effectiveUnitPrice } from '@/catalog/services/productService';
import { connectMongoose } from '@/lib/mongoose';
import { publicCatalogPrices } from '@/campaigns/catalog';
import { summarizeFeedPrices } from '@/campaigns/catalog-feed';
import { resolveSiteBaseUrl, toAbsoluteUrl } from '@/seo/utils/url';

export const runtime = 'nodejs';

const MIN_PAGE_SIZE = 100;
const MAX_PAGE_SIZE = 500;

function toStringId(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (value && typeof (value as { toString: () => string }).toString === 'function') {
    return (value as { toString: () => string }).toString();
  }
  return '';
}

function parsePositiveInt(value: string | null, fallback: number): number {
  if (!value) {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return Math.floor(parsed);
}

function normalizePageSize(raw: string | null): number {
  const parsed = parsePositiveInt(raw, MIN_PAGE_SIZE);
  if (parsed < MIN_PAGE_SIZE) {
    return MIN_PAGE_SIZE;
  }
  if (parsed > MAX_PAGE_SIZE) {
    return MAX_PAGE_SIZE;
  }
  return parsed;
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  await connectMongoose();

  const params = req.nextUrl.searchParams;
  const page = parsePositiveInt(params.get('page'), 1);
  const pageSize = normalizePageSize(
    params.get('page_size') ?? params.get('pageSize') ?? params.get('limit'),
  );
  const skip = (page - 1) * pageSize;

  const baseUrl = resolveSiteBaseUrl();
  const now = new Date();
  const campaignPrices = await publicCatalogPrices();
  const query = { status: 'active' as const };

  const [products, total] = await Promise.all([
    ProductModel.find(query)
      .sort({ updatedAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(pageSize)
      .lean()
      .exec(),
    ProductModel.countDocuments(query),
  ]);

  const items = products.map((product) => {
    const productId = toStringId(product._id);
    const slug = typeof product.slug === 'string' ? product.slug : '';
    const productPath = slug ? `/product/${slug}` : '';
    const pageUrl = productPath ? toAbsoluteUrl(productPath, baseUrl) : '';

    const variants = Array.isArray(product.variants) ? product.variants : [];
    const pricing = summarizeFeedPrices(variants, campaignPrices, variant => effectiveUnitPrice(variant, now));
    const availability = pricing.inventory > 0 ? 'instock' : 'outofstock';
    const price = pricing.price;
    const oldPrice = price !== null && pricing.original !== null && price < pricing.original
      ? pricing.original : null;

    return {
      product_id: productId || slug,
      page_url: pageUrl,
      price,
      availability,
      old_price: oldPrice,
    };
  });

  const totalPages = total > 0 ? Math.ceil(total / pageSize) : 0;

  return NextResponse.json({
    products: items,
    pagination: {
      page,
      page_size: pageSize,
      total,
      total_pages: totalPages,
      has_next: page < totalPages,
      has_prev: page > 1,
    },
  });
}
