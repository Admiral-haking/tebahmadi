'use client';

import { useId, useState } from 'react';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import { Button, Grid, Stack } from '@mui/material';
import ProductCard, { type ProductCardProps } from '@/components/product';

export default function SpecialOffersGrid({ products }: { products: ProductCardProps[] }) {
  const [expanded, setExpanded] = useState(false);
  const gridId = useId();
  const visibleProducts = expanded ? products : products.slice(0, 4);

  return (
    <Stack gap={2}>
      <Grid id={gridId} container spacing={{ xs: 1.25, sm: 2 }}>
        {visibleProducts.map((product) => (
          <Grid key={product.id} size={{ xs: 6, md: 3 }}>
            <ProductCard {...product} />
          </Grid>
        ))}
      </Grid>
      {products.length > 4 && (
        <Button
          variant="outlined"
          aria-expanded={expanded}
          aria-controls={gridId}
          onClick={() => setExpanded(!expanded)}
          endIcon={<ExpandMoreRounded sx={{ transform: expanded ? 'rotate(180deg)' : 'none' }} />}
          sx={{ alignSelf: 'center', minHeight: 44, borderRadius: '12px', px: 2 }}
        >
          {expanded ? 'نمایش کمتر' : 'نمایش پیشنهادهای بیشتر'}
        </Button>
      )}
    </Stack>
  );
}
