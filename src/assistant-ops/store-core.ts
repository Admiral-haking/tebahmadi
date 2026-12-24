import { randomUUID } from 'node:crypto';
import type { AssistantOperation } from './contracts';
import { ASSISTANT_PLAN_TTL_MS, type AssistantScope } from './security';

export const ASSISTANT_TOKEN_SCOPES: readonly AssistantScope[] = [
  'campaigns:read',
  'campaigns:write',
  'products:read',
  'products:write',
  'orders:read',
  'orders:write',
];

export interface AssistantPlanRecord {
  _id: string;
  ownerId: string;
  source: 'panel' | 'codex';
  tokenId?: string;
  operation: AssistantOperation;
  summaryFa: string;
  warningsFa: string[];
  status: 'pending' | 'running' | 'approved' | 'rejected' | 'failed';
  createdAt: Date;
  expiresAt: Date;
  purgeAt: Date;
  updatedAt: Date;
  resultSummaryFa?: string;
}

export interface AssistantTokenRecord {
  _id: string;
  digest: string;
  ownerId: string;
  name: string;
  scopes: AssistantScope[];
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  lastUsedAt?: Date;
}

export function createPendingAssistantPlanRecord(
  input: {
    ownerId: string;
    source: 'panel' | 'codex';
    tokenId?: string;
    operation: AssistantOperation;
    summaryFa: string;
    warningsFa?: string[];
  },
  now = new Date(),
  id: string = randomUUID(),
): AssistantPlanRecord {
  if (!input.ownerId.trim()) throw new Error('missing_plan_owner');
  if (input.source === 'codex' && !input.tokenId) throw new Error('missing_plan_token');
  if (input.source === 'panel' && input.tokenId) throw new Error('unexpected_plan_token');
  return {
    _id: id,
    ownerId: input.ownerId,
    source: input.source,
    ...(input.tokenId ? { tokenId: input.tokenId } : {}),
    operation: input.operation,
    summaryFa: input.summaryFa,
    warningsFa: input.warningsFa ?? [],
    status: 'pending',
    createdAt: now,
    expiresAt: new Date(now.getTime() + ASSISTANT_PLAN_TTL_MS),
    purgeAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
    updatedAt: now,
  };
}

export function publicAssistantPlanStatus(plan: AssistantPlanRecord, now = new Date()) {
  return {
    id: plan._id,
    summaryFa: plan.summaryFa,
    warningsFa: plan.warningsFa,
    status: plan.status === 'pending' && plan.expiresAt.getTime() <= now.getTime() ? 'expired' : plan.status,
    createdAt: plan.createdAt,
    expiresAt: plan.expiresAt,
    updatedAt: plan.updatedAt,
    ...(plan.resultSummaryFa ? { resultSummaryFa: plan.resultSummaryFa } : {}),
  };
}

export function publicAssistantToken(token: AssistantTokenRecord) {
  return {
    id: token._id,
    ownerId: token.ownerId,
    name: token.name,
    scopes: token.scopes,
    createdAt: token.createdAt,
    expiresAt: token.expiresAt,
    revokedAt: token.revokedAt,
    lastUsedAt: token.lastUsedAt,
  };
}

export function validateAssistantTokenIssue(input: {
  name: string;
  scopes: readonly string[];
  expiresInDays: number;
}): boolean {
  const name = input.name.trim();
  return name.length >= 2 && name.length <= 48 &&
    /^[\p{L}\p{N} _.-]+$/u.test(name) &&
    input.scopes.length > 0 &&
    input.scopes.every((scope) => ASSISTANT_TOKEN_SCOPES.includes(scope as AssistantScope)) &&
    new Set(input.scopes).size === input.scopes.length &&
    Number.isInteger(input.expiresInDays) && input.expiresInDays >= 1 && input.expiresInDays <= 90;
}

export function assistantPlanClaimFilter(id: string, ownerId: string, now: Date) {
  return { _id: id, ownerId, status: 'pending', expiresAt: { $gt: now } } as const;
}
