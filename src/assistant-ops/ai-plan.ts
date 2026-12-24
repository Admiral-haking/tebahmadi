import { z } from 'zod';
import { definition } from '@/campaigns/definition';
import { assistantOperationSchema, type AssistantOperation } from './contracts';
import { containsSensitiveStructuredData } from './security';

const envelope = z.strictObject({
  summaryFa: z.string().trim().min(4).max(500),
  warningsFa: z.array(z.string().trim().min(1).max(240)).max(12).default([]),
  data: z.unknown().optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
});

export type AssistantAiPlanKind = 'campaign' | 'product.create' | 'product.update';

export function normalizeAssistantAiPlan(
  kind: AssistantAiPlanKind,
  raw: unknown,
  options: {
    expected: number; productTypeId?: string; productId?: string;
    existingStatus?: 'draft' | 'active' | 'archived'; expectedUpdatedAt?: string;
  },
): { summaryFa: string; warningsFa: string[]; operation: AssistantOperation } {
  if (containsSensitiveStructuredData(raw)) throw new Error('sensitive_ai_output');
  const parsed = envelope.parse(typeof raw === 'string' ? JSON.parse(raw) : raw);
  if (kind === 'campaign') {
    if (!parsed.data) throw new Error('missing_campaign_data');
    const data = definition.parse(parsed.data);
    const operation = assistantOperationSchema.parse({ type: 'campaign.save', expected: options.expected, data });
    return { summaryFa: parsed.summaryFa, warningsFa: parsed.warningsFa, operation };
  }
  if (!options.productTypeId || !parsed.payload) throw new Error('missing_product_data');
  if (kind === 'product.update' && (!options.productId || !options.expectedUpdatedAt)) throw new Error('missing_product_snapshot');
  const payload = { ...parsed.payload, productTypeId: options.productTypeId,
    status: kind === 'product.create' ? 'draft' : options.existingStatus ?? 'draft' };
  const operation = kind === 'product.create'
    ? assistantOperationSchema.parse({ type: 'product.create', payload })
    : assistantOperationSchema.parse({ type: 'product.update', productId: options.productId,
        expectedUpdatedAt: options.expectedUpdatedAt, payload });
  return { summaryFa: parsed.summaryFa, warningsFa: parsed.warningsFa, operation };
}
