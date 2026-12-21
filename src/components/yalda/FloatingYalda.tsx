'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import Pomegranate from './Pomegranate';
import styles from './yalda-entry.module.css';

export default function FloatingYalda({ title }: { title: string }) {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    try { setVisible(sessionStorage.getItem('yalda-dismissed') !== '1'); }
    catch { setVisible(true); }
  }, []);
  const excluded = ['/cart', '/checkout', '/payments', '/auth', '/orders', '/yalda'];
  if (!visible || excluded.some(path => pathname === path || pathname.startsWith(path + '/'))) return null;
  return <aside className={styles.floating} aria-label={title} dir="rtl">
    <Link href="/yalda" aria-label={title}><Pomegranate /></Link>
    <button type="button" aria-label="بستن دکمه یلدا" onClick={() => {
      setVisible(false);
      try { sessionStorage.setItem('yalda-dismissed', '1'); } catch { /* storage may be unavailable */ }
    }}>×</button>
  </aside>;
}
