import mongoose from 'mongoose';

type Provider = 'telegram' | 'tapin';
const lastWrite = new Map<string, number>();

// Best-effort health telemetry must never delay or change a provider operation.
export function recordIntegrationSuccess(provider: Provider) {
  const db = mongoose.connection.db;
  if (!db) return;
  const now = Date.now();
  if (now - (lastWrite.get(provider) ?? 0) < 30_000) return;
  lastWrite.set(provider, now);
  void db.collection('integration_health').updateOne(
    { _id: (provider + '-api') as never }, { $set: { lastSuccessAt: new Date(now) } }, { upsert: true },
  ).catch(() => { lastWrite.delete(provider); });
}

export async function integrationLastSuccess(provider: Provider) {
  const db = mongoose.connection.db;
  if (!db) return null;
  const row = await db.collection('integration_health').findOne({ _id: (provider + '-api') as never });
  return row?.lastSuccessAt instanceof Date ? row.lastSuccessAt.toISOString() : null;
}
