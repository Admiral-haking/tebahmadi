import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded';
import PercentRounded from '@mui/icons-material/PercentRounded';
import { Box, Button, Container, Stack, Typography } from '@mui/material';
import Link from 'next/link';
import { loadDiscount } from './loaders';
import SpecialOffersGrid from './special-offers-grid';

export default async function DiscountProducts() {
  const products = await loadDiscount();
  const hasOffers = products.length > 0;

  return (
    <Container component="section" aria-labelledby="special-offers-title" maxWidth="lg" sx={{ my: { xs: 3, md: 5 }, px: { xs: 1.5, sm: 2 } }}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 1fr) auto' },
          gridTemplateAreas: { xs: '"heading" "content" "action"', sm: '"heading action" "content content"' },
          alignItems: 'center',
          gap: { xs: 1.5, sm: 2.5 },
          p: { xs: 2, sm: 3, md: 4 },
          borderRadius: { xs: '16px', md: '22px' },
          border: '1px solid', borderColor: 'divider',
          background: 'linear-gradient(120deg, transparent 35%, rgba(108, 146, 97, 0.07) 100%), var(--mui-palette-background-paper)',
          boxShadow: '0 8px 26px rgba(42, 90, 68, 0.06)',
        }}
      >
        <Stack direction="row" alignItems="center" gap={{ xs: 1.25, sm: 2 }} sx={{ gridArea: 'heading', minWidth: 0 }}>
          <Box
            aria-hidden="true"
            sx={{
              display: 'grid', placeItems: 'center', flexShrink: 0,
              width: { xs: 44, sm: 54 }, height: { xs: 44, sm: 54 },
              borderRadius: '14px', bgcolor: '#efe7d6', color: '#76571e',
            }}
          >
            <PercentRounded sx={{ fontSize: { xs: 25, sm: 30 } }} />
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <Typography id="special-offers-title" component="h2" variant="h3" sx={{ color: 'text.primary', fontSize: { xs: '1.3rem', sm: '1.65rem' } }}>
              فروش ویژه
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
              محصولات با تخفیف فعال طب احمدی
            </Typography>
          </Box>
        </Stack>

        <Button
          component={Link}
          href="/store"
          variant="outlined"
          color="primary"
          endIcon={<ArrowBackRounded />}
          sx={{
            gridArea: 'action', justifySelf: { xs: 'stretch', sm: 'end' },
            minHeight: 44, px: 2, borderRadius: '12px', whiteSpace: 'nowrap',
            bgcolor: 'background.paper',
          }}
        >
          مشاهده محصولات
        </Button>

        <Box sx={{ gridArea: 'content', minWidth: 0 }}>
          {hasOffers ? (
            <SpecialOffersGrid products={products} />
          ) : (
            <Box
              sx={{
                display: 'flex', alignItems: 'center', gap: 1.25,
                px: 1.75, py: 1.25, borderRadius: '12px',
                bgcolor: 'action.hover',
              }}
            >
              <Box aria-hidden="true" sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'primary.main', flexShrink: 0 }} />
              <Typography variant="body2" color="text.secondary">
                در حال حاضر پیشنهادی برای نمایش نداریم.
              </Typography>
            </Box>
          )}
        </Box>
      </Box>
    </Container>
  );
}
