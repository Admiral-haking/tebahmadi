import { randomBytes, randomUUID } from 'node:crypto';
import type { Collection, Db, Filter } from 'mongodb';
import { assistantPlanDocumentSchema } from './contracts';
import { assistantTokenDigest } from './security';
import {
  assistantPlanClaimFilter,
  createPendingAssistantPlanRecord,
  type AssistantPlanRecord,
  type AssistantTokenRecord,
  validateAssistantTokenIssue,
} from './store-core';
import type { AssistantScope } from './security';

const TOKEN_COLLECTION = 'assistant_mcp_tokens';
const PLAN_COLLECTION = 'assistant_plans';
const MAX_ACTIVE_TOKENS_PER_OWNER = 12;

export function assistantCollections(db: Db): {
  tokens: Collection<AssistantTokenRecord>;
  plans: Collection<AssistantPlanRecord>;
} {
  return {
    tokens: db.collection<AssistantTokenRecord>(TOKEN_COLLECTION),
    plans: db.collection<AssistantPlanRecord>(PLAN_COLLECTION),
  };
}

export async function ensureAssistantIndexes(db: Db): Promise<void> {
  const { tokens, plans } = assistantCollections(db);
  await Promise.all([
    tokens.createIndex({ digest: 1 }, { unique: true, name: 'assistant_token_digest_unique' }),
    tokens.createIndex({ ownerId: 1, createdAt: -1 }, { name: 'assistant_token_owner_created' }),
    tokens.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'assistant_token_expiry_ttl' }),
    plans.createIndex({ ownerId: 1, createdAt: -1 }, { name: 'assistant_plan_owner_created' }),
    plans.createIndex({ status: 1, expiresAt: 1 }, { name: 'assistant_plan_status_expiry' }),
    plans.createIndex({ purgeAt: 1 }, { expireAfterSeconds: 0, name: 'assistant_plan_purge_ttl' }),
  ]);
}

export async function issueAssistantToken(
  db: Db,
  ownerId: string,
  input: { name: string; scopes: readonly string[]; expiresInDays: number },
  now = new Date(),
): Promise<{ token: string; record: AssistantTokenRecord }> {
  if (!validateAssistantTokenIssue(input)) throw new Error('invalid_assistant_token');
  const { tokens } = assistantCollections(db);
  const activeCount = await tokens.countDocuments({ ownerId, revokedAt: null, expiresAt: { $gt: now } });
  if (activeCount >= MAX_ACTIVE_TOKENS_PER_OWNER) throw new Error('assistant_token_limit');

  const token = `ta_${randomBytes(32).toString('base64url')}`;
  const record: AssistantTokenRecord = {
    _id: randomUUID(),
    digest: assistantTokenDigest(token),
    ownerId,
    name: input.name.trim(),
    scopes: input.scopes as AssistantScope[],
    createdAt: now,
    expiresAt: new Date(now.getTime() + input.expiresInDays * 24 * 60 * 60 * 1000),
    revokedAt: null,
  };
  await tokens.insertOne(record);
  return { token, record };
}

export async function findAssistantToken(db: Db, token: string): Promise<AssistantTokenRecord | null> {
  const { tokens } = assistantCollections(db);
  return tokens.findOne({ digest: assistantTokenDigest(token) });
}

export async function getAssistantTokenById(db: Db, id: string, ownerId?: string): Promise<AssistantTokenRecord | null> {
  const { tokens } = assistantCollections(db);
  return tokens.findOne({ _id: id, ...(ownerId ? { ownerId } : {}) });
}

export async function touchAssistantToken(db: Db, id: string, now = new Date()): Promise<void> {
  const { tokens } = assistantCollections(db);
  await tokens.updateOne({ _id: id, revokedAt: null }, { $set: { lastUsedAt: now } });
}

export async function listAssistantTokens(db: Db, ownerId: string): Promise<AssistantTokenRecord[]> {
  const { tokens } = assistantCollections(db);
  return tokens.find({ ownerId }).sort({ createdAt: -1 }).limit(50).toArray();
}

export async function revokeAssistantToken(
  db: Db,
  ownerId: string,
  id: string,
  now = new Date(),
): Promise<boolean> {
  const { tokens } = assistantCollections(db);
  const result = await tokens.updateOne(
    { _id: id, ownerId, revokedAt: null },
    { $set: { revokedAt: now } },
  );
  return result.modifiedCount === 1;
}

export async function createAssistantPlan(
  db: Db,
  input: {
    ownerId: string;
    source: 'panel' | 'codex';
    tokenId?: string;
    operation: unknown;
    summaryFa: string;
    warningsFa?: string[];
  },
  now = new Date(),
): Promise<AssistantPlanRecord> {
  const parsed = assistantPlanDocumentSchema.parse(input);
  const record = createPendingAssistantPlanRecord(parsed, now);
  const { plans } = assistantCollections(db);
  await plans.insertOne(record);
  return record;
}

export async function getAssistantPlan(db: Db, id: string): Promise<AssistantPlanRecord | null> {
  const { plans } = assistantCollections(db);
  return plans.findOne({ _id: id });
}

export async function listAssistantPlans(
  db: Db,
  ownerId: string,
  limit = 30,
): Promise<AssistantPlanRecord[]> {
  const { plans } = assistantCollections(db);
  return plans.find({ ownerId }).sort({ createdAt: -1 }).limit(Math.min(Math.max(limit, 1), 50)).toArray();
}

export async function claimAssistantPlan(
  db: Db,
  id: string,
  ownerId: string,
  now = new Date(),
): Promise<AssistantPlanRecord | null> {
  const { plans } = assistantCollections(db);
  return plans.findOneAndUpdate(
    assistantPlanClaimFilter(id, ownerId, now) as Filter<AssistantPlanRecord>,
    { $set: { status: 'running', updatedAt: now } },
    { returnDocument: 'after' },
  );
}

export async function rejectAssistantPlan(
  db: Db,
  id: string,
  ownerId: string,
  now = new Date(),
): Promise<boolean> {
  const { plans } = assistantCollections(db);
  const result = await plans.updateOne(
    assistantPlanClaimFilter(id, ownerId, now) as Filter<AssistantPlanRecord>,
    { $set: { status: 'rejected', updatedAt: now } },
  );
  return result.modifiedCount === 1;
}

export async function finishAssistantPlan(
  db: Db,
  id: string,
  status: 'approved' | 'failed',
  resultSummaryFa: string,
  now = new Date(),
): Promise<boolean> {
  const { plans } = assistantCollections(db);
  const result = await plans.updateOne(
    { _id: id, status: 'running' },
    { $set: { status, resultSummaryFa: resultSummaryFa.slice(0, 500), updatedAt: now } },
  );
  return result.modifiedCount === 1;
}
