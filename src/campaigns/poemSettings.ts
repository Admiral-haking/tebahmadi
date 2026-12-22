import { z } from "zod";
import type { Db } from "mongodb";
import { builtinCorpus, builtinFingerprint } from "./poetry-corpus";

// Validation follows the active edition. The bundled edition retains its original bound.
export function poemSchemas(count: number) {
  if (!Number.isSafeInteger(count) || count < 1 || count > 2000) throw Error("INVALID_CORPUS");
  const poemNumber = z.int().min(1).max(count);
  const poemSetting = z.strictObject({
    number: poemNumber, version: z.int().nonnegative(), enabled: z.boolean(),
    reflection: z.string().trim().max(2000),
  });
  const poemBatch = z.array(poemSetting).min(1).max(count)
    .refine(rows => new Set(rows.map(row => row.number)).size === rows.length);
  return { poemNumber, poemSetting, poemBatch };
}
export const { poemNumber, poemSetting, poemBatch } = poemSchemas(builtinCorpus.poems.length);
export type PoemSettingRow = { _id: number | string; number?: number; corpus?: string;
  version: number; reflection: string; enabled: boolean; actor: string; updated: Date };
export function poemSettingId(fingerprint: string, number: number) {
  return fingerprint === builtinFingerprint ? number : fingerprint + ":" + number;
}
export async function readPoemSettings(db: Db, fingerprint: string) {
  const filter = fingerprint === builtinFingerprint
    ? { corpus: { $exists: false } } : { corpus: fingerprint };
  return db.collection<PoemSettingRow>("campaign_poems").find(filter, { limit: 2000 }).toArray();
}
