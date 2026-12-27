import type { InvoiceDocument } from '@/orders/models/Invoice';
import { normalizeIranMobile } from '@/utils/iran-mobile';
import { convertQuantity } from '@/lib/commerce-quantity';
import type { TapinRegisterInput } from './types';

type TapinInvoiceOptions = {
  provinceCode: number;
  cityCode: number;
  boxId: number;
  packageWeight: number;
  orderType: 0 | 1 | 3;
  registerType: 0 | 1 | 2;
  contentType: 1 | 2 | 3 | 4;
  hasInsurance: boolean;
  itemWeights?: Array<{ variantId: string; weightGrams: number }>;
  recipient?: {
    fname: string;
    lname: string;
    phone: string;
    state: string;
    city: string;
    address: string;
    postalCode: string;
  };
};

/**
 * A persisted shipment may legitimately use Tapin's documented order_type=0.
 * Keep the edit-route guard in one tested place so a falsy enum value is not
 * confused with missing configuration.
 */
export function hasTapinShipmentEditConfiguration(config: {
  provinceCode?: unknown;
  cityCode?: unknown;
  boxId?: unknown;
  orderType?: unknown;
}): config is {
  provinceCode: number;
  cityCode: number;
  boxId: number;
  orderType: 0 | 1 | 3;
} {
  return (
    Boolean(config.provinceCode && config.cityCode && config.boxId) &&
    config.orderType !== null &&
    config.orderType !== undefined
  );
}

const rial = (toman: number | undefined | null) => Math.max(0, Math.round((toman ?? 0) * 10));

function normalizeDigits(value: unknown): string {
  return String(value ?? '')
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));
}

function normalizedProductText(value: unknown): string {
  return typeof value === 'string'
    ? value.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim()
    : '';
}

function tapinVariantSummary(line: Record<string, any>): string {
  const savedSummary = normalizedProductText(line.variantSummary).replace(/\s*\/\s*weightGrams:\s*\d+/gi, '');
  if (savedSummary && !savedSummary.includes('[object Object]')) return savedSummary;

  const snapshot = line.attributesSnapshot;
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return '';
  return Object.entries(snapshot as Record<string, unknown>)
    .map(([label, rawValue]) => {
      const value = normalizedProductText(
        typeof rawValue === 'string' || typeof rawValue === 'number' || typeof rawValue === 'boolean'
          ? String(rawValue)
          : '',
      );
      const cleanLabel = normalizedProductText(label);
      return cleanLabel && value ? `${cleanLabel}: ${value}` : '';
    })
    .filter(Boolean)
    .join(' / ');
}

function tapinProductTitle(line: Record<string, any>): string {
  const title = normalizedProductText(line.title) || normalizedProductText(line.sku) || 'کالا';
  const variant = tapinVariantSummary(line);
  if (!variant || title.includes(variant)) return title.slice(0, 100);

  const separator = ' — ';
  const maxVariantLength = Math.min(variant.length, 100 - separator.length - Math.min(title.length, 30));
  const maxTitleLength = Math.min(title.length, 100 - separator.length - maxVariantLength);
  return `${title.slice(0, maxTitleLength)}${separator}${variant.slice(0, maxVariantLength)}`;
}

function itemWeightOverrides(options: TapinInvoiceOptions): Map<string, number> {
  return new Map(
    (options.itemWeights ?? [])
      .map((item) => [String(item.variantId), Math.max(0, Math.round(item.weightGrams))] as const)
      .filter(([variantId]) => variantId.length > 0),
  );
}

export function invoiceTapinWeight(
  invoice: InvoiceDocument | Record<string, any>,
  options: Pick<TapinInvoiceOptions, 'itemWeights'> = {},
): number {
  const overrides = itemWeightOverrides(options as TapinInvoiceOptions);
  return (invoice.lines || []).reduce((total: number, line: Record<string, any>) => {
    const variantId = String(line.variantId ?? '');
    const count = line.priceModel === 'per_unit' ? 1 : Math.max(1, Math.round(line.qty ?? line.requestedQty ?? 1));
    const weight = overrides.has(variantId)
      ? Math.max(0, Math.round(overrides.get(variantId) ?? 0)) * count
      : Math.max(0, Math.round(line.weightGrams ?? 0)) * (line.customGift ? count : 1);
    return total + weight;
  }, 0);
}

export function invoiceToTapin(
  invoice: InvoiceDocument | Record<string, any>,
  options: TapinInvoiceOptions,
): TapinRegisterInput {
  const address = options.recipient ?? invoice.addressSnapshot;
  if (!address) throw new Error('نشانی گیرنده روی سفارش ثبت نشده است.');
  const productWeight = invoiceTapinWeight(invoice, options);
  const totalWeight = productWeight + options.packageWeight;
  if (productWeight <= 0) {
    throw new Error('وزن اقلام سفارش مشخص نیست؛ ابتدا وزن محصولات را در کاتالوگ ثبت کنید.');
  }
  if (totalWeight < 50 || totalWeight > 30_000) {
    throw new Error('وزن کل مرسوله تاپین باید بین ۵۰ تا ۳۰٬۰۰۰ گرم باشد.');
  }

  const overrides = itemWeightOverrides(options);
  const mobile = normalizeIranMobile(String(address.phone ?? ''));
  if (!mobile) throw new Error('شماره موبایل گیرنده معتبر نیست.');
  const products: TapinRegisterInput['products'] = (invoice.lines || []).map((line: Record<string, any>) => {
    const variantId = String(line.variantId ?? '');
    const count = line.priceModel === 'per_unit' ? 1 : Math.max(1, Math.round(line.qty ?? line.requestedQty ?? 1));
    const weight = overrides.has(variantId)
      ? overrides.get(variantId)
      : Math.round(Math.max(0, Number(line.weightGrams ?? 0)) / (line.customGift ? 1 : count));
    // Measured goods are represented as one Tapin item with the price of the
    // requested quantity, rather than the price of one catalogue unit.
    const units = line.priceModel === 'per_unit'
      ? convertQuantity(Number(line.requestedQty ?? 1), line.requestedUnit, line.unitOfMeasure)
      : 1;
    if (!Number.isFinite(units) || units <= 0) throw new Error('مقدار کالای وزنی معتبر نیست.');
    const effectivePrice = Math.max(0, Number(line.unitPriceEffective ?? line.unitPriceBase ?? 0) * units);
    const basePrice = Math.max(effectivePrice, Number(line.unitPriceBase ?? line.unitPriceEffective ?? 0) * units);
    return {
      count,
      discount: rial(basePrice - effectivePrice),
      price: rial(basePrice),
      title: tapinProductTitle(line),
      // Tapin expects per-unit product weight; package weight is sent separately.
      weight: Math.max(0, Math.round(weight ?? 0)),
      product_id: null,
    };
  });
  if (products.some((product) => product.weight <= 0)) {
    throw new Error('وزن هر کالای سفارش باید جداگانه بیشتر از صفر باشد.');
  }

  return {
    register_type: options.registerType,
    manual_id: String(invoice.number || invoice._id),
    address: String(address.address || '').trim(),
    city_code: options.cityCode,
    province_code: options.provinceCode,
    description: `سفارش ${invoice.number}`,
    email: null,
    employee_code: -1,
    first_name: String(address.fname || '').trim(),
    last_name: String(address.lname || '').trim(),
    mobile,
    phone: null,
    postal_code: normalizeDigits(address.postalCode).replace(/\D/g, ''),
    pay_type: invoice.shippingPaymentMethod === 'on_delivery' ? 2 : 1,
    order_type: options.orderType,
    box_id: options.boxId,
    pre_paid_price: 0,
    package_weight: options.packageWeight,
    has_insurance: options.hasInsurance,
    content_type: options.contentType,
    products,
  };
}
