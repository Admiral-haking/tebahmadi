'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Alert, Button, Container, Grid, Stack, Typography } from '@mui/material';
import ProductCard, { type ProductCardProps } from '@/components/product';
import { useFavorites } from './FavoritesProvider';

export default function FavoriteList() {
  const favorites = useFavorites();
  const key = favorites?.ready ? favorites.ids.join(',') : '';
  const [products, setProducts] = useState<ProductCardProps[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    setFailed(false);
    void fetch('/api/favorites/catalog?' + new URLSearchParams({ ids: key }), { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw Error('catalog');
        return response.json() as Promise<{ products: ProductCardProps[] }>;
      }).then(data => { if (!controller.signal.aborted) { setProducts(data.products); setLoadedKey(key); } })
      .catch(() => { if (!controller.signal.aborted) { setFailed(true); setLoadedKey(key); } });
    return () => controller.abort();
  }, [key, attempt]);

  return <Container maxWidth="lg" dir="rtl" sx={{ py: { xs: 3, md: 6 }, minHeight: '50vh' }}>
    <Stack spacing={2}>
      <Typography component="h1" variant="h4" fontWeight={800}>علاقه‌مندی‌ها</Typography>
      {!favorites?.ready && <Typography role="status">در حال دریافت علاقه‌مندی‌ها…</Typography>}
      {favorites?.error && <Alert severity="warning" action={<Button onClick={favorites.retry}>تلاش مجدد</Button>}>
        دریافت یا انتقال علاقه‌مندی‌ها کامل نشد.</Alert>}
      {favorites?.pendingGuest && <Button onClick={() => {
        if (window.confirm('فهرست مهمان از این دستگاه پاک شود؟')) favorites.discardGuest();
      }}>پاک کردن فهرست مهمانِ در انتظار انتقال</Button>}
      {favorites?.ready && !favorites.ids.length && <Alert severity="info" action={<Button component={Link} href="/store">فروشگاه</Button>}>
        هنوز محصولی ذخیره نکرده‌اید.</Alert>}
      {key && loadedKey !== key && <Typography role="status">در حال دریافت قیمت محصولات…</Typography>}
      {key && loadedKey === key && failed && <Alert severity="error" action={<Button onClick={() => setAttempt(n => n + 1)}>تلاش مجدد</Button>}>
        دریافت محصولات انجام نشد.</Alert>}
      {key && loadedKey === key && !failed && <Grid container spacing={2}>
        {products.map(product => <Grid key={product.id} size={{ xs: 6, sm: 4, md: 3 }}><ProductCard {...product} /></Grid>)}
        {favorites?.ids.filter(id => !products.some(product => product.id === id)).map(id => <Grid key={id} size={{ xs: 12 }}>
          <Alert severity="info" action={<Button disabled={favorites.busy} onClick={() => favorites.toggle(id)}>حذف</Button>}>
            این محصول دیگر در فروشگاه نمایش داده نمی‌شود.</Alert>
        </Grid>)}
      </Grid>}
    </Stack>
  </Container>;
}
