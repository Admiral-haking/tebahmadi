import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('swr', () => ({
  default: (_key: string, _fetcher: unknown, options?: { fallbackData?: unknown }) => ({
    data: (options?.fallbackData as { data?: unknown[] } | undefined) ?? { data: [] },
    error: undefined,
    isLoading: false,
  }),
}));

import InstagramBannerCarousel from './instagram-banner.client';

describe('InstagramBannerCarousel', () => {
  it('renders one fallback banner when no slide is available', () => {
    const markup = renderToStaticMarkup(<InstagramBannerCarousel initialSlides={[]} />);

    expect((markup.match(/alt="محصولات طبیعی طب احمدی"/g) ?? []).length).toBe(1);
    expect(markup).toContain('/tebahmadi-hero-botanical-480.webp 480w');
    expect(markup).toContain('sizes="(max-width: 899px)');
  });

  it('renders slide pagination without side navigation arrows', () => {
    const markup = renderToStaticMarkup(
      <InstagramBannerCarousel
        initialSlides={[
          { id: '1', mediaDesktopId: 'media-1', href: '/special' },
          { id: '2', mediaDesktopId: 'media-2', href: '/new' },
        ]}
      />
    );

    expect(markup).toContain('alt="بنر اطلاع‌رسانی فروشگاه طب احمدی"');
    expect(markup).toContain('aria-label="کنترل اسلایدها"');
    expect(markup).not.toContain('aria-label="بنر قبلی"');
    expect(markup).not.toContain('aria-label="بنر بعدی"');
  });

  it('falls back to /store when slide has no href', () => {
    const markup = renderToStaticMarkup(
      <InstagramBannerCarousel
        initialSlides={[
          { id: 'no-href', mediaDesktopId: 'media-xyz', href: '' },
        ]}
      />
    );

    expect(markup).toContain('alt="بنر اطلاع‌رسانی فروشگاه طب احمدی"');
    expect(markup).toContain('href="/store"');
  });

  it('does not show side or disabled slides in the hero', () => {
    const markup = renderToStaticMarkup(<InstagramBannerCarousel initialSlides={[
      { id: 'hero', mediaDesktopId: 'hero-image', href: '/hero', placement: 'hero' },
      { id: 'side', mediaDesktopId: 'side-image', href: '/side', placement: 'right' },
      { id: 'off', mediaDesktopId: 'off-image', href: '/off', enabled: false },
    ]} />);
    expect(markup).toContain('href="/hero"');
    expect(markup).not.toContain('href="/side"');
    expect(markup).not.toContain('href="/off"');
    expect(markup).not.toContain('aria-label="کنترل اسلایدها"');
  });
});
