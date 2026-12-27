import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { connectMongoose } from '@/lib/mongoose';
import { integrationLastSuccess } from '@/observability/integration-health';

const LEASE_MS = 180_000;
type Result = { checked: number; updated: number; failed: number; durationMs?: number | null };
type Health = {
  _id: string;
  owner?: string;
  leaseUntil?: Date;
  startedAt?: Date;
  completedAt?: Date;
  lastSuccessAt?: Date;
  result?: Result;
  error?: string | null;
};

function collection() {
  if (!mongoose.connection.db) throw new Error('MongoDB is not connected');
  return mongoose.connection.db.collection<Health>('integration_health');
}

export async function acquireTapinSyncLease() {
  await connectMongoose();
  const owner = randomUUID();
  const now = new Date();
  try {
    await collection().updateOne(
      { _id: 'tapin-sync', $or: [{ leaseUntil: { $lte: now } }, { leaseUntil: { $exists: false } }] },
      { $set: { owner, leaseUntil: new Date(now.getTime() + LEASE_MS), startedAt: now } },
      { upsert: true },
    );
    return owner;
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return null;
    throw error;
  }
}

export async function renewTapinSyncLease(owner: string) {
  const result = await collection().updateOne(
    { _id: 'tapin-sync', owner, leaseUntil: { $gt: new Date() } },
    { $set: { leaseUntil: new Date(Date.now() + LEASE_MS) } },
  );
  return result.matchedCount === 1;
}

export async function finishTapinSyncLease(owner: string, result: Result, error?: string) {
  const now = new Date();
  const health = await collection().findOne({ _id: 'tapin-sync', owner }, { projection: { startedAt: 1 } });
  const durationMs = health?.startedAt ? Math.max(0, now.getTime() - health.startedAt.getTime()) : null;
  await collection().updateOne(
    { _id: 'tapin-sync', owner },
    {
      $set: { completedAt: now, result: { ...result, durationMs }, error: error ?? null, ...(!error && result.failed === 0 ? { lastSuccessAt: now } : {}) },
      $unset: { owner: '', leaseUntil: '' },
    },
  );
}

export async function readTapinSyncHealth() {
  await connectMongoose();
  const health = await collection().findOne({ _id: 'tapin-sync' });
  return {
    apiLastSuccessAt: await integrationLastSuccess('tapin'),
    running: Boolean(health?.leaseUntil && health.leaseUntil.getTime() > Date.now()),
    lastRunAt: health?.startedAt?.toISOString() ?? null,
    lastSuccessAt: health?.lastSuccessAt?.toISOString() ?? null,
    lastResult: health?.result && health.completedAt
      ? { ...health.result, at: health.completedAt.toISOString(), ...(health.error ? { error: health.error } : {}) }
      : null,
  };
}
