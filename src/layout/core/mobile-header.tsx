import { Box, Stack } from '@mui/material';
import Logo from '@/components/logo';
import { loadCategoryTree } from '@/lib/cache';
import MegaMenuMobile from '../components/mega-menu-mobile';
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
      sx={{ display: { xs: 'flex', md: 'none' } }}
    >
      <div dir="rtl" className="teb-mobile-header__row">
        <Box className="teb-mobile-header__menu">
          <MegaMenuMobile categories={JSON.parse(JSON.stringify(categories as any))} />
        </Box>
        <Box className="teb-mobile-header__logo">
          <Logo size={36} showName compact />
        </Box>
        <Box component={Link} href="/favorites" aria-label="علاقه‌مندی‌ها" className="teb-mobile-header__favorite">
          <Heart size={20} aria-hidden="true" />
        </Box>
        <MobileAccountEntry />
      </div>
      <Box className="teb-mobile-header__search-wrap">
        <StorefrontSearch id="mobile-product-search" className="teb-mobile-header__search" />
      </Box>
    </Stack>
  );
}
