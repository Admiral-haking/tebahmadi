'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Box, Stack } from '@mui/material';
import { Pause, Play } from 'lucide-react';
import { slideAspectRatio } from '@/content/slide-presentation';
import InstagramBannerCarousel, { type SlideItem } from './instagram-banner.client';

function VerticalBanner({ slides, side }: { slides: SlideItem[]; side: 'left' | 'right' }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [failedId, setFailedId] = useState<string>();
  const [touchX, setTouchX] = useState<number | null>(null);
  const active = slides[index % slides.length];
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPaused(motion.matches);
    update();
    motion.addEventListener('change', update);
    return () => motion.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (paused || slides.length < 2) return;
    const timer = window.setInterval(() => setIndex(i => (i + 1) % slides.length), 7000);
    return () => window.clearInterval(timer);
  }, [paused, slides.length]);
  if (!active) return null;
  const media = active.mediaDesktopId || active.mediaId || active.mediaMobileId;
  const mobile = active.mediaMobileId || media;
  return (
    <Box component="aside" aria-label={side === 'right' ? 'بنرهای سمت راست' : 'بنرهای سمت چپ'}
      sx={{ gridArea: side, minWidth: 0, alignSelf: 'start', justifySelf: 'center',
        width: { xs: '100%', '@media (min-width: 1440px)': '100%' }, maxWidth: { xs: 220, '@media (min-width: 1440px)': 'none' } }}>
      <Box sx={{ position: 'relative', overflow: 'hidden', borderRadius: { xs: 2, md: 3 },
        aspectRatio: slideAspectRatio(slides[0]?.ratio ?? '2:3'), bgcolor: 'background.default',
        border: '1px solid', borderColor: 'divider', touchAction: 'pan-y pinch-zoom' }}
        onTouchStart={event => setTouchX(event.touches[0]?.clientX ?? null)}
        onTouchCancel={() => setTouchX(null)}
        onTouchEnd={event => {
          const end = event.changedTouches[0]?.clientX;
          if (touchX !== null && end !== undefined && Math.abs(touchX - end) > 50 && slides.length > 1) {
            setIndex(i => (i + (touchX > end ? 1 : slides.length - 1)) % slides.length);
          }
          setTouchX(null);
        }}>
        <Link href={active.href?.trim() || '/store'} style={{ display: 'block', width: '100%', height: '100%' }}>
          {failedId === active.id ? <Box sx={{ display: 'grid', placeItems: 'center', height: '100%', color: 'text.secondary' }}>تصویر در دسترس نیست</Box> :
            <picture style={{ display: 'block', width: '100%', height: '100%' }}>
              {mobile && <source media="(max-width: 899px)" srcSet={`/api/media/${mobile}?type=original`} />}
              <img src={`/api/media/${media}?type=original`} alt="بنر ویژه فروشگاه طب احمدی"
                loading="lazy" decoding="async" onError={() => setFailedId(active.id)}
                style={{ display: 'block', width: '100%', height: '100%', objectFit: active.fit ?? 'contain' }} />
            </picture>}
        </Link>
        {slides.length > 1 && <Stack direction="row" alignItems="center" justifyContent="center" gap={0.5}
          sx={{ position: 'absolute', bottom: 6, left: '50%', transform: 'translateX(-50%)',
            borderRadius: 3, px: 0.5, bgcolor: 'rgba(0,0,0,.55)', maxWidth: '95%', overflowX: 'auto' }}>
          <Box component="button" type="button" aria-label={paused ? 'پخش بنرها' : 'توقف بنرها'}
            onClick={() => setPaused(!paused)} sx={{ border: 0, bgcolor: 'transparent', color: 'white', p: 0.75, cursor: 'pointer', display: 'flex' }}>
            {paused ? <Play size={14} /> : <Pause size={14} />}
          </Box>
          {slides.map((slide, i) => <Box key={slide.id} component="button" type="button"
            aria-label={`نمایش بنر ${i + 1}`} aria-current={i === index ? 'true' : undefined}
            onClick={() => { setIndex(i); setFailedId(undefined); }}
            sx={{ width: 24, height: 28, p: 0, border: 0, borderRadius: 2, display: 'grid', placeItems: 'center',
              bgcolor: 'transparent', cursor: 'pointer', flexShrink: 0,
              '&::after': { content: '""', width: i === index ? 14 : 8, height: 8, borderRadius: 3,
                bgcolor: i === index ? 'white' : 'rgba(255,255,255,.55)' } }} />)}
        </Stack>}
      </Box>
    </Box>
  );
}

export default function HomeBannerLayoutClient({ slides }: { slides: SlideItem[] }) {
  const sides = useMemo(() => {
    const sorted = slides.filter(s => s.enabled !== false && (s.mediaDesktopId || s.mediaId || s.mediaMobileId))
      .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
    return { right: sorted.filter(s => s.placement === 'right'), left: sorted.filter(s => s.placement === 'left') };
  }, [slides]);
  if (!sides.left.length && !sides.right.length) return <InstagramBannerCarousel initialSlides={slides} />;
  const wideAreas = sides.right.length && sides.left.length ? '"right hero left"'
    : sides.right.length ? '"right hero"' : '"hero left"';
  return (
    <Box dir="rtl" sx={{ width: '100%', maxWidth: 1560, mx: 'auto', px: { xs: 1.5, sm: 2 },
      py: { xs: 1.5, md: 2 }, display: 'grid', gap: { xs: 1.5, md: 2 },
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
      gridTemplateAreas: sides.right.length && sides.left.length ? '"hero hero" "right left"'
        : sides.right.length ? '"hero hero" "right right"' : '"hero hero" "left left"',
      '@media (min-width: 1200px)': {
        gridTemplateAreas: wideAreas,
        gridTemplateColumns: sides.right.length && sides.left.length ? 'clamp(150px, 13vw, 200px) minmax(0, 1fr) clamp(150px, 13vw, 200px)'
          : sides.right.length ? 'clamp(150px, 13vw, 200px) minmax(0, 1fr)' : 'minmax(0, 1fr) clamp(150px, 13vw, 200px)',
      } }}>
      <Box sx={{ gridArea: 'hero', minWidth: 0 }}>
        <InstagramBannerCarousel initialSlides={slides} embedded />
      </Box>
      {sides.right.length > 0 && <VerticalBanner slides={sides.right} side="right" />}
      {sides.left.length > 0 && <VerticalBanner slides={sides.left} side="left" />}
    </Box>
  );
}
