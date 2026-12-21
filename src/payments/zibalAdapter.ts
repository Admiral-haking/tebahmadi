export type ZibalEnv = {
  merchant: string;
  baseUrl?: string;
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

export interface IZibalClient {
  requestPayment(input: ZibalPaymentRequestInput): Promise<ZibalPaymentRequestOutput>;
  verifyPayment(input: ZibalPaymentVerifyInput): Promise<ZibalPaymentVerifyOutput>;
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
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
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
  private readonly timeoutMs: number;
  private readonly fetchImpl: FetchImpl;

  constructor(env: ZibalEnv, fetchImpl: FetchImpl) {
    const merchant = env.merchant.trim();
    if (!merchant) throw new Error('ZIBAL_MERCHANT is not configured');

    this.env = { ...env, merchant };
    this.baseUrl = normalizeBaseUrl(env.baseUrl);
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
}

const clientCache = new Map<string, IZibalClient>();

export function createZibalClient(env: ZibalEnv, fetchImpl: FetchImpl = fetch): IZibalClient {
  return new ZibalClient(env, fetchImpl);
}

export function getZibalClient(env: ZibalEnv): IZibalClient {
  const baseUrl = normalizeBaseUrl(env.baseUrl);
  const timeoutMs = Math.max(100, Math.min(30_000, Math.floor(env.timeoutMs ?? DEFAULT_TIMEOUT_MS)));
  const cacheKey = `${env.merchant}:${baseUrl}:${timeoutMs}`;
  const existing = clientCache.get(cacheKey);
  if (existing) return existing;

  const client = createZibalClient({ ...env, baseUrl, timeoutMs });
  clientCache.set(cacheKey, client);
  return client;
}

export const ZIBAL_SUCCESS_RESULT = SUCCESS_RESULT;
export const ZIBAL_PAID_STATUS = PAID_STATUS;
