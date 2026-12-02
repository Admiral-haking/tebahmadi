import { NextRequest, NextResponse } from 'next/server';
import { buildZibalVerifyUrl } from './url';

const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/iu;
const TRACK_ID_PATTERN = /^[1-9]\d{0,31}$/u;

function pickSingle(value: unknown): string | undefined {
  if (Array.isArray(value)) return pickSingle(value[0]);
  if (value === null || value === undefined) return undefined;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed.slice(0, 128) : undefined;
}

async function readBody(request: NextRequest): Promise<Record<string, unknown>> {
  const contentType = request.headers.get('content-type') ?? '';
  if (
    contentType.includes('application/x-www-form-urlencoded') ||
    contentType.includes('multipart/form-data')
  ) {
    return Object.fromEntries((await request.formData()).entries());
  }
  if (contentType.includes('application/json')) {
    return (await request.json().catch(() => ({}))) as Record<string, unknown>;
  }
  return {};
}

async function handleCallback(request: NextRequest) {
  const body = await readBody(request);
  const query = request.nextUrl.searchParams;
  const value = (key: string) => pickSingle(body[key] ?? query.get(key));
  const invoiceId = value('invoiceId') ?? value('invoice_id');
  const transactionId = value('tx') ?? value('transactionId') ?? value('paymentTransactionId');
  const trackId = value('trackId') ?? value('trackID');

  if (
    !invoiceId ||
    !OBJECT_ID_PATTERN.test(invoiceId) ||
    !transactionId ||
    !OBJECT_ID_PATTERN.test(transactionId) ||
    !trackId ||
    !TRACK_ID_PATTERN.test(trackId)
  ) {
    return NextResponse.json(
      { ok: false, error: 'zibal_callback_identity_invalid' },
      { status: 400 },
    );
  }

  const redirectUrl = buildZibalVerifyUrl({
    invoiceId,
    transactionId,
    trackId,
    success: value('success'),
    status: value('status'),
  });
  return NextResponse.redirect(redirectUrl, 303);
}

export async function GET(request: NextRequest) {
  return handleCallback(request);
}

export async function POST(request: NextRequest) {
  return handleCallback(request);
}
