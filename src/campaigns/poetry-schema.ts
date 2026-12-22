import { z } from "zod";

const sourceUrl = z.url().max(1000).refine(value => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch { return false; }
});
const poem = z.strictObject({
  number: z.int().min(1).max(2000),
  lines: z.array(z.string().trim().min(1).max(1000)).min(2).max(300)
    .refine(lines => lines.length % 2 === 0, "Each poem must contain complete couplets"),
});
export const corpusSchema = z.strictObject({
  edition: z.string().trim().min(1).max(200),
  attribution: z.string().trim().min(1).max(200),
  sourceUrl,
  poems: z.array(poem).min(1).max(2000)
    .refine(rows => rows.every((row, i) => row.number === i + 1), "Numbers must be consecutive from 1"),
}).refine(value => new TextEncoder().encode(JSON.stringify(value)).byteLength <= 8 * 1024 * 1024, "Corpus too large");
export type PoetryCorpus = z.infer<typeof corpusSchema>;
