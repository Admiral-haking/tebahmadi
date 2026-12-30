'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Alert, Box, Button, Container, Stack, TextField, Typography } from '@mui/material';

type Brand = { slug: string; name: string; description: string; seoTitle: string; seoDescription: string; imageId: string };

export default function BrandEditor() {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  useEffect(() => {
    fetch('/api/admin/seo/brands').then(async (response) => {
      if (!response.ok) throw new Error('فهرست برندها دریافت نشد.');
      return response.json();
    }).then((data: { brands: Brand[] }) => setBrands(data.brands)).catch(() => setError('فهرست برندها دریافت نشد.'));
  }, []);

  function update(slug: string, key: keyof Brand, value: string) {
    setBrands((current) => current.map((brand) => brand.slug === slug ? { ...brand, [key]: value } : brand));
  }

  async function save(brand: Brand) {
    setSaved('');
    setError('');
    try {
      const response = await fetch('/api/admin/seo/brands', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(brand),
      });
      if (!response.ok) throw new Error('ذخیرهٔ برند انجام نشد.');
      setSaved(brand.slug);
    } catch { setError('ذخیرهٔ برند انجام نشد.'); }
  }

  return <Container maxWidth="md" sx={{ py: 4 }}>
    <Typography component="h1" variant="h4" sx={{ mb: 3 }}>سئوی برندها</Typography>
    {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
    <Stack spacing={3}>{brands.map((brand) => <Box key={brand.slug} sx={{ p: 3, border: '1px solid', borderColor: 'divider', borderRadius: 3 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Typography component="h2" variant="h6">{brand.name}</Typography>
        <Button component={Link} href={`/brand/${brand.slug}`} target="_blank">نمایش صفحه</Button>
      </Stack>
      <Stack spacing={2}>
        <TextField label="معرفی برند" value={brand.description} multiline minRows={4} onChange={(event) => update(brand.slug, 'description', event.target.value)} />
        <TextField label="عنوان سئو" value={brand.seoTitle} onChange={(event) => update(brand.slug, 'seoTitle', event.target.value)} />
        <TextField label="توضیح سئو" value={brand.seoDescription} multiline minRows={2} onChange={(event) => update(brand.slug, 'seoDescription', event.target.value)} />
        <TextField label="شناسه تصویر برند" value={brand.imageId} onChange={(event) => update(brand.slug, 'imageId', event.target.value)} />
        <Button variant="contained" onClick={() => save(brand)}>ذخیره</Button>
        {saved === brand.slug && <Typography color="success.main">ذخیره شد.</Typography>}
      </Stack>
    </Box>)}</Stack>
  </Container>;
}
