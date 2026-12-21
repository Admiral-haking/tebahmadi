import { z } from "zod";
import poems from "./hafez.json";

export const poemNumber = z.int().min(1).max(poems.length);
export const poemSetting = z.strictObject({
  number: poemNumber,
  version: z.int().nonnegative(),
  enabled: z.boolean(),
  reflection: z.string().trim().max(2000),
});
export const poemBatch = z.array(poemSetting).min(1).max(poems.length)
  .refine(rows => new Set(rows.map(row=>row.number)).size===rows.length);
