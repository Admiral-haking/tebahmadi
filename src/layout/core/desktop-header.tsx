import Logo from '@/components/logo';
import SearchBox from '@/components/search';
import { loadCategoryTree } from '@/lib/cache';
import { Box, Button, Container, Stack, Typography } from '@mui/material';
import Link from 'next/link';
import CartButton from '../components/cart-button';
import DesktopMenu from '../components/desktop-menu';
import MegaMenu from '../components/mega-menu';
import UserButton from '../components/user-button';
import { glassSurface } from '@/theme/design-system';
import { BrandIcon } from '@/components/brand-icons';

export default async function HeaderDesktop() {
  const categories = await loadCategoryTree();

  return (
    <Box
      component="header"
      className="teb-desktop-header"
      sx={{
        display: { xs: 'none', md: 'block' },
        position: 'sticky',
        top: 0,
        zIndex: 1100,
        ...glassSurface,
        bgcolor: 'rgba(255,255,255,.96)',
        borderInline: 0,
        borderTop: 0,
      }}
    >
      <Container maxWidth="lg" className="teb-desktop-header__container">
        <Stack direction="row" alignItems="center" gap={{ md: 0.75, lg: 1.5 }} className="teb-desktop-header__primary" sx={{ minHeight: 94, minWidth: 0 }}>
          <Logo size={64} showName />
          <MegaMenu categories={JSON.parse(JSON.stringify(categories as any))} />
          <SearchBox boxClassName="teb-desktop-header__search" onSearchUrl="/search" alwaysShowSearch leadingIcon={<BrandIcon name="search" size={24} />} boxSx={{ width: { md: 240, lg: 350 }, maxWidth: { md: 240, lg: 350 }, minWidth: 0 }} />
          <Box className="teb-desktop-header__spacer" flex="1 1 auto" />
          <Button className="teb-desktop-header__support" component={Link} href="/page/contact" variant="outlined" startIcon={<BrandIcon name="support" size={18} />} sx={{ minHeight: 46, px: { md: 1, lg: 1.5 }, bgcolor: '#f7f6eb', fontSize: { md: 12, lg: 13 }, whiteSpace: 'nowrap' }}>
            پشتیبانی
          </Button>
          <UserButton />
          <CartButton />
        </Stack>

        <Stack direction="row" alignItems="center" justifyContent="space-between" className="teb-desktop-header__secondary" sx={{ minHeight: 56, borderTop: '1px solid', borderColor: 'divider' }}>
          <Stack direction="row" alignItems="center" gap={1} className="teb-desktop-header__info" sx={{ color: 'primary.main' }}>
            <Box component="span" sx={{ width: 26, height: 26, border: '1px solid', borderColor: 'primary.200', borderRadius: '50%', display: 'grid', placeItems: 'center', color: 'primary.main' }}>
              <BrandIcon name="info" size={17} />
            </Box>
            <Typography sx={{ fontSize: 14 }}>زمان آماده‌سازی و ارسال سفارش‌ها: <b>۳ تا ۷ روز کاری</b></Typography>
          </Stack>
          <DesktopMenu />
        </Stack>
      </Container>
    </Box>
  );
}
