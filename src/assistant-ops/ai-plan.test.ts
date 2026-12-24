import { describe, expect, it } from 'vitest';
import { normalizeAssistantAiPlan } from './ai-plan';

describe('assistant AI plan normalization', () => {
  it('creates only a draft product plan with the selected type', () => {
    const result = normalizeAssistantAiPlan('product.create', {
      summaryFa: 'پیش‌نویس روغن آرگان', warningsFa: [],
      payload: { productTypeId: '000000000000000000000000', title: 'روغن آرگان', status: 'active' },
    }, { expected: 0, productTypeId: '0123456789abcdef01234567' });
    expect(result.operation).toEqual({ type: 'product.create', payload: {
      productTypeId: '0123456789abcdef01234567', title: 'روغن آرگان', status: 'draft',
    } });
  });

  it('rejects sensitive fields from generated content', () => {
    expect(() => normalizeAssistantAiPlan('product.create', {
      summaryFa: 'محصول نمونه', warningsFa: [],
      payload: { title: 'تماس با 09121234567', productTypeId: '0123456789abcdef01234567' },
    }, { expected: 0, productTypeId: '0123456789abcdef01234567' })).toThrow('sensitive_ai_output');
  });

  it('requires an exact product revision timestamp for an update plan', () => {
    const raw = { summaryFa: 'ویرایش مشخصات کالا', payload: { title: 'روغن تازه' } };
    expect(() => normalizeAssistantAiPlan('product.update', raw, {
      expected: 0, productTypeId: '0123456789abcdef01234567', productId: '1123456789abcdef01234567', existingStatus: 'draft',
    })).toThrow('missing_product_snapshot');
  });

  it('binds a product update plan to the revision that was read for AI context', () => {
    const expectedUpdatedAt = '2026-12-24T12:30:00.000Z';
    const result = normalizeAssistantAiPlan('product.update', {
      summaryFa: 'ویرایش مشخصات کالا', payload: { title: 'روغن تازه' },
    }, {
      expected: 0, productTypeId: '0123456789abcdef01234567', productId: '1123456789abcdef01234567',
      existingStatus: 'draft', expectedUpdatedAt,
    });
    expect(result.operation).toMatchObject({ type: 'product.update', expectedUpdatedAt });
  });
});
