export const operationFilters = ['unstarted', 'packing', 'awaiting-post', 'tracking-missing', 'tapin-error', 'tapin-unknown', 'status-mismatch', 'financial-mismatch', 'stalled', 'payment-error', 'stock', 'returns'] as const;
export type OperationFilter = typeof operationFilters[number];
export const operationLabels: Record<OperationFilter, string> = {
  unstarted: 'پرداخت‌شده بدون آماده‌سازی', packing: 'در حال آماده‌سازی',
  'awaiting-post': 'منتظر تحویل به پست', 'tracking-missing': 'ارسال بدون رهگیری',
  'tapin-error': 'خطای تاپین', 'status-mismatch': 'مغایرت وضعیت پستی',
  'tapin-unknown': 'وضعیت ناشناخته تاپین',
  'financial-mismatch': 'مغایرت هزینه ارسال', stalled: 'مرسوله معطل',
  'payment-error': 'خطای پرداخت', stock: 'مشکل موجودی', returns: 'درخواست مرجوعی',
};
