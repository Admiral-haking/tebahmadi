import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { Db } from 'mongodb';
import { z } from 'zod';

const configInput = z.strictObject({
  enabled: z.boolean(),
  accountId: z.string().trim().regex(/^[a-zA-Z0-9_-]{1,100}$/u).or(z.literal('')),
  accessToken: z.string().trim().max(4096).optional(),
});
type StoredConfig = {
  _id: string; enabled: boolean; accountId: string; token?: string;
  updatedAt: Date; updatedBy: string;
};

function encryptionKey(): Buffer {
  const key = Buffer.from(process.env.ZIBAL_REFUND_CONFIG_KEY ?? '', 'base64');
  if (key.length !== 32) throw new Error('refund_config_key_missing');
  return key;
}
function encryptToken(token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map(part => part.toString('base64')).join('.');
}
function decryptToken(stored: string): string {
  const [iv, tag, ciphertext] = stored.split('.').map(part => Buffer.from(part, 'base64'));
  if (!iv || !tag || !ciphertext) throw new Error('refund_config_invalid');
  const cipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv);
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(ciphertext), cipher.final()]).toString('utf8');
}
export function refundConfigKeyReady(): boolean {
  try { encryptionKey(); return true; } catch { return false; }
}
export async function readZibalRefundConfig(db: Db) {
  const row = await db.collection<StoredConfig>('payment_integration_settings').findOne({ _id: 'zibal_refund' });
  return {
    enabled: row?.enabled ?? false, accountId: row?.accountId ?? '',
    tokenConfigured: Boolean(row?.token), keyReady: refundConfigKeyReady(),
  };
}
export async function saveZibalRefundConfig(db: Db, input: unknown, actor: string) {
  const value = configInput.parse(input);
  const collection = db.collection<StoredConfig>('payment_integration_settings');
  const previous = await collection.findOne({ _id: 'zibal_refund' });
  const token = value.accessToken ? encryptToken(value.accessToken) : previous?.token;
  if (value.enabled && (!value.accountId || !token || !refundConfigKeyReady()))
    throw new Error('refund_config_incomplete');
  await collection.updateOne({ _id: 'zibal_refund' }, {
    $set: { enabled: value.enabled, accountId: value.accountId, updatedAt: new Date(), updatedBy: actor,
      ...(token ? { token } : {}) },
  }, { upsert: true });
  return readZibalRefundConfig(db);
}
export async function loadZibalRefundCredentials(db: Db, allowDisabled = false) {
  const row = await db.collection<StoredConfig>('payment_integration_settings').findOne({ _id: 'zibal_refund' });
  if ((!row?.enabled && !allowDisabled) || !row?.accountId || !row.token) throw new Error('refund_config_disabled');
  return { refundAccountId: row.accountId, refundAccessToken: decryptToken(row.token) };
}
