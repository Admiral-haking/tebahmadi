import { Box, Stack } from '@mui/material';
import Logo from '@/components/logo';
import SearchBox from '@/components/search';
import { loadCategoryTree } from '@/lib/cache';
import MegaMenuMobile from '../components/mega-menu-mobile';
import { glassSurface } from '@/theme/design-system';
import { BrandIcon } from '@/components/brand-icons';
import MobileAccountEntry from '../components/mobile-account-entry';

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
        <MobileAccountEntry />
      </Stack>
      <Box sx={{ px: { xs: 1.5, sm: 2 }, pb: 1.25, minWidth: 0 }}>
        <SearchBox
          onSearchUrl="/search"
          alwaysShowSearch
          leadingIcon={<BrandIcon name="search" size={24} />}
          boxClassName="teb-mobile-header__search"
          boxSx={{
            width: 'auto',
            flex: 1,
            maxWidth: 'none',
            minWidth: 0,
            '& button': { display: 'inline-flex' },
          }}
        />
      </Box>
    </Stack>
  );
}
