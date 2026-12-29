import { describe, expect, it } from 'vitest';
import { assistantMcpActionSchema, assistantOperationSchema } from './contracts';

const advancedCampaign = {
  schema: 1,
  slug: 'winter-campaign',
  title: 'جشنواره زمستانی',
  headline: 'هدیه برای خرید شما',
  start: null,
  end: null,
  freight: null,
  prices: [],
  groups: [{
    id: 'g1', title: 'جایزه‌ها', policy: 'cumulative', limit: 1, lock: false,
    rules: [{
      id: 'r1', title: 'هدیهٔ دستی', description: '', tier: 0, priority: 0, weight: 1,
      join: 'all', branches: [{ id: 'b1', title: 'خرید', join: 'all', count: 0 }], count: 0,
      conditions: [{ parent: 'b1', field: 'subtotal', math: 'identity', operand: 0, op: 'gte', value: 2500000 }],
      requires: [], excludes: [], replaces: [], action: 'gift', amount: 0, cap: 0, cost: 10000,
      giftSource: 'custom', giftQuantity: 1, giftStock: 4, giftWeightGrams: 20,
      base: 'subtotal', sku: 'MANUAL-GIFT-winter',
    }],
  }],
  scenarios: [],
};

const advancedScenario = {
  values: { subtotal: 3000000, eligible: 3000000, quantity: 1, shipping: 179000,
    spent: 0, budget: 1000000, orders: 0, weight: 200, participations: 0 },
  quantities: {}, selected: [], confirmed: [], stock: { r1: 4 }, draw: 0,
  at: '2026-12-29T08:30:00.000Z', target: { guest: true, lines: [] },
};

describe('assistant operation contracts', () => {
  it('accepts named, allow-listed draft operations only', () => {
    expect(assistantOperationSchema.safeParse({
      type: 'product.create',
      payload: { title: 'روغن نمونه', status: 'active' },
    }).success).toBe(false);

    expect(assistantOperationSchema.safeParse({
      type: 'invoice.status',
      invoiceId: '0123456789abcdef01234567',
      status: 'paid',
    }).success).toBe(false);
    expect(assistantOperationSchema.safeParse({
      type: 'http.request',
      url: 'https://example.com',
    }).success).toBe(false);
  });

  it('rejects recipient PII and unknown fields from stored Tapin registration plans', () => {
    expect(assistantOperationSchema.safeParse({
      type: 'tapin.register',
      invoiceId: '0123456789abcdef01234567',
      input: {
        provinceCode: 1,
        cityCode: 1,
        boxId: 1,
        packageWeight: 100,
        orderType: 0,
        registerType: 1,
        contentType: 1,
        hasInsurance: false,
        recipient: {
          fname: 'علی', lname: 'خیری', phone: '09121234567', state: 'تهران', city: 'تهران',
          address: 'نشانی مشتری', postalCode: '1234567890',
        },
      },
    }).success).toBe(false);

    expect(assistantOperationSchema.safeParse({
      type: 'tapin.edit',
      invoiceId: '0123456789abcdef01234567',
      input: {
        provinceCode: 1, cityCode: 1, boxId: 1, packageWeight: 100,
        orderType: 0, registerType: 0, contentType: 1, hasInsurance: false,
        reason: 'اصلاح وزن بسته',
        expectedQuote: { sendPrice: 1000, totalPrice: 2000 },
      },
    }).success).toBe(true);
    expect(assistantOperationSchema.safeParse({
      type: 'tapin.edit',
      invoiceId: '0123456789abcdef01234567',
      input: {
        provinceCode: 1, cityCode: 1, boxId: 1, packageWeight: 100,
        orderType: 0, registerType: 0, contentType: 1, hasInsurance: false,
        expectedQuote: { sendPrice: 1000, totalPrice: 2000 },
        recipient: { fname: 'علی', lname: 'خیری', phone: '09121234567', state: 'تهران', city: 'تهران', address: 'نشانی', postalCode: '1234567890' },
      },
    }).success).toBe(false);
  });

  it('forces AI-created products to remain drafts and blocks unrelated import side effects', () => {
    expect(assistantOperationSchema.safeParse({ type: 'product.create', payload: {
      productTypeId: '0123456789abcdef01234567', title: 'روغن گیاهی', status: 'active',
    } }).success).toBe(false);
    expect(assistantOperationSchema.safeParse({ type: 'product.create', payload: {
      productTypeId: '0123456789abcdef01234567', title: 'روغن گیاهی', status: 'draft', dgkImport: { vendorId: 'x' },
    } }).success).toBe(false);
  });

  it('accepts a complete campaign brief for a reviewed Codex plan', () => {
    const brief = {
      schema: 1, slug: 'winter-campaign', title: 'جشنواره زمستانی', headline: 'هدیه برای خرید شما',
      start: null, end: null, freight: null, prices: [], groups: [],
    };
    expect(assistantOperationSchema.safeParse({ type: 'campaign.saveBrief', expected: 0, brief }).success).toBe(true);
    expect(assistantOperationSchema.safeParse({ type: 'campaign.saveBrief', expected: 0, brief: { ...brief, unexpected: true } }).success).toBe(false);
  });

  it('accepts a read-only campaign preview action with a full synthetic basket', () => {
    const brief = {
      schema: 1, slug: 'winter-campaign', title: 'جشنواره زمستانی', headline: 'هدیه برای خرید شما',
      start: null, end: null, freight: null, prices: [], groups: [],
    };
    expect(assistantMcpActionSchema.safeParse({
      action: 'campaigns.preview', brief, version: 0, amount: 2500000, quantity: 2,
      budget: 1000000, shipping: 179000, at: '2026-12-29T08:30:00.000Z',
    }).success).toBe(true);
    expect(assistantMcpActionSchema.safeParse({
      action: 'campaigns.preview', brief, version: 0, amount: -1, quantity: 2,
      budget: 1000000, shipping: 179000, at: '2026-12-29T08:30:00.000Z',
    }).success).toBe(false);
  });

  it('lets Codex read a saved campaign definition without reducing it to a summary', () => {
    expect(assistantMcpActionSchema.safeParse({
      action: 'campaigns.get', slug: 'winter-campaign', version: 3,
    }).success).toBe(true);
    expect(assistantMcpActionSchema.safeParse({
      action: 'campaigns.get', slug: 'Winter Campaign', version: 0,
    }).success).toBe(false);
  });

  it('accepts full definitions and engine scenarios for advanced Codex simulation', () => {
    expect(assistantOperationSchema.safeParse({
      type: 'campaign.save', expected: 3, data: advancedCampaign,
    }).success).toBe(true);
    expect(assistantMcpActionSchema.safeParse({
      action: 'campaigns.simulate', definition: advancedCampaign, input: advancedScenario,
    }).success).toBe(true);
  });

  it('allows only the fixed MCP read, plan, and status actions', () => {
    expect(assistantMcpActionSchema.safeParse({ action: 'campaigns.list' }).success).toBe(true);
    expect(assistantMcpActionSchema.safeParse({ action: 'orders.search', query: 'INV-2026' }).success).toBe(true);
    expect(assistantMcpActionSchema.safeParse({ action: 'plans.status', planId: '4fc4bc2f-518e-4be8-8ed3-53f014cfcc98' }).success).toBe(true);
    expect(assistantMcpActionSchema.safeParse({ action: 'exec', command: 'rm -rf /' }).success).toBe(false);
  });
});
