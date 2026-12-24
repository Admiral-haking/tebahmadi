import { z } from "zod";

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const mediaId = z.string().regex(/^[0-9a-f]{24}$/);
export const appearanceSchema = z.strictObject({
  accent: color, background: color, surface: color, text: color, onAccent: color,
  artworkId: mediaId.optional(),
  giftClosedArtworkId: mediaId.optional(),
  giftOpenArtworkId: mediaId.optional(),
  motion: z.boolean(), audioEnabled: z.boolean(), volume: z.int().min(0).max(100),
});
export type Appearance = z.infer<typeof appearanceSchema>;
