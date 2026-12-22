import type { Metadata } from 'next';
import FavoriteList from '@/features/favorites/FavoriteList';

export const metadata: Metadata = { title: 'علاقه‌مندی‌ها', robots: { index: false, follow: false } };

export default function FavoritesPage() {
  return <FavoriteList />;
}
