import { createHash } from 'node:crypto';
import type { Db, MongoClient } from 'mongodb';
import { z } from 'zod';
import { cache } from 'react';
import { builtinFingerprint, readCorpusInfo } from './poetry-corpus';
import type { Definition } from './definition';
import { activeFilter } from './catalog';
import { connectMongoose, isMongoConfigured } from '@/lib/mongoose';
import { supportsMongoTransactions } from '@/lib/mongo';
import { appearanceReadable } from './appearance';
import { appearanceSchema } from './appearance-schema';
import { landingInformationSchema } from './landing-information';

export const poetryFingerprint = builtinFingerprint;
export type PoetryClearance = { approved: boolean; fingerprint: string; edition: string; reference: string };
const clearanceInput = z.strictObject({
  approved: z.boolean(), edition: z.string().trim().max(200), reference: z.string().trim().max(500),
  version: z.int().nonnegative(),
}).refine(value => !value.approved || Boolean(value.edition && value.reference));
export type StoredPoetryClearance = PoetryClearance & { _id: string; version: number };
export function isCurrentPoetryClearance(row: PoetryClearance | null | undefined, fingerprint = poetryFingerprint) {
  return Boolean(row?.approved && row.fingerprint === fingerprint &&
    row.edition?.trim() && row.reference?.trim());
}
export type YaldaPool = {
  _id: string; enabled: boolean; remaining: number; checkout?: { priority: number }; data: Definition;
};
export function selectYaldaLanding(pools: YaldaPool[], now: Date) {
  const match = pools.filter(pool => pool.enabled && pool.checkout && pool.remaining > 0 &&
    pool.data.slug === 'yalda' && pool.data.copy?.gift && pool.data.start && pool.data.end &&
    Date.parse(pool.data.start) <= +now && +now < Date.parse(pool.data.end))
    .sort((a, b) => b.checkout!.priority - a.checkout!.priority || a._id.localeCompare(b._id))[0];
  const parsed = appearanceSchema.safeParse(match?.data.appearance);
  const appearance = parsed.success && appearanceReadable(parsed.data) ? parsed.data : undefined;
  const information = landingInformationSchema.safeParse(match?.data.information);
  return match ? { pool: match._id, end: match.data.end!, maxReadings: match.data.maxReadings,
    requireFortune: match.data.requireFortune === true,
    slug: match.data.slug, title: match.data.title, headline: match.data.headline,
    copy: match.data.copy!, appearance, information: information.success ? information.data : undefined,
    featuredSkus: match.data.featuredSkus, homeBanner: match.data.homeBanner === true, bannerLabel: match.data.bannerLabel,
    floatingButton: match.data.floatingButton === true } : null;
}
export async function reserveFortuneRead(db: Db, pool: string, visitor: string, limit: number, expiresAt: Date) {
  if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isFinite(+expiresAt)) return false;
  const _id = createHash('sha256').update(pool + ':' + visitor).digest('hex');
  const counts = db.collection<{ _id: string; count: number; expiresAt: Date }>('hafez_read_counts');
  const filter = { _id, count: { $lt: limit } };
  const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt } };
  try {
    return Boolean(await counts.findOneAndUpdate(filter, update, { upsert: true, returnDocument: 'after' }));
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    return Boolean(await counts.findOneAndUpdate(filter, update, { returnDocument: 'after' }));
  }
}
export async function readPoetryClearance(db: Db) {
  return db.collection<StoredPoetryClearance>('campaign_publication_settings')
    .findOne({ _id: 'hafez' });
}
export async function savePoetryClearance(client: MongoClient, input: unknown, actor: string) {
  const value = clearanceInput.parse(input);
  const db = client.db();
  try {
    return await client.withSession(session => session.withTransaction(async () => {
      const { fingerprint } = await readCorpusInfo(db, session);
      const saved = await db.collection<StoredPoetryClearance>('campaign_publication_settings').findOneAndUpdate(
        { _id: 'hafez', version: value.version },
        { $set: { approved: value.approved, edition: value.edition, reference: value.reference,
          fingerprint }, $inc: { version: 1 } },
        { session, upsert: value.version === 0, returnDocument: 'after' },
      );
      if (!saved) throw new Error('VERSION_CONFLICT');
      await db.collection('campaign_publication_audit').insertOne({
        approved: saved.approved, edition: saved.edition, reference: saved.reference,
        fingerprint: saved.fingerprint, version: saved.version, actor, created: new Date(),
      }, { session });
      return saved;
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } }));
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new Error('VERSION_CONFLICT');
    throw error;
  }
}
// Both the commercial campaign and the exact poetry edition must be approved.
export const publicYaldaLanding = cache(async function publicYaldaLanding() {
  if (process.env.CAMPAIGN_CHECKOUT !== '1' || !isMongoConfigured()) return null;
  try {
    const mongo = await connectMongoose();
    if (!supportsMongoTransactions()) return null;
    const db = mongo.connection.db!;
    const [clearance, corpus] = await Promise.all([readPoetryClearance(db), readCorpusInfo(db)]);
    if (!isCurrentPoetryClearance(clearance, corpus.fingerprint)) return null;
    const now = new Date();
    const pools = await db.collection<YaldaPool>('campaign_pools')
      .find({ ...activeFilter(now), 'data.slug': 'yalda' }, {
        projection: { enabled: 1, remaining: 1, 'checkout.priority': 1, 'data.slug': 1,
          'data.title': 1, 'data.headline': 1, 'data.copy': 1, 'data.appearance': 1, 'data.information': 1, 'data.featuredSkus': 1, 'data.start': 1, 'data.end': 1,
          'data.homeBanner': 1, 'data.bannerLabel': 1, 'data.floatingButton': 1, 'data.maxReadings': 1, 'data.requireFortune': 1 },
      })
      .sort({ 'checkout.priority': -1, _id: 1 }).limit(32).toArray();
    const landing = selectYaldaLanding(pools, now);
    return landing && { ...landing, poetryFingerprint: corpus.fingerprint };
  } catch {
    return null;
  }
});
