export const FAVORITE_LIMIT = 100;
export const isFavoriteId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{24}$/.test(value);
export const isFavoriteIds = (value: unknown): value is string[] => Array.isArray(value) &&
  value.length <= FAVORITE_LIMIT && value.every(isFavoriteId) && new Set(value).size === value.length;

export function mergeFavoriteIds(current: string[], incoming: string[]) {
  const ids = [...new Set([...current, ...incoming])];
  if (ids.length > FAVORITE_LIMIT) throw Error('FAVORITE_LIMIT');
  return ids;
}
