import { isPaymentGatewayAllowed } from './paymentGatewayControls';
import type { PaymentGateway } from './paymentTypes';

const DISABLED_GATEWAY_MESSAGE = 'درگاه پرداخت در حال حاضر فعال نیست.';

export type PaymentVerificationDecision =
  | { allowed: true }
  | { allowed: false; message: string };

export function getPaymentVerificationDecision(
  gateway: PaymentGateway,
  options?: { allowLegacyZarinpal?: boolean },
): PaymentVerificationDecision {
  if (gateway === 'zarinpal' && options?.allowLegacyZarinpal) {
    return { allowed: true };
  }

  if (!isPaymentGatewayAllowed(gateway)) {
    return { allowed: false, message: DISABLED_GATEWAY_MESSAGE };
  }

  return { allowed: true };
}
