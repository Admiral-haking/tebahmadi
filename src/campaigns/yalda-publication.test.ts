import { describe, expect, it } from 'vitest';
import { isCurrentPoetryClearance, selectYaldaLanding, poetryFingerprint } from './yalda-publication';
import { yalda } from './__fixtures__/yalda';
import { MongoClient, ObjectId } from 'mongodb';

describe('Yalda publication', () => {
  it('requires recorded clearance for the exact local corpus', () => {
    expect(isCurrentPoetryClearance(null)).toBe(false);
    expect(isCurrentPoetryClearance({ approved: true, fingerprint: 'old', edition: 'edition', reference: 'license' })).toBe(false);
    expect(isCurrentPoetryClearance({ approved: true, fingerprint: poetryFingerprint, edition: 'edition', reference: 'license' })).toBe(true);
    expect(isCurrentPoetryClearance({ approved: true, fingerprint: poetryFingerprint, edition: '', reference: 'license' })).toBe(false);
  });
  it('only selects an enabled, in-period Yalda campaign with copy and budget', () => {
    const now = new Date('2026-12-21T12:00:00Z');
    const data = { ...yalda, start: '2026-12-21T10:00:00Z', end: '2026-12-21T20:00:00Z' };
    const pool = { _id: 'yalda_1', enabled: true, remaining: 100, checkout: { priority: 1 }, data };
    expect(selectYaldaLanding([pool], now)?.slug).toBe('yalda');
    expect(selectYaldaLanding([{ ...pool, data: { ...data, requireFortune: true } }], now)?.requireFortune).toBe(true);
    expect(selectYaldaLanding([{ ...pool, enabled: false }], now)).toBeNull();
    expect(selectYaldaLanding([{ ...pool, remaining: 0 }], now)).toBeNull();
    expect(selectYaldaLanding([pool], new Date(data.end))).toBeNull();
    expect(selectYaldaLanding([{ ...pool, data: { ...data, slug: 'other' } }], now)).toBeNull();
  });
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === '1')('versions and revokes corpus clearance', async () => {
  const { savePoetryClearance, readPoetryClearance } = await import('./yalda-publication');
  const client = await MongoClient.connect('mongodb://127.0.0.1:27862/poetry_' + new ObjectId() + '?replicaSet=campaignDev');
  try {
    const db = client.db();
    expect(await readPoetryClearance(db)).toBeNull();
    const saved = await savePoetryClearance(client, { approved: true, edition: 'edition', reference: 'license', version: 0 }, 'admin');
    expect(isCurrentPoetryClearance(saved)).toBe(true);
    await expect(savePoetryClearance(client, { approved: false, edition: '', reference: '', version: 0 }, 'admin')).rejects.toThrow('VERSION_CONFLICT');
    await savePoetryClearance(client, { approved: false, edition: '', reference: '', version: 1 }, 'admin');
    expect(isCurrentPoetryClearance(await readPoetryClearance(db))).toBe(false);
    expect(await db.collection('campaign_publication_audit').countDocuments()).toBe(2);
  } finally { await client.close(); }
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === '1')('limits concurrent readings for one visitor', async () => {
  const { reserveFortuneRead } = await import('./yalda-publication');
  const client = await MongoClient.connect('mongodb://127.0.0.1:27862/reading_' + new ObjectId() + '?replicaSet=campaignDev');
  try {
    const expires = new Date(Date.now() + 60_000);
    const results = await Promise.all(Array.from({ length: 10 }, () =>
      reserveFortuneRead(client.db(), 'yalda_1', 'visitor', 2, expires)));
    expect(results.filter(Boolean)).toHaveLength(2);
    expect(await reserveFortuneRead(client.db(), 'yalda_1', 'other', 2, expires)).toBe(true);
  } finally { await client.close(); }
});
