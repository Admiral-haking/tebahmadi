import { normalizeIranianMobile } from './shipping-address';

/**
 * Guest checkout stores the same canonical phone format as authenticated
 * invoices. Full address validation remains the responsibility of the checkout
 * action; this helper only answers whether a guest phone can identify a user.
 */
export function normalizeGuestCheckoutPhone(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return normalizeIranianMobile(value);
}
