import Logo from '@/components/logo';
import { loadCategoryTree } from '@/lib/cache';
import { Box, Container } from '@mui/material';
import Link from 'next/link';
import CartButton from '../components/cart-button';
import DesktopMenu from '../components/desktop-menu';
import MegaMenu from '../components/mega-menu';
import UserButton from '../components/user-button';
import StorefrontSearch from '../components/storefront-search';
import { glassSurface } from '@/theme/design-system';
import { BrandIcon } from '@/components/brand-icons';
import { Heart } from 'lucide-react';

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
        <div className="teb-desktop-header__primary">
          <div className="teb-desktop-header__brand-nav">
            <Logo size={56} showName />
            <MegaMenu categories={JSON.parse(JSON.stringify(categories as any))} />
          </div>
          <StorefrontSearch id="desktop-product-search" className="teb-desktop-header__search" />
          <div className="teb-desktop-header__actions">
            <Link className="teb-header-action teb-desktop-header__support" href="/page/contact" aria-label="پشتیبانی" title="پشتیبانی">
              <span className="teb-header-action__icon"><BrandIcon name="support" size={21} /></span>
              <span className="teb-header-action__label">پشتیبانی</span>
            </Link>
            <UserButton />
            <Link className="teb-header-action" href="/favorites" aria-label="علاقه‌مندی‌ها" title="علاقه‌مندی‌ها">
              <span className="teb-header-action__icon"><Heart size={21} aria-hidden="true" /></span>
              <span className="teb-header-action__label">علاقه‌مندی‌ها</span>
            </Link>
            <CartButton />
          </div>
        </div>

        <div className="teb-desktop-header__secondary">
          <div className="teb-desktop-header__info">
            <span className="teb-desktop-header__info-icon"><BrandIcon name="info" size={19} /></span>
            <span className="teb-desktop-header__info-label">زمان آماده‌سازی و ارسال سفارش‌ها</span>
            <strong className="teb-desktop-header__duration">۳ تا ۷ روز کاری</strong>
          </div>
          <DesktopMenu />
        </div>
      </Container>
    </Box>
  );
}
