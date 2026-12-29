import { describe, expect, it } from 'vitest';
import { assistantActionScopes, assistantActionPermissions, publicCampaignSummary, publicOrderSummary,
  tapinRecipientFromAddressSnapshot, tapinRecipientSnapshotFingerprint } from './operations-core';
import { assistantMcpActionSchema } from './contracts';
import { emptyScenario } from '@/campaigns/templates';
import { yalda } from '@/campaigns/__fixtures__/yalda';

describe('assistant operation boundaries', () => {
  it('requires both the scoped Codex capability and the current site permission', () => {
    expect(assistantActionScopes({ action: 'plans.create', summaryFa: 'مرحله سفارش', operation: {
      type: 'order.progress', invoiceId: '0123456789abcdef01234567', progress: 'in-progress',
    } })).toEqual(['orders:write']);
    expect(assistantActionPermissions({ action: 'plans.create', summaryFa: 'مرحله سفارش', operation: {
      type: 'order.progress', invoiceId: '0123456789abcdef01234567', progress: 'in-progress',
    } })).toEqual(['orders:write']);
  });

  it('keeps campaign previews in the read scope and campaign permission', () => {
    expect(assistantActionScopes({ action: 'campaigns.preview', brief: {
      schema: 1, slug: 'winter-campaign', title: 'جشنواره زمستانی', headline: 'هدیه برای خرید شما',
      start: null, end: null, freight: null, prices: [], groups: [],
    }, version: 0, amount: 0, quantity: 0, budget: 0, shipping: 0, at: '2026-12-29T08:30:00.000Z' }))
      .toEqual(['campaigns:read']);
    expect(assistantActionPermissions({ action: 'campaigns.preview', brief: {
      schema: 1, slug: 'winter-campaign', title: 'جشنواره زمستانی', headline: 'هدیه برای خرید شما',
      start: null, end: null, freight: null, prices: [], groups: [],
    }, version: 0, amount: 0, quantity: 0, budget: 0, shipping: 0, at: '2026-12-29T08:30:00.000Z' }))
      .toEqual(['promotions:write']);
  });

  it('keeps full-definition reads and simulations limited to campaign read scope', () => {
    const read = assistantMcpActionSchema.parse({ action: 'campaigns.get', slug: 'winter-campaign' });
    const simulate = assistantMcpActionSchema.parse({ action: 'campaigns.simulate', definition: yalda, input: emptyScenario() });
    expect(assistantActionScopes(read)).toEqual(['campaigns:read']);
    expect(assistantActionPermissions(read)).toEqual(['promotions:write']);
    expect(assistantActionScopes(simulate)).toEqual(['campaigns:read']);
    expect(assistantActionPermissions(simulate)).toEqual(['promotions:write']);
  });

  it('does not expose customer contact or address fields in an order summary', () => {
    const summary = publicOrderSummary({
      _id: '0123456789abcdef01234567', number: 'INV-20261224-0001', status: 'paid', grandTotal: 2600000,
      lines: [{ title: 'روغن گیاهی', variantSummary: '۶۰ میل', qty: 1, lineTotal: 2600000 }],
      addressSnapshot: { phone: '09123456789', address: 'نشانی محرمانه', fname: 'علی' },
    });
    expect(summary).toMatchObject({ number: 'INV-20261224-0001', status: 'paid', total: 2600000 });
    expect(JSON.stringify(summary)).not.toMatch(/09123456789|نشانی محرمانه|علی/);
  });

  it('keeps the invoice id available for the admin order route', () => {
    expect(publicOrderSummary({ _id: { toHexString: () => '0123456789abcdef01234567' }, number: 'INV-20261224-0001' }).id)
      .toBe('0123456789abcdef01234567');
  });

  it('projects campaign revisions to an allowlist and omits the admin actor id', () => {
    const summary = publicCampaignSummary({
      _id: 'yalda:4', slug: 'yalda', version: 4, title: 'جشنواره یلدا',
      operation: 'save', live: 3, actor: 'admin-secret-id', created: new Date('2026-12-20T12:00:00Z'),
      extra: { phone: '09123456789' },
    });
    expect(summary).toEqual({
      slug: 'yalda', version: 4, title: 'جشنواره یلدا', operation: 'save',
      live: 3, createdAt: '2026-12-20T12:00:00.000Z',
    });
    expect(JSON.stringify(summary)).not.toMatch(/admin-secret-id|09123456789|extra/);
  });

  it('uses the current invoice recipient only after validating required shipping fields', () => {
    expect(tapinRecipientFromAddressSnapshot({
      fname: 'علی', lname: 'خیری', phone: '۰۹۱۲۱۲۳۴۵۶۷', state: 'تهران', city: 'تهران',
      address: 'خیابان نمونه', postalCode: '۱۲۳۴۵۶۷۸۹۰',
    })).toEqual({ fname: 'علی', lname: 'خیری', phone: '09121234567', state: 'تهران', city: 'تهران',
      address: 'خیابان نمونه', postalCode: '1234567890' });
    expect(tapinRecipientFromAddressSnapshot({ fname: 'علی', phone: '09121234567' })).toBeNull();
  });

  it('creates a keyed recipient snapshot fingerprint without returning address details', () => {
    const previous = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-secret-for-recipient-snapshot';
    try {
      const address = { fname: 'علی', lname: 'خیری', phone: '۰۹۱۲۱۲۳۴۵۶۷', state: 'تهران', city: 'تهران',
        address: 'خیابان نمونه', postalCode: '۱۲۳۴۵۶۷۸۹۰' };
      const first = tapinRecipientSnapshotFingerprint(address);
      expect(first).toMatch(/^[a-f0-9]{64}$/);
      expect(first).toBe(tapinRecipientSnapshotFingerprint(address));
      expect(first).not.toContain('09121234567');
      expect(first).not.toBe(tapinRecipientSnapshotFingerprint({ ...address, postalCode: '۱۲۳۴۵۶۷۸۹۱' }));
    } finally {
      if (previous === undefined) Reflect.deleteProperty(process.env, 'JWT_SECRET');
      else process.env.JWT_SECRET = previous;
    }
  });
});
