import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { connectMongoose, isMongoConfigured } from '@/lib/mongoose';
import { requirePermission } from '@/lib/auth';
import { listPublicBrands } from '@/seo/services/brandPages';
import { BrandPageModel } from '@/seo/models/BrandPage';

const schema = z.object({
  slug: z.string().trim().min(1),
  description: z.string().trim().max(8000),
  seoTitle: z.string().trim().max(180),
  seoDescription: z.string().trim().max(500),
  imageId: z.union([z.literal(''), z.string().regex(/^[0-9a-fA-F]{24}$/, 'شناسه تصویر معتبر نیست')]).optional(),
});

export async function GET(request: NextRequest) {
  await requirePermission(request, 'products:read');
  const brands = await listPublicBrands();
  if (!isMongoConfigured() || brands.length === 0) return NextResponse.json({ brands: [] });
  await connectMongoose();
  const pages = await BrandPageModel.find({ slug: { $in: brands.map((brand) => brand.slug) } }).lean();
  return NextResponse.json({ brands: brands.map((brand) => ({
    ...brand,
    description: pages.find((page) => page.slug === brand.slug)?.description ?? '',
    seoTitle: pages.find((page) => page.slug === brand.slug)?.seoTitle ?? '',
    seoDescription: pages.find((page) => page.slug === brand.slug)?.seoDescription ?? '',
    imageId: pages.find((page) => page.slug === brand.slug)?.imageId ?? '',
  })) });
}

export async function PUT(request: NextRequest) {
  await requirePermission(request, 'catalog:publish');
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const brands = await listPublicBrands();
  const brand = brands.find((entry) => entry.slug === parsed.data.slug);
  if (!brand) return NextResponse.json({ error: 'برند در محصولات فعال یافت نشد.' }, { status: 404 });
  await BrandPageModel.findOneAndUpdate({ slug: brand.slug }, { $set: { ...parsed.data, name: brand.name } }, { upsert: true });
  revalidatePath(`/brand/${brand.slug}`);
  revalidatePath('/brands');
  revalidatePath('/sitemap.xml');
  return NextResponse.json({ ok: true });
}
