import { z } from 'zod';

// Older carts can contain null when no campaign attribution was recorded.
export const cartAttributionSchema = z.object({
  campaign: z.string().trim().max(120).optional(),
  source: z.string().trim().max(120).optional(),
  medium: z.string().trim().max(120).optional(),
}).nullish().transform(value => value ?? undefined).optional();
