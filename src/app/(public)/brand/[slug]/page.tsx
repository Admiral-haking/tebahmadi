import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Box, Container, Typography } from '@mui/material';
import { loadPublicBrand } from '@/seo/services/brandPages';
import { generatePageMetadata } from '@/seo/services/metadataGenerator';
import { buildMediaPath, resolveSiteBaseUrl } from '@/seo/utils/url';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const brand = await loadPublicBrand(slug);
  if (!brand) notFound();
  const { metadata } = await generatePageMetadata({
    slug: `/brand/${slug}`,
    defaults: {
      title: brand.editorial?.seoTitle || `محصولات ${brand.name}`,
      description: brand.editorial?.seoDescription || brand.editorial?.description || `محصولات برند ${brand.name} را در فروشگاه طب احمدی ببینید.`,
      image: brand.editorial?.imageId ? { id: brand.editorial.imageId, alt: brand.name } : undefined,
    },
  });
  return metadata;
}

export default async function BrandPage({ params }: Props) {
  const { slug } = await params;
  const brand = await loadPublicBrand(slug);
  if (!brand) notFound();
  const base = resolveSiteBaseUrl();
  const url = new URL(`/brand/${slug}`, base).toString();
  const schema = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: brand.name,
    url,
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: brand.products.map((product, index) => ({
        '@type': 'ListItem', position: index + 1,
        name: product.title,
        url: new URL(`/product/${encodeURIComponent(product.slug)}`, base).toString(),
      })),
    },
  }).replace(/</g, '\\u003c');
  return (
    <Container maxWidth="lg" sx={{ py: { xs: 4, md: 7 } }}>
      <Typography variant="body2" component={Link} href="/brands" sx={{ color: 'primary.main' }}>همهٔ برندها</Typography>
      <Typography component="h1" variant="h3" sx={{ mt: 2, mb: 2 }}>محصولات {brand.name}</Typography>
      {brand.editorial?.imageId && <Box component="img" src={buildMediaPath(brand.editorial.imageId)} alt={`لوگوی ${brand.name}`} sx={{ display: 'block', maxWidth: 180, maxHeight: 140, objectFit: 'contain', mb: 3 }} />}
      {brand.editorial?.description && <Typography sx={{ mb: 4, whiteSpace: 'pre-line', lineHeight: 2 }}>{brand.editorial.description}</Typography>}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' }, gap: 2 }}>
        {brand.products.map((product) => (
          <Box key={product.slug} component={Link} href={`/product/${encodeURIComponent(product.slug)}`} sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 3, textDecoration: 'none', color: 'text.primary' }}>
            <Typography component="h2" variant="h6">{product.title}</Typography>
            <Typography variant="body2" color="text.secondary">مشاهدهٔ محصول</Typography>
          </Box>
        ))}
      </Box>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: schema }} />
    </Container>
  );
}
