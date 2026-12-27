import { createHash } from 'node:crypto';

export function shipmentSmsId(invoiceId: string, tracking: string) {
  return createHash('sha256').update(JSON.stringify([invoiceId, tracking])).digest('hex');
}
export function shipmentSmsFailure(error: unknown): 'failed' | 'unknown' {
  const message = error instanceof Error ? error.message : '';
  return /^(sms_not_configured|sms_template_not_configured|sms_mobile_invalid|sms_parameters_invalid|sms_provider_auth_failed|sms_provider_invalid_request|sms_provider_insufficient_credit|sms_provider_rate_limited)$/.test(message)
    ? 'failed' : 'unknown';
}
