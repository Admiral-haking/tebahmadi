import { createHash } from 'node:crypto';

export const ASSISTANT_PLAN_TTL_MS = 10 * 60 * 1000;

export type AssistantScope =
  | 'campaigns:read'
  | 'campaigns:write'
  | 'products:read'
  | 'products:write'
  | 'orders:read'
  | 'orders:write';

export interface AssistantTokenActivity {
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface AssistantPlanApprovalState {
  ownerId: string;
  status: string;
  expiresAt: Date;
}

export function assistantTokenDigest(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function isAssistantTokenActive(
  token: AssistantTokenActivity,
  now = new Date(),
): boolean {
  return token.revokedAt === null && token.expiresAt.getTime() > now.getTime();
}

export function hasAssistantScopes(
  granted: readonly AssistantScope[],
  required: readonly AssistantScope[],
): boolean {
  const set = new Set(granted);
  return required.every((scope) => set.has(scope));
}

export function canApproveAssistantPlan(
  plan: AssistantPlanApprovalState,
  actorId: string,
  now = new Date(),
): boolean {
  return plan.ownerId === actorId && plan.status === 'pending' && plan.expiresAt.getTime() > now.getTime();
}

function normalizeDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));
}

export function containsSensitivePromptData(value: string): boolean {
  if (/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/iu.test(value)) return true;

  const normalized = normalizeDigits(value);
  const compact = normalized.replace(/[\s().-]/g, '');
  const iranianMobile = /(?:\+?98|0098)?9\d{9}/;
  const nationalCode = /(?:^|\D)\d{10}(?:\D|$)/;
  return iranianMobile.test(compact) || nationalCode.test(normalized);
}

const operationalIdentifierKeys = new Set([
  'id', 'invoiceId', 'productId', 'productTypeId', 'variantId', 'shopId', 'trackingCode', 'barcode', 'sku',
  'siteTrackingCode', 'tapinOrderId', 'provinceCode', 'cityCode', 'planId', 'tokenId', 'ownerId',
  'categoryIds', 'categories', 'mediaIds', 'expectedAddressHash',
]);

function containsSensitiveIdentifier(value: string): boolean {
  if (/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/iu.test(value)) return true;
  const digits = normalizeDigits(value).replace(/\D/g, '');
  return /^(?:09\d{9}|989\d{9}|00989\d{9}|\d{10})$/.test(digits);
}

/**
 * Check text in structured assistant data without treating every numeric identifier,
 * barcode, or SKU as a customer's phone number. Order lookup accepts only exact
 * contact-number shapes in its query; longer barcodes stay valid identifiers.
 */
export function containsSensitiveStructuredData(value: unknown): boolean {
  const scan = (current: unknown, key?: string, action?: string): boolean => {
    if (typeof current === 'string') {
      if (operationalIdentifierKeys.has(key ?? '')) return containsSensitiveIdentifier(current);
      if (key === 'query' && action === 'orders.search') return containsSensitiveIdentifier(current);
      return containsSensitivePromptData(current);
    }
    if (Array.isArray(current)) return current.some((item) => scan(item, key, action));
    if (!current || typeof current !== 'object') return false;

    const record = current as Record<string, unknown>;
    const currentAction = typeof record.action === 'string' ? record.action : action;
    return Object.entries(record).some(([childKey, childValue]) =>
      scan(childValue, childKey, currentAction));
  };

  return scan(value);
}
