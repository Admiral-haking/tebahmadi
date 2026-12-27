// Stable across site, Telegram and provider operations for one invoice.
export function orderCorrelationId(invoiceId: unknown) {
  return 'order:' + String(invoiceId);
}
