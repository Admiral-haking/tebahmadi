import { z } from 'zod';
import { FAVORITE_LIMIT, isFavoriteId } from './favorites';

export const favoriteIdSchema = z.string().refine(isFavoriteId);
export const favoriteIdsSchema = z.array(favoriteIdSchema).max(FAVORITE_LIMIT)
  .refine(ids => new Set(ids).size === ids.length);
export const favoriteMutationSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('set'), id: favoriteIdSchema, enabled: z.boolean() }),
  z.strictObject({ type: z.literal('merge'), ids: favoriteIdsSchema }),
]);
