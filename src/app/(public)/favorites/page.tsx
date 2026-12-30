import type { Metadata } from 'next';
import FavoriteList from '@/features/favorites/FavoriteList';
import { generatePageMetadata } from '@/seo/services/metadataGenerator';

export async function generateMetadata(): Promise<Metadata> {
  const { metadata } = await generatePageMetadata({
    slug: '/favorites',
    defaults: { title: 'علاقه‌مندی‌های من', description: 'فهرست محصولات ذخیره‌شده برای دسترسی سریع در خرید بعدی.', noindex: true },
  });
  return metadata;
}

export default function FavoritesPage() {
  return <FavoriteList />;
}
