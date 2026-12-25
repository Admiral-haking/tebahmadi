import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('swr', () => ({
  default: (_key: string, _fetcher: unknown, options?: { fallbackData?: unknown }) => ({
    data: options?.fallbackData ?? { data: [] }, isLoading: false,
  }),
}));

import HomeBannerLayoutClient from './home-banner-layout.client';

describe('home banner layout', () => {
  it('renders enabled side banners separately from the hero', () => {
    const markup = renderToStaticMarkup(<HomeBannerLayoutClient slides={[
      { id: 'hero', placement: 'hero', mediaDesktopId: 'hero-image', href: '/hero' },
      { id: 'right', placement: 'right', mediaDesktopId: 'right-image', href: '/right', ratio: '2:3' },
      { id: 'left', placement: 'left', mediaDesktopId: 'left-image', href: '/left', ratio: '3:4' },
      { id: 'disabled', placement: 'right', mediaDesktopId: 'off-image', href: '/off', enabled: false },
    ]} />);
    expect(markup).toContain('aria-label="بنرهای سمت راست"');
    expect(markup).toContain('aria-label="بنرهای سمت چپ"');
    expect(markup).toContain('href="/hero"');
    expect(markup).toContain('href="/right"');
    expect(markup).toContain('href="/left"');
    expect(markup).not.toContain('href="/off"');
  });
});
