import { describe, expect, it } from 'vitest';
import { assistantMcpActionSchema, assistantOperationSchema } from './contracts';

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

  it('allows only the fixed MCP read, plan, and status actions', () => {
    expect(assistantMcpActionSchema.safeParse({ action: 'campaigns.list' }).success).toBe(true);
    expect(assistantMcpActionSchema.safeParse({ action: 'orders.search', query: 'INV-2026' }).success).toBe(true);
    expect(assistantMcpActionSchema.safeParse({ action: 'plans.status', planId: '4fc4bc2f-518e-4be8-8ed3-53f014cfcc98' }).success).toBe(true);
    expect(assistantMcpActionSchema.safeParse({ action: 'exec', command: 'rm -rf /' }).success).toBe(false);
  });
});
