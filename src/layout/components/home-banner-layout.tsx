import { loadSlides } from '@/lib/cache';
import HomeBannerLayoutClient from './home-banner-layout.client';

export default async function HomeBannerLayout() {
  const slides = await loadSlides().catch(() => []);
  return <HomeBannerLayoutClient slides={slides} />;
}
