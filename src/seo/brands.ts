import { normalizePersianText } from '@/lib/format';

export function normalizeBrandName(value: string): string {
  return normalizePersianText(value).replace(/\s+/g, ' ').trim();
}

export function brandSlug(value: string): string {
  return normalizeBrandName(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');
}
