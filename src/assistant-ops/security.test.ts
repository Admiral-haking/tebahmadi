import { describe, expect, it } from 'vitest';
import {
  assistantTokenDigest,
  canApproveAssistantPlan,
  hasAssistantScopes,
  isAssistantTokenActive,
  containsSensitivePromptData,
  containsSensitiveStructuredData,
  ASSISTANT_PLAN_TTL_MS,
} from './security';

describe('assistant security contracts', () => {
  it('stores a one-way digest instead of the bearer token', () => {
    const token = 'ta_test-token-value';
    const digest = assistantTokenDigest(token);

    expect(digest).not.toContain(token);
    expect(digest).toMatch(/^[a-f0-9]{64}$/);
    expect(digest).toBe(assistantTokenDigest(token));
  });

  it('accepts a token only while it is unrevoked and unexpired', () => {
    const now = new Date('2026-12-24T10:00:00Z');

    expect(isAssistantTokenActive({ expiresAt: new Date(now.getTime() + 1), revokedAt: null }, now)).toBe(true);
    expect(isAssistantTokenActive({ expiresAt: now, revokedAt: null }, now)).toBe(false);
    expect(isAssistantTokenActive({ expiresAt: new Date(now.getTime() + 1), revokedAt: now }, now)).toBe(false);
  });

  it('requires every requested scope and never grants a missing scope', () => {
    expect(hasAssistantScopes(['products:read', 'products:write'], ['products:read'])).toBe(true);
    expect(hasAssistantScopes(['products:read'], ['products:read', 'products:write'])).toBe(false);
  });

  it('allows only the pending, unexpired plan owner to approve', () => {
    const now = new Date('2026-12-24T10:00:00Z');
    const plan = {
      ownerId: 'admin-a',
      status: 'pending',
      expiresAt: new Date(now.getTime() + 1),
    };

    expect(canApproveAssistantPlan(plan, 'admin-a', now)).toBe(true);
    expect(canApproveAssistantPlan(plan, 'admin-b', now)).toBe(false);
    expect(canApproveAssistantPlan({ ...plan, status: 'approved' }, 'admin-a', now)).toBe(false);
    expect(canApproveAssistantPlan({ ...plan, expiresAt: now }, 'admin-a', now)).toBe(false);
    expect(ASSISTANT_PLAN_TTL_MS).toBe(10 * 60 * 1000);
  });

  it('rejects prompts that contain phone, email, or national-code shaped data', () => {
    expect(containsSensitivePromptData('برای شماره 09121234567 سفارش را پیدا کن')).toBe(true);
    expect(containsSensitivePromptData('ایمیل ali@example.com')).toBe(true);
    expect(containsSensitivePromptData('کد ملی ۱۲۳۴۵۶۷۸۹۰')).toBe(true);
    expect(containsSensitivePromptData('جشنواره یلدا با خرید بالای ۲۵۰۰۰۰۰ تومان')).toBe(false);
  });

  it('checks free text while allowing numeric operational identifiers', () => {
    expect(containsSensitiveStructuredData({ barcode: '09121234567890', invoiceId: '012345678901234567890123' })).toBe(false);
    expect(containsSensitiveStructuredData({ title: 'روغن با شماره تماس 09121234567' })).toBe(true);
    expect(containsSensitiveStructuredData({ action: 'orders.search', query: '09121234567' })).toBe(true);
    expect(containsSensitiveStructuredData({ action: 'orders.search', query: '045150525201932610006147' })).toBe(false);
  });
});
