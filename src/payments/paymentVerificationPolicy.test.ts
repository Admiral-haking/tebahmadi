import { describe, expect, it } from 'vitest';
import { getPaymentVerificationDecision } from './paymentVerificationPolicy';

describe('payment verification policy', () => {
  it('allows only the configured and permitted Zibal gateway', () => {
    expect(getPaymentVerificationDecision('zibal')).toEqual({ allowed: true });
    expect(getPaymentVerificationDecision('zarinpal')).toEqual({
      allowed: false,
      message: 'درگاه پرداخت در حال حاضر فعال نیست.',
    });
  });

  it('can verify a historical Zarinpal transaction without exposing it as a new option', () => {
    expect(getPaymentVerificationDecision('zarinpal', { allowLegacyZarinpal: true })).toEqual({
      allowed: true,
    });
  });

  it('rejects disabled gateways before verification can mutate an invoice', () => {
    expect(getPaymentVerificationDecision('torob')).toEqual({
      allowed: false,
      message: 'درگاه پرداخت در حال حاضر فعال نیست.',
    });
    expect(getPaymentVerificationDecision('digipay')).toEqual({
      allowed: false,
      message: 'درگاه پرداخت در حال حاضر فعال نیست.',
    });
    expect(getPaymentVerificationDecision('snapppay')).toEqual({
      allowed: false,
      message: 'درگاه پرداخت در حال حاضر فعال نیست.',
    });
    expect(getPaymentVerificationDecision('bajetpay')).toEqual({
      allowed: false,
      message: 'درگاه پرداخت در حال حاضر فعال نیست.',
    });
    expect(getPaymentVerificationDecision('azkivam')).toEqual({
      allowed: false,
      message: 'درگاه پرداخت در حال حاضر فعال نیست.',
    });
  });
});
