import { describe, expect, it } from 'vitest';
import { MongoClient, ObjectId } from 'mongodb';
import { readFavorites, updateFavorites } from './store';

describe.runIf(Boolean(process.env.CART_TEST_MONGO_URI))('favorite storage', () => {
  it('enforces the limit atomically and isolates accounts', async () => {
    const client = await MongoClient.connect(process.env.CART_TEST_MONGO_URI!);
    try {
      const db = client.db(), owner = new ObjectId(), other = new ObjectId();
      const ids = Array.from({ length: 99 }, () => String(new ObjectId()));
      expect(await updateFavorites(db, owner, ids, true)).toHaveLength(99);
      const a = String(new ObjectId()), b = String(new ObjectId());
      const results = await Promise.all([updateFavorites(db, owner, [a], true), updateFavorites(db, owner, [b], true)]);
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await readFavorites(db, owner)).toHaveLength(100);
      expect(await readFavorites(db, other)).toEqual([]);
      expect(await updateFavorites(db, owner, [ids[0]], false)).toHaveLength(99);
    } finally { await client.close(); }
  });
});
