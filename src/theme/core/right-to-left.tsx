"use client";

import rtlPlugin from 'stylis-plugin-rtl';
import { AppRouterCacheProvider } from '@mui/material-nextjs/v15-appRouter';

type RTLProps = {
    children: React.ReactNode;
};

const rtlOptions = {
    key: 'rtl',
    prepend: true,
    stylisPlugins: [rtlPlugin],
};

export function RTL({ children }: RTLProps) {
    // Stream the RTL styles with the markup and hydrate the same cache in the browser.
    return <AppRouterCacheProvider options={rtlOptions}>{children}</AppRouterCacheProvider>;
}
