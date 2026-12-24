'use client';

import { IconButton } from '@mui/material';
import { Heart } from 'lucide-react';
import { isFavoriteId } from './favorites';
import { useFavorites } from './FavoritesProvider';

export default function FavoriteButton({ id, title }: { id: string; title: string }) {
  const favorites = useFavorites();
  if (!favorites || !isFavoriteId(id)) return null;
  const active = favorites.ids.includes(id);
  return <IconButton type="button" size="small" disabled={!favorites.ready || favorites.busy}
    aria-pressed={active} aria-label={`${active ? 'حذف از' : 'افزودن به'} علاقه‌مندی‌ها · ${title}`}
    onClick={() => favorites.toggle(id)}>
    <Heart size={20} fill={active ? 'currentColor' : 'none'} color={active ? '#a51e39' : 'currentColor'} aria-hidden="true" />
  </IconButton>;
}
