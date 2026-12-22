'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import { Box, Container, IconButton, Skeleton, Stack } from '@mui/material';
import { Pause, Play } from 'lucide-react';

type SlideItem = {
  id: string;
  href?: string;
  mediaId?: string;
  mediaDesktopId?: string;
  mediaMobileId?: string;
};

type SlideResponse = {
  data?: SlideItem[];
};

const FALLBACK_SRC = '/tebahmadi-hero-botanical.webp';
const FALLBACK_SRC_SET = [
  ...[480, 800, 1200].map(width => `/tebahmadi-hero-botanical-${width}.webp ${width}w`),
  `${FALLBACK_SRC} 1672w`,
].join(', ');
const BANNER_SIZES = '(max-width: 899px) calc(100vw - 24px), (max-width: 1200px) calc(100vw - 32px), 1168px';
const FALLBACK_ID = 'tebahmadi-fallback';
const DESKTOP_BREAKPOINT = '(min-width: 900px)';

function normalizeMediaId(id?: string): string | undefined {
  const value = id?.trim();
  return value && !/^(?:undefined|null)$/i.test(value) ? value : undefined;
}

const fetcher = async (url: string): Promise<SlideResponse> => {
  const response = await fetch(url);
  if (!response.ok) {
    const message = (await response.text().catch(() => '')) || response.statusText;
    throw new Error(message || 'Failed to load slides');
  }
  return response.json();
};

export default function InstagramBannerCarousel({ initialSlides }: { initialSlides?: SlideItem[] }) {
  const { data, isLoading } = useSWR('/api/slides', fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 60_000,
    revalidateOnMount: !initialSlides?.length,
    fallbackData: initialSlides ? { data: initialSlides } : undefined,
  });
  const [index, setIndex] = useState(0);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [failedSlideId, setFailedSlideId] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const items = useMemo<SlideItem[]>(() => {
    const list = data?.data ?? [];
    const valid = list.filter((slide) => {
      return Boolean(
        normalizeMediaId(slide.mediaDesktopId)
        || normalizeMediaId(slide.mediaMobileId)
        || normalizeMediaId(slide.mediaId),
      );
    });
    return valid.length > 0
      ? valid
      : [{ id: FALLBACK_ID, href: '/store', mediaDesktopId: '', mediaMobileId: '' }];
  }, [data?.data]);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = () => setPrefersReducedMotion(preference.matches);
    updatePreference();
    preference.addEventListener('change', updatePreference);
    return () => preference.removeEventListener('change', updatePreference);
  }, []);

  useEffect(() => {
    if (items.length <= 1 || isPaused || prefersReducedMotion) return;
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % items.length);
    }, 7000);
    return () => clearInterval(timer);
  }, [items.length, isPaused, prefersReducedMotion]);

  useEffect(() => {
    if (index >= items.length) {
      setIndex(0);
    }
  }, [index, items.length]);

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStartX(e.touches[0]?.clientX ?? null);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const startX = touchStartX;
    setTouchStartX(null);
    const endX = e.changedTouches[0]?.clientX;
    if (startX === null || endX === undefined || items.length <= 1) return;
    const diff = startX - endX;
    // In RTL layout: dragging left (diff > 50) moves to next slide
    if (diff > 50) {
      setIndex((prev) => (prev + 1) % items.length);
    } else if (diff < -50) {
      // dragging right (diff < -50) moves to previous slide
      setIndex((prev) => (prev === 0 ? items.length - 1 : prev - 1));
    }
    setTouchStartX(null);
  };

  const active = items[index] ?? null;
  const desktopId = normalizeMediaId(active?.mediaDesktopId)
    || normalizeMediaId(active?.mediaId)
    || normalizeMediaId(active?.mediaMobileId)
    || '';
  const mobileId = normalizeMediaId(active?.mediaMobileId)
    || normalizeMediaId(active?.mediaDesktopId)
    || normalizeMediaId(active?.mediaId)
    || '';
  const activeId = active?.id ?? FALLBACK_ID;
  const useFallbackImage = failedSlideId === activeId;
  const desktopSrc = useFallbackImage
    ? FALLBACK_SRC
    : desktopId
      ? '/api/media/' + desktopId + '?type=original'
      : FALLBACK_SRC;
  const mobileSrc = useFallbackImage
    ? FALLBACK_SRC
    : mobileId
      ? '/api/media/' + mobileId + '?type=original'
      : desktopSrc;
  const href = active?.href && active.href.trim().length > 0 ? active.href.trim() : '/store';
  const imageAlt = active?.id === FALLBACK_ID
    ? 'محصولات طبیعی طب احمدی'
    : 'بنر اطلاع‌رسانی فروشگاه طب احمدی';

  const hasDots = items.length > 1;

  return (
    <Box sx={{ width: '100%', py: { xs: 1.5, md: 2 } }}>
      <Container maxWidth="lg" sx={{ px: { xs: 1.5, sm: 2 } }}>
        <Stack alignItems="center" sx={{ width: '100%', position: 'relative' }}>
          <Box
            role="region"
            aria-label="بنرهای فروشگاه"
            aria-roledescription="اسلایدشو"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={() => setTouchStartX(null)}
            sx={{
              position: 'relative',
              width: '100%',
              // These ratios match the upload guidance in the slide manager.
              // Mobile uses its own 16:9 asset; desktop uses the 16:6 banner.
              aspectRatio: { xs: '16 / 9', md: '16 / 6' },
              borderRadius: { xs: 3, sm: 4, md: 5 },
              overflow: 'hidden',
              bgcolor: '#F6F7F1',
              border: '1px solid',
              borderColor: 'divider',
              boxShadow: '0 10px 32px rgba(42, 90, 68, 0.08)',
              touchAction: 'pan-y pinch-zoom',
            }}
          >
            <Link href={href} style={{ textDecoration: 'none', display: 'block', width: '100%', height: '100%' }}>
              <picture style={{ display: 'block', width: '100%', height: '100%' }}>
                <source media="(max-width: 899px)" srcSet={mobileSrc === FALLBACK_SRC ? FALLBACK_SRC_SET : mobileSrc}
                  sizes={mobileSrc === FALLBACK_SRC ? BANNER_SIZES : undefined} />
                <source media={DESKTOP_BREAKPOINT} srcSet={desktopSrc === FALLBACK_SRC ? FALLBACK_SRC_SET : desktopSrc}
                  sizes={desktopSrc === FALLBACK_SRC ? BANNER_SIZES : undefined} />
                <img
                  src={desktopSrc}
                  srcSet={desktopSrc === FALLBACK_SRC ? FALLBACK_SRC_SET : undefined}
                  sizes={desktopSrc === FALLBACK_SRC ? BANNER_SIZES : undefined}
                  alt={imageAlt}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  style={{
                    width: '100%',
                    height: '100%',
                    // Preserve the entire uploaded artwork on every viewport.
                    objectFit: 'contain',
                    objectPosition: "center",
                    display: 'block',
                    backgroundColor: '#F6F7F1',
                  }}
                  onError={() => {
                    if (!useFallbackImage) setFailedSlideId(activeId);
                  }}
                />
              </picture>
            </Link>

            {isLoading && !active && (
              <Skeleton
                variant="rectangular"
                sx={{ position: 'absolute', inset: 0, bgcolor: 'rgba(var(--mui-palette-common-backgroundChannel) / 0.2)' }}
              />
            )}

            {hasDots && (
              <Stack
                direction="row"
                spacing={0.25}
                alignItems="center"
                role="group"
                aria-label="کنترل اسلایدها"
                sx={{
                  position: 'absolute',
                  bottom: { xs: 10, sm: 14 },
                  left: '50%',
                  transform: 'translateX(-50%)',
                  zIndex: 2,
                  bgcolor: 'rgba(0, 0, 0, 0.35)',
                  backdropFilter: 'blur(8px)',
                  px: 0.5,
                  borderRadius: 3,
                  maxWidth: 'calc(100% - 28px)',
                  overflowX: 'auto',
                  overscrollBehaviorX: 'contain',
                  scrollbarWidth: 'none',
                  '&::-webkit-scrollbar': { display: 'none' },
                }}
              >
                {!prefersReducedMotion && (
                  <IconButton
                    aria-label={isPaused ? 'ادامهٔ پخش خودکار بنرها' : 'توقف پخش خودکار بنرها'}
                    aria-pressed={isPaused}
                    onClick={() => setIsPaused((paused) => !paused)}
                    sx={{
                      width: 44,
                      height: 44,
                      flexShrink: 0,
                      color: '#FFFFFF',
                      '&:hover': { bgcolor: 'rgba(255,255,255,.16)' },
                      '&:focus-visible': { outline: '2px solid #FFFFFF', outlineOffset: -3 },
                    }}
                  >
                    {isPaused ? <Play size={17} aria-hidden="true" /> : <Pause size={17} aria-hidden="true" />}
                  </IconButton>
                )}
                {items.map((item, idx) => (
                  <Box
                    key={item.id}
                    component="button"
                    type="button"
                    aria-label={`نمایش بنر ${idx + 1}`}
                    aria-current={idx === index ? 'true' : undefined}
                    onClick={() => setIndex(idx)}
                    sx={{
                      position: 'relative',
                      width: 32,
                      minWidth: 32,
                      height: 40,
                      p: 0,
                      border: 'none',
                      cursor: 'pointer',
                      borderRadius: 2,
                      bgcolor: 'transparent',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      '&::after': {
                        content: '""',
                        display: 'block',
                        width: idx === index ? 22 : 8,
                        height: 8,
                        borderRadius: '10px',
                        bgcolor: idx === index ? '#FFFFFF' : 'rgba(255, 255, 255, 0.58)',
                        transition: 'width 200ms ease, background-color 200ms ease',
                      },
                      '&:hover::after': { bgcolor: '#FFFFFF' },
                      '&:focus-visible': { outline: '2px solid', outlineColor: '#FFFFFF', outlineOffset: 2 },
                    }}
                  />
                ))}
              </Stack>
            )}

            {items.length > 1 && (
              <>
                <IconButton
                  aria-label="بنر قبلی"
                  onClick={() => setIndex((prev) => (prev === 0 ? items.length - 1 : prev - 1))}
                  sx={{
                    position: 'absolute',
                    right: { xs: 8, sm: 14 },
                    top: '50%',
                    transform: 'translateY(-50%)',
                    zIndex: 2,
                    bgcolor: 'rgba(255, 255, 255, 0.9)',
                    backdropFilter: 'blur(8px)',
                    color: 'primary.main',
                    boxShadow: '0 4px 14px rgba(0, 0, 0, 0.12)',
                    width: 44,
                    height: 44,
                    minWidth: 44,
                    minHeight: 44,
                    transition: 'all 160ms ease',
                    '&:hover': {
                      bgcolor: '#FFFFFF',
                      transform: 'translateY(-50%) scale(1.08)',
                    },
                  }}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </IconButton>

                <IconButton
                  aria-label="بنر بعدی"
                  onClick={() => setIndex((prev) => (prev + 1) % items.length)}
                  sx={{
                    position: 'absolute',
                    left: { xs: 8, sm: 14 },
                    top: '50%',
                    transform: 'translateY(-50%)',
                    zIndex: 2,
                    bgcolor: 'rgba(255, 255, 255, 0.9)',
                    backdropFilter: 'blur(8px)',
                    color: 'primary.main',
                    boxShadow: '0 4px 14px rgba(0, 0, 0, 0.12)',
                    width: 44,
                    height: 44,
                    minWidth: 44,
                    minHeight: 44,
                    transition: 'all 160ms ease',
                    '&:hover': {
                      bgcolor: '#FFFFFF',
                      transform: 'translateY(-50%) scale(1.08)',
                    },
                  }}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                    <path d="m15 18-6-6 6-6" />
                  </svg>
                </IconButton>
              </>
            )}
          </Box>
        </Stack>
      </Container>
    </Box>
  );
}
