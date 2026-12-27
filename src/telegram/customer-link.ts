import { createHash, randomBytes } from 'node:crypto';
import type { Db } from 'mongodb';

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
export const validCustomerLink = (token: string) => /^[A-Za-z0-9_-]{43}$/.test(token);
export function sameStoreOrigin(origin: string | null, configured: string | undefined) {
  try {
    const url = new URL(configured ?? '');
    return url.protocol === 'https:' && origin === url.origin;
  } catch { return false; }
}

export async function createCustomerLink(db: Db, telegramId: string) {
  if (!/^\d{1,20}$/.test(telegramId)) throw new Error('Invalid Telegram identity');
  const token = randomBytes(32).toString('base64url');
  await db.collection('telegram_customer_challenges').insertOne({
    _id: hash(token) as never, telegramId, expiresAt: new Date(Date.now() + 10 * 60_000),
  });
  return token;
}

// Only an authenticated website session may call this function. A Telegram
// identity can be associated with one site account at a time.
export async function consumeCustomerLink(db: Db, token: string, userId: string) {
  if (!validCustomerLink(token) || !/^[a-f0-9]{24}$/i.test(userId)) return null;
  const confirmation = randomBytes(16).toString('base64url');
  const challenge = await db.collection('telegram_customer_challenges').findOneAndUpdate({
    _id: hash(token) as never, expiresAt: { $gt: new Date() }, userId: { $exists: false },
  }, { $set: { userId, confirmationHash: hash(confirmation), claimedAt: new Date() } }, { returnDocument: 'after' });
  return challenge ? confirmation : null;
}

// The confirmation is visible only in the authenticated website session.
export async function confirmCustomerLink(db: Db, telegramId: string, confirmation: string) {
  if (!/^[A-Za-z0-9_-]{22}$/.test(confirmation)) return false;
  const challenge = await db.collection('telegram_customer_challenges').findOneAndDelete({
    confirmationHash: hash(confirmation), telegramId, userId: { $type: 'string' }, expiresAt: { $gt: new Date() },
  });
  if (!challenge || !/^[a-f0-9]{24}$/i.test(String(challenge.userId))) return false;
  const links = db.collection('telegram_customer_links');
  await links.createIndex({ userId: 1 }, { unique: true, name: 'telegram_customer_user_unique' });
  try {
    await links.insertOne({ _id: telegramId as never, userId: challenge.userId, linkedAt: new Date() });
    return true;
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      return Boolean(await links.findOne({ _id: telegramId as never, userId: challenge.userId }));
    }
    throw error;
  }
}

export async function linkedCustomerId(db: Db, telegramId: string) {
  const link = await db.collection('telegram_customer_links').findOne(
    { _id: telegramId as never }, { projection: { userId: 1 } },
  );
  return typeof link?.userId === 'string' && /^[a-f0-9]{24}$/i.test(link.userId) ? link.userId : null;
}
