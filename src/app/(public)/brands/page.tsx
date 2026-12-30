import type { Metadata } from 'next';
import Link from 'next/link';
import { Box, Container, Typography } from '@mui/material';
import { listPublicBrands } from '@/seo/services/brandPages';
import { generatePageMetadata } from '@/seo/services/metadataGenerator';

export async function generateMetadata(): Promise<Metadata> {
  const { metadata } = await generatePageMetadata({
    slug: '/brands',
    defaults: { title: 'برندهای فروشگاه', description: 'برندهای موجود در فروشگاه طب احمدی و محصولات هر برند را ببینید.' },
  });
  return metadata;
}

export default async function BrandsPage() {
  const brands = await listPublicBrands();
  return <Container maxWidth="lg" sx={{ py: { xs: 4, md: 7 } }}>
    <Typography component="h1" variant="h3" sx={{ mb: 2 }}>برندهای فروشگاه</Typography>
    <Typography color="text.secondary" sx={{ mb: 4 }}>محصولات هر برند را جداگانه بررسی کنید.</Typography>
    {brands.length === 0 ? <Typography>در حال حاضر برندی برای نمایش ثبت نشده است.</Typography> :
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' }, gap: 2 }}>
        {brands.map((brand) => <Box key={brand.slug} component={Link} href={`/brand/${brand.slug}`} sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 3, color: 'primary.main', textDecoration: 'none', fontWeight: 700 }}>{brand.name}</Box>)}
      </Box>}
  </Container>;
}
