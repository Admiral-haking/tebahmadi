import { ensureAppBaseUrl } from '@/payments/paymentCalc';

export function buildZibalVerifyUrl(input: {
  invoiceId: string;
  transactionId: string;
  trackId: string;
  success?: string;
  status?: string;
}): URL {
  const base = ensureAppBaseUrl(process.env.APP_BASE_URL);
  const url = new URL('/payments/verify', base);
  url.searchParams.set('gateway', 'zibal');
  url.searchParams.set('invoiceId', input.invoiceId);
  url.searchParams.set('tx', input.transactionId);
  url.searchParams.set('trackId', input.trackId);
  if (input.success) url.searchParams.set('success', input.success);
  if (input.status) url.searchParams.set('status', input.status);
  return url;
}
