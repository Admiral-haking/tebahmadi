import { z } from 'zod';
import { normalizeIranMobile } from '@/utils/iran-mobile';

const numericCode = z.coerce.number().int().nonnegative();
const requiredText = (max: number) => z.string().trim().min(1).max(max);
const tapinMobile = z.preprocess(
  (value) => (typeof value === 'string' ? (normalizeIranMobile(value) ?? value) : value),
  z
    .string()
    .trim()
    .regex(/^09\d{9}$/, 'شماره موبایل معتبر نیست.'),
);
const tapinVariantId = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, 'شناسه واریانت معتبر نیست.');

const normalizeDigits = (value: unknown) =>
  String(value ?? '')
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));

export const tapinRecipientSchema = z.object({
  fname: requiredText(30),
  lname: requiredText(40),
  phone: tapinMobile,
  state: requiredText(100),
  city: requiredText(100),
  address: requiredText(300),
  postalCode: z.preprocess(
    (value) => normalizeDigits(value).replace(/\D/g, ''),
    z.string().regex(/^\d{10}$/, 'کد پستی باید ۱۰ رقم باشد.'),
  ),
});

export const tapinProductSchema = z.object({
  count: z.coerce.number().int().positive(),
  discount: z.coerce.number().int().nonnegative().default(0),
  price: z.coerce.number().int().nonnegative(),
  title: requiredText(100),
  weight: z.coerce.number().int().nonnegative(),
  product_id: z.coerce.number().int().positive().nullish(),
});

export const tapinShipmentSchema = z.object({
  shop_id: z.string().uuid().optional(),
  address: requiredText(300),
  city_code: numericCode,
  province_code: numericCode,
  description: z.string().trim().max(250).nullish(),
  email: z.string().email().nullish().or(z.literal('')),
  employee_code: z.coerce.number().int().default(-1),
  first_name: requiredText(30),
  last_name: requiredText(40),
  mobile: tapinMobile,
  phone: z.string().trim().max(20).nullish(),
  postal_code: z
    .string()
    .trim()
    .regex(/^\d{10}$/, 'کد پستی باید ۱۰ رقم باشد.'),
  pay_type: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  order_type: z.union([z.literal(0), z.literal(1), z.literal(3)]),
  box_id: z.coerce.number().int().positive(),
  package_weight: z.coerce.number().int().nonnegative(),
  kiosk_id: z.coerce.number().int().positive().optional(),
  products: z.array(tapinProductSchema).min(1),
});

export const tapinRegisterSchema = tapinShipmentSchema.extend({
  register_type: z.union([z.literal(0), z.literal(1), z.literal(2)]).default(0),
  manual_id: z.string().trim().min(1).max(128),
  pre_paid_price: z.coerce.number().int().nonnegative().optional(),
  has_insurance: z.boolean().optional(),
  content_type: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
  presenter_code: z.coerce.number().int().positive().optional(),
});

/**
 * Request contract used by the admin's explicit quote/register form.
 * Fields here match the documented Tapin v2 contract; package type and
 * packaging cost are not Tapin v2 fields and must not be sent.
 */
export const tapinManualInvoiceRequestSchema = z
  .object({
    invoiceId: z.string().trim().min(1),
    shopId: z.string().uuid().optional(),
    provinceCode: z.coerce.number().int().positive(),
    cityCode: z.coerce.number().int().positive(),
    boxId: z.coerce.number().int().positive(),
    packageWeight: z.coerce.number().int().nonnegative(),
    orderType: z.union([z.literal(0), z.literal(1), z.literal(3)]),
    registerType: z.union([z.literal(0), z.literal(1), z.literal(2)]),
    contentType: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    hasInsurance: z.boolean(),
    payType: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).optional(),
    employeeCode: z.coerce.number().int().optional(),
    prePaidPrice: z.coerce.number().int().nonnegative().optional(),
    presenterCode: z.coerce.number().int().positive().optional(),
    kioskId: z.coerce.number().int().positive().optional(),
    assistantExpectedAddressHash: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
    itemWeights: z
      .array(
        z.object({
          variantId: tapinVariantId,
          weightGrams: z.coerce.number().int().nonnegative(),
        }),
      )
      .optional(),
  });

/** Quote requests may override the order's recipient snapshot for Tapin. */
export const tapinShipmentQuoteRequestSchema = tapinManualInvoiceRequestSchema.extend({
  recipient: tapinRecipientSchema.optional(),
});

/** Editing an existing Tapin shipment requires a fresh, reviewed quote. */
export const tapinShipmentEditRequestSchema = tapinShipmentQuoteRequestSchema.extend({
  recipient: tapinRecipientSchema,
  description: z.string().trim().max(250).optional(),
  reason: z.string().trim().min(5).max(250),
  expectedQuote: z.object({
    sendPrice: z.coerce.number().int().nonnegative(),
    totalPrice: z.coerce.number().int().nonnegative(),
  }),
  presenterCode: z.coerce.number().int().positive().nullable().optional(),
  kioskId: z.coerce.number().int().positive().nullable().optional(),
});

export const tapinRegisteredOrderSchema = z.object({
  id: z.string().trim().min(1).optional(),
  order_id: z.coerce.number().int().positive(),
  // Tapin's register_type=0 creates a valid shipment before a barcode exists.
  // Its API returns an empty string for that case, so do not mark the
  // successful registration ambiguous just because no label was generated.
  barcode: z.string().trim().nullish().transform((value) => value ?? ''),
  status: z.coerce.number().int(),
  total_price: z.coerce.number().nonnegative().optional(),
  send_price: z.coerce.number().nonnegative().optional(),
  created_at: z.string().trim().optional(),
});
