import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { InvoiceModel } from '@/orders/models/Invoice';
import { normalizeDigits } from '@/lib/format';
import { normalizeIranMobile } from '@/utils/iran-mobile';
import { isCityInProvince, PROVINCE_NAMES } from '@/utils/location';

const text = z.string().trim().min(1).max(500);
export const recipientUpdateSchema = z.object({
  fname: text, lname: text,
  phone: z.string().transform(value => normalizeIranMobile(value)).refine(value => value !== null, 'شماره همراه معتبر نیست'),
  state: text, city: text, address: text,
  postalCode: z.string().transform(value => normalizeDigits(value).replace(/\s/g, '')).refine(value => /^\d{10}$/.test(value), 'کدپستی باید ۱۰ رقم باشد'),
}).refine(value => PROVINCE_NAMES.includes(value.state) && isCityInProvince(value.city, value.state), {
  path: ['city'], message: 'شهر با استان انتخاب‌شده مطابقت ندارد',
});

export async function updateOrderRecipient(id: string, value: unknown, actor: string, version?: string) {
  if (!/^[a-f0-9]{24}$/i.test(id)) return { ok: false as const, reason: 'invalid_id' };
  const parsed = recipientUpdateSchema.safeParse(value);
  if (!parsed.success) return { ok: false as const, reason: 'invalid_recipient' };
  const order = await InvoiceModel.findById(id).lean();
  if (!order) return { ok: false as const, reason: 'not_found' };
  if (order.statusTransitionLock) return { ok: false as const, reason: 'conflict' };
  if (order.tapinShipment?.orderId || order.tapinRegistrationLock?.token || order.tapinRegistrationAttempt?.manualId)
    return { ok: false as const, reason: 'edit_via_tapin' };
  if (['canceled', 'refunded'].includes(order.status) || ['packaged-posted', 'order-finished'].includes(order.progress?.current ?? ''))
    return { ok: false as const, reason: 'order_closed' };
  if (version && new Date(order.updatedAt).toISOString() !== version)
    return { ok: false as const, reason: 'conflict' };
  const at = new Date();
  const result = await InvoiceModel.updateOne({
    _id: order._id, updatedAt: order.updatedAt, statusTransitionLock: { $exists: false },
    'tapinShipment.orderId': { $exists: false }, 'tapinRegistrationLock.token': { $exists: false },
    'tapinRegistrationAttempt.manualId': { $exists: false },
  }, {
    $set: { addressSnapshot: parsed.data },
    $push: {
      recipientHistory: { id: randomUUID(), at, actor, before: order.addressSnapshot, after: parsed.data },
      telegramEvents: { id: 'recipient:' + randomUUID(), kind: 'edited', at },
    },
  });
  return result.matchedCount ? { ok: true as const } : { ok: false as const, reason: 'conflict' };
}
