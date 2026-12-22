import { Box, Stack } from '@mui/material';
import Logo from '@/components/logo';
import { loadCategoryTree } from '@/lib/cache';
import MegaMenuMobile from '../components/mega-menu-mobile';
import { glassSurface } from '@/theme/design-system';
import StorefrontSearch from '../components/storefront-search';
import MobileAccountEntry from '../components/mobile-account-entry';
import Link from 'next/link';
import { Heart } from 'lucide-react';

export default async function HeaderMobile({ title: _title }: { title: string }) {
  const categories = await loadCategoryTree();

  return (
    <Stack
      component="header"
      className="teb-mobile-header"
      sx={{
        display: { xs: 'flex', md: 'none' },
        position: 'sticky',
        top: 0,
        zIndex: 1100,
        ...glassSurface,
        bgcolor: 'rgba(255,255,255,.97)',
        borderInline: 0,
        borderTop: 0,
      }}
    >
      <Stack
        direction="row"
        alignItems="center"
        className="teb-mobile-header__row"
        sx={{
          width: '100%',
          px: { xs: 1.5, sm: 2 },
          py: { xs: 1, sm: 1.25 },
          minWidth: 0,
          display: 'flex',
          flexDirection: 'row',
          gap: { xs: 0.75, sm: 1.25 },
          direction: 'rtl',
        }}
      >
        <Box className="teb-mobile-header__menu" sx={{ width: 40, height: 40, flex: '0 0 40px', display: 'flex', alignItems: 'center', justifyContent: 'flex-start' }}>
          <MegaMenuMobile categories={JSON.parse(JSON.stringify(categories as any))} />
        </Box>
        <Box className="teb-mobile-header__logo" sx={{ minWidth: 0, flex: 1, display: 'flex', alignItems: 'center' }}>
          <Logo size={36} showName compact />
        </Box>
        <Box component={Link} href="/favorites" aria-label="علاقه‌مندی‌ها" sx={{
          width: 40, height: 40, display: 'grid', placeItems: 'center', borderRadius: 2,
          color: 'primary.main', border: '1px solid', borderColor: 'divider', flexShrink: 0,
        }}><Heart size={20} aria-hidden="true" /></Box>
        <MobileAccountEntry />
      </Stack>
      <Box sx={{ px: { xs: 1.5, sm: 2 }, pb: 1.25, minWidth: 0 }}>
        <StorefrontSearch id="mobile-product-search" className="teb-mobile-header__search" />
      </Box>
    </Stack>
  );
}
