import Link from 'next/link';
import { Alert, Box, Button, Chip, Container, Stack, Typography } from '@mui/material';
import { loadActiveProducts, loadCategoryTree, loadPublishedBlogPosts, loadPublishedPages } from '@/lib/cache';
import { buildAdminMetadata } from '@/lib/admin-metadata';
import { isMongoConfigured } from '@/lib/mongoose';
import type { ProductSchema } from '@/catalog/models/Product';
import type { CategorySchema } from '@/catalog/models/Category';
import { listPublicBrands } from '@/seo/services/brandPages';
import { BrandPageModel } from '@/seo/models/BrandPage';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  return buildAdminMetadata('بررسی محتوای سئو');
}

type AuditRow = { title: string; href: string; issues: string[] };

export default async function Page() {
  const [products, categories, posts, pages, brands] = await Promise.all([
    loadActiveProducts(), loadCategoryTree(), loadPublishedBlogPosts(), loadPublishedPages(), listPublicBrands(),
  ]);
  const brandPages = brands.length ? await BrandPageModel.find({ slug: { $in: brands.map((brand) => brand.slug) } }).lean() : [];

  const rows: AuditRow[] = [
    ...(products as (ProductSchema & { _id: { toString(): string } })[]).map((product) => ({
      title: product.title, href: `/admin/catalog/products/save?id=${product._id}`,
      issues: [
        !product.description?.trim() && 'توضیح محصول',
        !product.seoTitle?.trim() && 'عنوان سئو',
        !product.seoDescription?.trim() && 'توضیح سئو',
        !product.brand?.trim() && 'برند',
        !(product.variants ?? []).some((variant) => variant.mediaIds?.length) && 'تصویر',
      ].filter((issue): issue is string => Boolean(issue)),
    })),
    ...(categories as (CategorySchema & { _id: { toString(): string } })[]).filter((category) => category.isActive).map((category) => ({
      title: `دسته‌بندی ${category.name}`,
      href: `/admin/catalog/categories/save?id=${category._id}`,
      issues: [!category.description?.trim() && 'معرفی دسته‌بندی', !category.seoTitle?.trim() && 'عنوان سئو', !category.seoDescription?.trim() && 'توضیح سئو', !(category.mediaId || category.imageId) && 'تصویر'].filter((issue): issue is string => Boolean(issue)),
    })),
    ...brands.map((brand) => {
      const editorial = brandPages.find((page) => page.slug === brand.slug);
      return {
        title: `برند ${brand.name}`,
        href: '/admin/seo/brands',
        issues: [!editorial?.description?.trim() && 'معرفی برند', !editorial?.seoTitle?.trim() && 'عنوان سئو', !editorial?.seoDescription?.trim() && 'توضیح سئو'].filter((issue): issue is string => Boolean(issue)),
      };
    }),
    ...posts.map((post) => ({
      title: `مقاله ${post.title}`,
      href: `/admin/blog/posts/save?id=${post._id}`,
      issues: [!post.excerpt?.trim() && 'خلاصه', !post.seo?.title?.trim() && 'عنوان سئو', !post.seo?.description?.trim() && 'توضیح سئو'].filter((issue): issue is string => Boolean(issue)),
    })),
    ...pages.map((page) => ({
      title: `صفحه ${page.title}`,
      href: `/admin/pages/save?id=${page._id}`,
      issues: [!page.seo?.title?.trim() && 'عنوان سئو', !page.seo?.description?.trim() && 'توضیح سئو'].filter((issue): issue is string => Boolean(issue)),
    })),
  ];
  const incomplete = rows.filter((row) => row.issues.length > 0);
  const hasDatabase = isMongoConfigured();

  return <Container maxWidth="lg" sx={{ py: 4 }}>
    <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={2} sx={{ mb: 3 }}>
      <Typography component="h1" variant="h4">بررسی محتوای سئو</Typography>
      <Button component={Link} href="/admin/seo/brands">ویرایش برندها</Button>
    </Stack>
    {!hasDatabase && <Alert severity="warning" sx={{ mb: 2 }}>اتصال پایگاه داده تنظیم نشده است؛ گزارش محتوای فعلی در دسترس نیست.</Alert>}
    {hasDatabase && <Typography sx={{ mb: 3 }}>از {rows.length.toLocaleString('fa-IR')} مورد منتشرشده، {incomplete.length.toLocaleString('fa-IR')} مورد به تکمیل اطلاعات نیاز دارد.</Typography>}
    <Stack spacing={1.5}>
      {incomplete.map((row) => <Box key={`${row.href}:${row.title}`} sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
          <Typography component={Link} href={row.href} sx={{ color: 'primary.main', fontWeight: 700 }}>{row.title}</Typography>
          <Stack direction="row" gap={0.75} flexWrap="wrap">{row.issues.map((issue) => <Chip key={issue} size="small" label={issue} variant="outlined" />)}</Stack>
        </Stack>
      </Box>)}
    </Stack>
  </Container>;
}
