import Link from 'next/link';
import { publicYaldaLanding } from '@/campaigns/yalda-publication';
import FloatingYalda from './FloatingYalda';
import styles from './yalda-entry.module.css';
import { appearanceStyle } from '@/campaigns/appearance';
import type { CSSProperties } from 'react';

export async function YaldaHomeBanner() {
  const data = await publicYaldaLanding();
  if (!data?.homeBanner || !data.bannerLabel) return null;
  return <section className={styles.banner} dir="rtl" aria-label={data.title}
    style={appearanceStyle(data.appearance) as CSSProperties}>
    <div className={styles.bannerText}>
      <h2>{data.title}</h2><p>{data.headline}</p>
      <Link href="/yalda">{data.bannerLabel}</Link>
    </div>
    <div className={styles.art} aria-hidden="true" style={data.appearance?.artworkId
      ? { backgroundImage: `url(/api/media/${data.appearance.artworkId}?type=mobile), url(/images/yalda-table-v2-720.webp)` } : undefined} />
  </section>;
}
export async function YaldaFloatingEntry() {
  const data = await publicYaldaLanding();
  return data?.floatingButton ? <FloatingYalda title={data.title} /> : null;
}
