import { createHash } from 'node:crypto';

export type ZibalEnv = {
  merchant: string;
  baseUrl?: string;
  refundApiBaseUrl?: string;
  refundAccessToken?: string;
  refundAccountId?: string;
  timeoutMs?: number;
};

export type ZibalPaymentRequestInput = {
  amountRial: number;
  callbackUrl: string;
  description?: string;
  orderId?: string;
  mobile?: string;
};

export type ZibalPaymentRequestOutput = {
  trackId: string;
  gatewayUrl: string;
  raw: unknown;
};

export type ZibalPaymentVerifyInput = {
  trackId: string;
};

export type ZibalPaymentVerifyOutput = {
  ok: boolean;
  code: number;
  status?: number;
  amountRial?: number;
  refId?: string;
  message?: string;
  raw: unknown;
};

export type ZibalRefundInput = {
  trackId: string;
  amountRial?: number;
  tryReverse?: boolean;
  description?: string;
};

export type ZibalRefundOutput = {
  accepted: true;
  reversed: boolean;
  remainingRial?: number;
  refundIds: string[];
  raw: unknown;
};

export type ZibalRefundInquiry = {
  refundId: string;
  trackId: string;
  amountRial: number;
  description: string;
  status: number;
};

export interface IZibalClient {
  requestPayment(input: ZibalPaymentRequestInput): Promise<ZibalPaymentRequestOutput>;
  verifyPayment(input: ZibalPaymentVerifyInput): Promise<ZibalPaymentVerifyOutput>;
  refundPayment(input: ZibalRefundInput): Promise<ZibalRefundOutput>;
  inquireRefunds(trackId: string): Promise<ZibalRefundInquiry[]>;
}

type FetchImpl = typeof fetch;

const DEFAULT_BASE_URL = 'https://gateway.zibal.ir';
const DEFAULT_TIMEOUT_MS = 10_000;
const SUCCESS_RESULT = 100;
const PAID_STATUS = 1;

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function asTrackId(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) {
    return String(value);
  }
  if (typeof value === 'string' && /^[1-9]\d*$/u.test(value.trim())) {
    return value.trim();
  }
  return undefined;
}

function normalizeBaseUrl(value?: string): string {
  const normalized = (value ?? DEFAULT_BASE_URL).trim().replace(/\/+$/u, '');
  if (!/^https?:\/\//u.test(normalized)) {
    throw new Error('ZIBAL_BASE_URL must be an absolute HTTP URL');
  }
  return normalized;
}

function validateAmount(amountRial: number) {
  if (!Number.isSafeInteger(amountRial) || amountRial < 1000) {
    throw new Error('zibal_amount_invalid');
  }
}

function validateCallbackUrl(callbackUrl: string) {
  try {
    const url = new URL(callbackUrl);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('invalid protocol');
  } catch {
    throw new Error('zibal_callback_url_invalid');
  }
}

async function postJson<T>(
  url: string,
  body: unknown,
  timeoutMs: number,
  fetchImpl: FetchImpl,
  headers: Record<string, string> = {},
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw Object.assign(new Error(`Zibal request failed with HTTP ${response.status}`), {
        code: `zibal_http_${response.status}`,
        status: response.status,
        responseBody: errorText.slice(0, 1000),
      });
    }

    try {
      return (await response.json()) as T;
    } catch (error) {
      throw Object.assign(new Error('Failed to parse Zibal response'), {
        code: 'zibal_invalid_response',
        cause: error,
      });
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw Object.assign(new Error('Zibal request timed out'), {
        code: 'zibal_request_timeout',
        cause: error,
      });
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

class ZibalClient implements IZibalClient {
  private readonly env: Required<Pick<ZibalEnv, 'merchant'>> & ZibalEnv;
  private readonly baseUrl: string;
  private readonly refundApiBaseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: FetchImpl;

  constructor(env: ZibalEnv, fetchImpl: FetchImpl) {
    const merchant = env.merchant.trim();
    if (!merchant) throw new Error('ZIBAL_MERCHANT is not configured');

    this.env = { ...env, merchant };
    this.baseUrl = normalizeBaseUrl(env.baseUrl);
    this.refundApiBaseUrl = normalizeBaseUrl(env.refundApiBaseUrl ?? 'https://api.zibal.ir');
    this.timeoutMs = Math.max(100, Math.min(30_000, Math.floor(env.timeoutMs ?? DEFAULT_TIMEOUT_MS)));
    this.fetchImpl = fetchImpl;
  }

  async requestPayment(input: ZibalPaymentRequestInput): Promise<ZibalPaymentRequestOutput> {
    validateAmount(input.amountRial);
    validateCallbackUrl(input.callbackUrl);

    const body = {
      merchant: this.env.merchant,
      amount: input.amountRial,
      callbackUrl: input.callbackUrl,
      ...(input.description?.trim() ? { description: input.description.trim() } : {}),
      ...(input.orderId?.trim() ? { orderId: input.orderId.trim() } : {}),
      ...(input.mobile?.trim() ? { mobile: input.mobile.trim() } : {}),
    };
    const raw = await postJson<unknown>(
      `${this.baseUrl}/v1/request`,
      body,
      this.timeoutMs,
      this.fetchImpl,
    );
    const data = asRecord(raw);
    const code = asNumber(data.result) ?? -1;
    if (code !== SUCCESS_RESULT) {
      throw Object.assign(new Error(`Zibal request failed with code ${code}`), {
        code,
        payload: raw,
        providerMessage: typeof data.message === 'string' ? data.message : undefined,
      });
    }

    const trackId = asTrackId(data.trackId);
    if (!trackId) {
      throw Object.assign(new Error('Zibal response missing trackId'), {
        code: 'zibal_track_id_missing',
        payload: raw,
      });
    }

    return {
      trackId,
      gatewayUrl: `${this.baseUrl}/start/${encodeURIComponent(trackId)}`,
      raw,
    };
  }

  async verifyPayment(input: ZibalPaymentVerifyInput): Promise<ZibalPaymentVerifyOutput> {
    const trackId = asTrackId(input.trackId);
    if (!trackId) throw new Error('zibal_track_id_invalid');

    const raw = await postJson<unknown>(
      `${this.baseUrl}/v1/verify`,
      { merchant: this.env.merchant, trackId },
      this.timeoutMs,
      this.fetchImpl,
    );
    const data = asRecord(raw);
    const code = asNumber(data.result) ?? -1;
    if (data.trackId != null && asTrackId(data.trackId) !== trackId) {
      throw new Error('zibal_response_track_id_mismatch');
    }
    const status = asNumber(data.status);
    const amountRial = asNumber(data.amount);
    const refId =
      typeof data.refNumber === 'string' || typeof data.refNumber === 'number'
        ? String(data.refNumber)
        : undefined;

    return {
      ok: code === SUCCESS_RESULT && status === PAID_STATUS,
      code,
      status,
      amountRial,
      refId,
      message: typeof data.message === 'string' ? data.message : undefined,
      raw,
    };
  }

  async refundPayment(input: ZibalRefundInput): Promise<ZibalRefundOutput> {
    const trackId = asTrackId(input.trackId);
    if (!trackId || !Number.isSafeInteger(Number(trackId))) throw new Error('zibal_track_id_invalid');
    if (!this.env.refundAccessToken?.trim() || !this.env.refundAccountId?.trim())
      throw Object.assign(new Error('Zibal corporate banking refund credentials are not configured'), { code: 'zibal_refund_not_configured' });
    if (input.amountRial !== undefined && (!Number.isSafeInteger(input.amountRial) || input.amountRial <= 0))
      throw new Error('zibal_refund_amount_invalid');
    const raw = await postJson<unknown>(
      `${this.refundApiBaseUrl}/v1/account/refund`,
      {
        trackId: Number(trackId),
        accountId: this.env.refundAccountId.trim(),
        ...(input.amountRial === undefined ? {} : { amount: input.amountRial }),
        tryReverse: input.tryReverse ?? false,
        ...(input.description?.trim() ? { description: input.description.trim().slice(0, 300) } : {}),
      },
      this.timeoutMs,
      this.fetchImpl,
      { Authorization: `Bearer ${this.env.refundAccessToken.trim()}` },
    );
    const data = asRecord(raw);
    const result = asNumber(data.result) ?? -1;
    if (result !== 1 || data.status !== true) {
      throw Object.assign(new Error(`Zibal refund was rejected with code ${result}`), {
        code: result,
        providerMessage: typeof data.message === 'string' ? data.message : undefined,
      });
    }
    const refundData = asRecord(data.data);
    const split = Array.isArray(refundData.split) ? refundData.split : [];
    const refundIds = split.flatMap((part) => {
      const id = asRecord(part).refundId;
      return typeof id === 'string' || typeof id === 'number' ? [String(id)] : [];
    });
    const remaining = asNumber(refundData.remaining);
    return {
      accepted: true,
      reversed: refundData.reversed === true,
      ...(remaining === undefined ? {} : { remainingRial: remaining }),
      refundIds,
      raw,
    };
  }

  async inquireRefunds(trackIdInput: string): Promise<ZibalRefundInquiry[]> {
    const trackId = asTrackId(trackIdInput);
    if (!trackId || !Number.isSafeInteger(Number(trackId))) throw new Error('zibal_track_id_invalid');
    if (!this.env.refundAccessToken?.trim()) throw new Error('zibal_refund_not_configured');
    const raw = await postJson<unknown>(
      `${this.refundApiBaseUrl}/v1/account/refund/inquiry`,
      { transactionTrackId: Number(trackId) }, this.timeoutMs, this.fetchImpl,
      { Authorization: `Bearer ${this.env.refundAccessToken.trim()}` },
    );
    const response = asRecord(raw);
    if (asNumber(response.result) !== 1 || !Array.isArray(response.data))
      throw new Error('zibal_refund_inquiry_failed');
    return response.data.flatMap((item): ZibalRefundInquiry[] => {
      const row = asRecord(item);
      const transaction = asRecord(row.transactionDetail);
      const id = asTrackId(row.refundId);
      const track = asTrackId(transaction.trackId);
      const amount = asNumber(row.amount);
      const status = asNumber(row.status);
      if (!id || track !== trackId || typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0 ||
          status === undefined || !Number.isSafeInteger(status) || typeof row.description !== 'string') return [];
      return [{ refundId: id, trackId: track, amountRial: amount, status, description: row.description }];
    });
  }
}

const clientCache = new Map<string, IZibalClient>();

export function createZibalClient(env: ZibalEnv, fetchImpl: FetchImpl = fetch): IZibalClient {
  return new ZibalClient(env, fetchImpl);
}

export function getZibalClient(env: ZibalEnv): IZibalClient {
  const baseUrl = normalizeBaseUrl(env.baseUrl);
  const timeoutMs = Math.max(100, Math.min(30_000, Math.floor(env.timeoutMs ?? DEFAULT_TIMEOUT_MS)));
  const cacheKey = createHash('sha256').update(JSON.stringify([
    env.merchant,baseUrl,timeoutMs,env.refundApiBaseUrl,env.refundAccountId,env.refundAccessToken,
  ])).digest('hex');
  const existing = clientCache.get(cacheKey);
  if (existing) return existing;

  const client = createZibalClient({ ...env, baseUrl, timeoutMs });
  clientCache.set(cacheKey, client);
  return client;
}

export const ZIBAL_SUCCESS_RESULT = SUCCESS_RESULT;
export const ZIBAL_PAID_STATUS = PAID_STATUS;
