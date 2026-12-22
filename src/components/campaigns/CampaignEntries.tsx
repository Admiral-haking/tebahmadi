import Link from 'next/link';
import { publicCampaignEntries } from '@/campaigns/public-entries';
import CampaignFloating from './CampaignFloating';
import styles from './campaign-entries.module.css';

export async function CampaignHomeBanner() {
  const { banner } = await publicCampaignEntries();
  if (!banner) return null;
  return <section className={styles.banner} dir="rtl" aria-label={banner.title}>
    <div className={styles.bannerText}>
      <h2>{banner.title}</h2><p>{banner.headline}</p>
      <Link href={'/cart?campaign=' + encodeURIComponent(banner.slug)}>{banner.bannerLabel}</Link>
    </div>
  </section>;
}

export async function CampaignFloatingEntry() {
  const { floating } = await publicCampaignEntries();
  return floating ? <CampaignFloating slug={floating.slug} title={floating.title} /> : null;
}
