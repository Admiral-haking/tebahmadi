import { describe, expect, it } from 'vitest';
import {
  createPendingAssistantPlanRecord,
  publicAssistantPlanStatus,
  publicAssistantToken,
  assistantPlanClaimFilter,
  validateAssistantTokenIssue,
} from './store-core';

describe('assistant storage record boundaries', () => {
  const operation = { type: 'order.progress', invoiceId: '0123456789abcdef01234567', progress: 'in-progress' } as const;

  it('creates a short lived pending plan and binds a Codex plan to a token', () => {
    const now = new Date('2026-12-24T10:00:00Z');
    const plan = createPendingAssistantPlanRecord({
      ownerId: 'admin-a', source: 'codex', tokenId: 'token-id', summaryFa: 'تغییر مرحلهٔ سفارش', operation,
    }, now, 'fixed-plan-id');

    expect(plan).toMatchObject({
      _id: 'fixed-plan-id', ownerId: 'admin-a', source: 'codex', tokenId: 'token-id',
      status: 'pending', createdAt: now,
      expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
    });
    expect(() => createPendingAssistantPlanRecord({
      ownerId: 'admin-a', source: 'codex', summaryFa: 'تغییر مرحلهٔ سفارش', operation,
    }, now, 'fixed-plan-id')).toThrow('missing_plan_token');
  });

  it('does not expose operation payloads or token digests in public views', () => {
    const now = new Date('2026-12-24T10:00:00Z');
    const plan = createPendingAssistantPlanRecord({
      ownerId: 'admin-a', source: 'codex', tokenId: 'token-id', summaryFa: 'تغییر مرحلهٔ سفارش', operation,
    }, now, 'fixed-plan-id');
    const status = publicAssistantPlanStatus(plan);
    const token = publicAssistantToken({
      _id: 'token-id', digest: 'secret-digest', ownerId: 'admin-a', name: 'Codex',
      scopes: ['orders:read'], createdAt: now, expiresAt: plan.expiresAt, revokedAt: null,
    });

    expect(status).not.toHaveProperty('operation');
    expect(JSON.stringify(status)).not.toContain('0123456789abcdef01234567');
    expect(token).not.toHaveProperty('digest');
  });

  it('restricts token labels, scopes, and lifetime before persistence', () => {
    expect(validateAssistantTokenIssue({ name: 'Codex локально', scopes: ['orders:read'], expiresInDays: 30 })).toBe(true);
    expect(validateAssistantTokenIssue({ name: 'x', scopes: ['orders:read'], expiresInDays: 30 })).toBe(false);
    expect(validateAssistantTokenIssue({ name: 'Codex', scopes: [], expiresInDays: 30 })).toBe(false);
    expect(validateAssistantTokenIssue({ name: 'Codex', scopes: ['orders:read'], expiresInDays: 100 })).toBe(false);
  });

  it('claims only a pending, unexpired plan owned by the approving admin', () => {
    expect(assistantPlanClaimFilter('plan-id', 'admin-a', new Date('2026-12-24T10:00:00Z'))).toEqual({
      _id: 'plan-id', ownerId: 'admin-a', status: 'pending', expiresAt: { $gt: new Date('2026-12-24T10:00:00Z') },
    });
  });

  it('reports an expired pending plan as expired without retaining operation details in status', () => {
    const now = new Date('2026-12-24T10:00:00Z');
    const plan = createPendingAssistantPlanRecord({ ownerId: 'admin-a', source: 'panel',
      summaryFa: 'مرحله سفارش', operation }, new Date(now.getTime() - 11 * 60 * 1000), 'fixed-plan-id');
    expect(publicAssistantPlanStatus(plan, now).status).toBe('expired');
  });
});
