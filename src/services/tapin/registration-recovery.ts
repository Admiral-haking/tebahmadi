import { normalizeIranMobile } from '@/utils/iran-mobile';

type Detail = Record<string, unknown>;
const text = (value: unknown) => String(value ?? '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim();

// Recipient details alone cannot distinguish two orders to the same person.
// When the provider omits manual_id, leave the attempt for manual review.
export function matchesTapinRegistration(detail: Detail, expected: {
  manualId: string; first_name: string; last_name: string; mobile: string;
  postal_code: string; address: string;
}) {
  if (text(detail.manual_id) !== expected.manualId) return false;
  const phone = normalizeIranMobile(text(detail.mobile));
  return Boolean(phone && phone === normalizeIranMobile(expected.mobile) &&
    text(detail.first_name) === text(expected.first_name) && text(detail.last_name) === text(expected.last_name) &&
    text(detail.postal_code).replace(/[۰-۹٠-٩]/g, c => String(c.charCodeAt(0) - (c >= '۰' ? 0x6f0 : 0x660))) === expected.postal_code &&
    text(detail.address) === text(expected.address));
}
