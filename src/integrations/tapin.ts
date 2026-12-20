export type TapinShipmentStatus = 'quoted' | 'registered' | 'in_transit' | 'delivered' | 'failed' | 'cancelled';

export interface TapinConfig {
  token: string;
  shopId: string;
  baseUrl?: string;
  timeoutMs?: number;
}

export interface TapinRecipient {
  name: string;
  firstName?: string;
  lastName?: string;
  mobile: string;
  address: string;
  postalCode: string;
}

export interface TapinItem {
  name: string;
  quantity: number;
  priceToman: number;
  weightGrams: number;
}

export interface TapinShipmentInput {
  manualId: string;
  provinceCode: number;
  cityCode: number;
  weightGrams: number;
  recipient: TapinRecipient;
  items: TapinItem[];
  payType?: number;
  orderType?: number;
  packetType?: number;
  contentType?: number;
}

export class TapinError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
    this.name = 'TapinError';
  }
}

export function getTapinConfigFromEnv(): TapinConfig {
  return {
    // Keep both names compatible with the existing deployment and the Tapin
    // documentation used by the second project.
    token: (process.env.TAPIN_WEBSERVICE_TOKEN || process.env.TAPIN_TOKEN || '').trim(),
    shopId: (process.env.TAPIN_SHOP_ID || '').trim(),
    baseUrl: process.env.TAPIN_API_BASE_URL || process.env.TAPIN_BASE_URL,
    timeoutMs: Number(process.env.TAPIN_TIMEOUT_MS) || 20_000,
  };
}

function assertConfigured(config: TapinConfig): void {
  if (!config.token.trim() || !config.shopId.trim()) throw new TapinError('tapin_not_configured');
}

async function callTapin(config: TapinConfig, path: string, body: Record<string, unknown>, fetchImpl: typeof fetch): Promise<any> {
  assertConfigured(config);
  const response = await fetchImpl(`${(config.baseUrl ?? 'https://api.tapin.ir/api/v2/public').replace(/\/$/, '')}${path}`, {
    method: 'POST',
    headers: { Authorization: config.token, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(config.timeoutMs ?? 10000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.error || result?.errors) {
    throw new TapinError('ارتباط با تاپین ناموفق بود.', response.status);
  }
  return result;
}

export async function quoteTapin(
  _config: TapinConfig,
  _input: Pick<TapinShipmentInput, 'provinceCode' | 'cityCode' | 'weightGrams'>,
  _fetchImpl: typeof fetch = fetch,
): Promise<never> {
  throw new TapinError(
    'مسیر استعلام قدیمی تاپین فیلدهای الزامی را ندارد؛ از سرویس سفارش‌محور استفاده کنید.',
    410,
  );
}

export async function registerTapin(
  _config: TapinConfig,
  input: TapinShipmentInput,
  _fetchImpl: typeof fetch = fetch,
) {
  if (!input.recipient.name || !input.recipient.mobile || !input.recipient.address || !/^\d{10}$/.test(input.recipient.postalCode)) {
    throw new TapinError('tapin_recipient_details_required', 422);
  }
  if (!input.weightGrams || !input.items.length) throw new TapinError('tapin_shipment_details_required', 422);
  throw new TapinError(
    'ثبت مستقیم قدیمی تاپین غیرفعال است؛ برای حفظ ارتباط سفارش و جلوگیری از ثبت تکراری از سرویس سفارش‌محور استفاده کنید.',
    410,
  );
}

export async function trackTapin(config: TapinConfig, orderId: number, fetchImpl: typeof fetch = fetch) {
  if (!Number.isSafeInteger(orderId) || orderId <= 0) throw new TapinError('tapin_order_id_invalid', 422);
  return callTapin(config, '/order/post/get-status/report/', { orders_id: [orderId] }, fetchImpl);
}

export function mapTapinStatus(status: unknown): TapinShipmentStatus {
  const value = String(status ?? '');
  if (value === '7') return 'delivered';
  if (['13', '14', '15', '16', '17', '50'].includes(value)) return 'in_transit';
  if (['11', '80', '83', '102'].includes(value)) return 'cancelled';
  if (['3', '4', '6', '8', '9', '18', '81'].includes(value)) return 'failed';
  return 'registered';
}
