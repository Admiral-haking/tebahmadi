'use client';
import CardGiftcardIcon from '@mui/icons-material/CardGiftcard';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import styles from './campaign-entries.module.css';

export default function CampaignFloating({ slug, title }: { slug: string; title: string }) {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    try { setVisible(sessionStorage.getItem('campaign-gift-dismissed:' + slug) !== '1'); }
    catch { setVisible(true); }
  }, [slug]);
  const excluded = ['/cart', '/checkout', '/payments', '/auth', '/orders'];
  if (!visible || excluded.some(path => pathname === path || pathname.startsWith(path + '/'))) return null;
  return <aside className={styles.floating} aria-label={'هدیهٔ جشنواره ' + title} dir="rtl">
    <Link href={'/cart?campaign=' + encodeURIComponent(slug)} aria-label={'مشاهده هدایا و مزایای ' + title}>
      <CardGiftcardIcon aria-hidden="true" />
    </Link>
    <button type="button" aria-label="بستن دکمهٔ هدیه" onClick={() => {
      setVisible(false);
      try { sessionStorage.setItem('campaign-gift-dismissed:' + slug, '1'); } catch { /* storage may be unavailable */ }
    }}>×</button>
  </aside>;
}
