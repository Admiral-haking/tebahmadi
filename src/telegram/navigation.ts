import { createHash } from 'node:crypto';
import type { Db } from 'mongodb';
import type { MenuPage } from './menu';

type Navigation = { page?: MenuPage; orderId?: unknown; updatedAt?: Date; expiresAt?: Date };
function key(chat: string, topic: number | undefined, user: string) {
  return createHash('sha256').update(JSON.stringify([chat, topic ?? null, user])).digest('hex');
}
export async function readNavigation(db: Db, chat: string, topic: number | undefined, user: string) {
  return await db.collection<Navigation>('telegram_navigation').findOne(
    { _id: key(chat, topic, user) as never }, { projection: { page: 1, orderId: 1 } },
  );
}
export async function saveNavigation(db: Db, chat: string, topic: number | undefined, user: string, value: Navigation) {
  await db.collection<Navigation>('telegram_navigation').updateOne(
    { _id: key(chat, topic, user) as never },
    { $set: { ...value, updatedAt: new Date(), expiresAt: new Date(Date.now() + 30 * 86400000) } },
    { upsert: true },
  );
}
