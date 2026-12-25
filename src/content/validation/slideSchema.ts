import { z } from 'zod';
import { zObjectIdString } from '@/lib/z';
import { getSlidePresentation, slidePlacements, slideRatios, slideFits } from '../slide-presentation';

function isValidHref(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  return /^https?:\/\//i.test(trimmed);
}

export const slideCreateSchema = z.object({
  mediaDesktopId: zObjectIdString,
  mediaMobileId: z.preprocess(
    (value) => {
      if (value === null || typeof value === 'undefined') return undefined;
      const normalized = String(value).trim();
      return normalized.length > 0 ? normalized : undefined;
    },
    zObjectIdString.optional(),
  ),
  href: z
    .string()
    .trim()
    .min(1, 'لینک الزامی است')
    .refine(isValidHref, { message: 'لینک باید با / شروع شود یا آدرس کامل باشد' }),
  placement: z.enum(slidePlacements).default('hero'),
  ratio: z.enum(slideRatios).optional(),
  fit: z.enum(slideFits).default('contain'),
  enabled: z.boolean().default(true),
  priority: z.number().int().min(0).max(999).default(0),
}).transform((input) => ({ ...input, ...getSlidePresentation(input) }));

export const slideUpdateSchema = slideCreateSchema;

export type SlideCreateInput = z.infer<typeof slideCreateSchema>;
