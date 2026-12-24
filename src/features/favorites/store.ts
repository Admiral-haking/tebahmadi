import { type Db, type ObjectId } from 'mongodb';
import { FAVORITE_LIMIT } from './favorites';

type Favorites = { _id: ObjectId; ids: string[] };

export async function readFavorites(db: Db, owner: ObjectId) {
  return (await db.collection<Favorites>('account_favorites').findOne({ _id: owner }))?.ids ?? [];
}

// The limit and the set update are checked atomically, including concurrent tabs.
export async function updateFavorites(db: Db, owner: ObjectId, ids: string[], enabled: boolean) {
  const favorites = db.collection<Favorites>('account_favorites');
  try { await favorites.updateOne({ _id: owner }, { $setOnInsert: { ids: [] } }, { upsert: true }); }
  catch (error) { if ((error as { code?: number }).code !== 11000) throw error; }
  const filter = enabled ? { _id: owner, $expr: { $lte: [
    { $size: { $setUnion: ['$ids', { $literal: ids }] } }, FAVORITE_LIMIT,
  ] } } : { _id: owner };
  const row = await favorites.findOneAndUpdate(filter, enabled
    ? { $addToSet: { ids: { $each: ids } } } : { $pull: { ids: { $in: ids } } },
  { returnDocument: 'after', includeResultMetadata: false });
  return row?.ids ?? null;
}
