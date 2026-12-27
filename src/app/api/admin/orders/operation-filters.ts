import { DateTime } from 'luxon';
import { gregorianToJalali, parseJalaliInput } from '@/lib/jalali';
import { tapinStalledQuery } from '@/services/tapin/stalled';
import { TAPIN_STATUS_LABELS } from '@/services/tapin/statuses';

import { operationFilters, type OperationFilter } from '@/orders/constants/operation-filters';
export { operationFilters, operationLabels, type OperationFilter } from '@/orders/constants/operation-filters';
export function operationFilter(value: string | null) {
  return operationFilters.includes(value as OperationFilter) ? value as OperationFilter : null;
}
export function operationQuery(value: OperationFilter): Record<string, unknown> {
  const noTracking = { $and: [
    { $or: [{ 'tapinShipment.barcode': { $in: [null, ''] } }] },
    { 'progress.packagedPostedTrackingNumber': { $in: [null, ''] } },
  ] };
  switch (value) {
    case 'unstarted': return { status: 'paid', 'progress.current': { $in: [null, ''] } };
    case 'packing': return { status: 'paid', 'progress.current': 'in-progress' };
    case 'awaiting-post': return { status: 'paid', 'progress.current': 'in-progress', 'fulfillment.packedAt': { $ne: null } };
    case 'tracking-missing': return { status: 'paid', 'progress.current': 'packaged-posted', ...noTracking };
    case 'tapin-error': return { 'tapinShipment.syncFailureCount': { $gt: 0 } };
    case 'tapin-unknown': return { 'tapinShipment.orderId': { $type: 'number' },
      'tapinShipment.status': { $nin: [...Object.keys(TAPIN_STATUS_LABELS).map(Number).filter(n=>n!==74)] } };
    case 'financial-mismatch': return { 'tapinShipment.sendPrice': { $type: 'number' },
      $expr: { $ne: [{ $round: [{ $divide: ['$tapinShipment.sendPrice', 10] }, 0] }, { $ifNull: ['$shippingTotal', 0] }] } };
    case 'stalled': return tapinStalledQuery();
    case 'status-mismatch': return { status: 'paid', $or: [
      { 'tapinShipment.status': { $in: [7, 17] }, 'progress.current': { $ne: 'order-finished' } },
      { 'tapinShipment.statusHistory.status': { $in: [7, 17] }, 'tapinShipment.status': { $in: [70, 71, 72] }, 'progress.current': { $ne: 'order-finished' } },
      { 'progress.current': 'packaged-posted', 'tapinShipment.status': { $in: [0, 1, 2, 70] }, ...noTracking },
    ] };
    case 'payment-error': return { $or: [
      { 'paymentMethodData.status': { $in: ['failed', 'rejected', 'expired', 'partial'] } },
      { 'paymentMethodData.review.state': 'open' },
    ] };
    case 'stock': return { telegramEvents: { $elemMatch: { kind: 'stock_issue' } } };
    case 'returns': return { telegramEvents: { $elemMatch: { kind: 'return_requested' } } };
  }
}

// Date-only Jalali input is interpreted in Tehran, including the entire end day.
export function tehranDateBoundary(input: string | null, end = false): Date | null {
  if (!input) return null;
  const parsed = parseJalaliInput(input);
  if (!parsed) return null;
  const [year, month, day] = parsed.split('-').map(Number);
  const [jy, jm, jd] = gregorianToJalali(year, month, day);
  const normalized = input.replace(/[۰-۹٠-٩]/g, c => String(c.charCodeAt(0) - (c >= '۰' ? 0x6f0 : 0x660))).replace(/[-.]/g, '/').split('/').map(Number);
  if (normalized.length !== 3 || jy !== normalized[0] || jm !== normalized[1] || jd !== normalized[2]) return null;
  const date = DateTime.fromObject({ year, month, day }, { zone: 'Asia/Tehran' });
  return date.isValid ? (end ? date.plus({ days: 1 }) : date).toJSDate() : null;
}

export function extraOrderFilter(params: URLSearchParams): Record<string, unknown> {
  const filters: Record<string, unknown>[] = [];
  const operation = operationFilter(params.get('operation'));
  if (operation) filters.push(operationQuery(operation));
  const payment = params.get('payment');
  if (payment && /^[a-z0-9_-]{1,32}$/.test(payment)) filters.push({ paymentMethod: payment });
  const shipping = params.get('shipping')?.trim().slice(0, 80);
  if (shipping) filters.push({ transportName: shipping });
  const start = tehranDateBoundary(params.get('from'));
  const end = tehranDateBoundary(params.get('to'), true);
  if (start || end) filters.push({ createdAt: { ...(start ? { $gte: start } : {}), ...(end ? { $lt: end } : {}) } });
  return filters.length ? { $and: filters } : {};
}
