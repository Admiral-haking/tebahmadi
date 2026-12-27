import { NextRequest, NextResponse } from 'next/server';
import { Types } from 'mongoose';
import { HttpError, requireAuth } from '@/lib/auth';
import { connectMongoose } from '@/lib/mongoose';
import { consumeCustomerLink, sameStoreOrigin } from '@/telegram/customer-link';

export const runtime = 'nodejs';
const reply = (data: object, status = 200) => NextResponse.json(data, {
  status, headers: { 'Cache-Control': 'private, no-store' },
});

export async function POST(request: NextRequest) {
  if (!sameStoreOrigin(request.headers.get('origin'), process.env.STORE_PUBLIC_URL))
    return reply({ error: 'درخواست معتبر نیست.' }, 403);
  try {
    const { sub } = requireAuth(request);
    if (!Types.ObjectId.isValid(sub)) return reply({ error: 'ابتدا وارد حساب شوید.' }, 401);
    const body = await request.json().catch(() => null);
    if (typeof body?.token !== 'string') return reply({ error: 'پیوند معتبر نیست.' }, 400);
    const db = (await connectMongoose()).connection.db!;
    const confirmation = await consumeCustomerLink(db, body.token, sub);
    if (!confirmation)
      return reply({ error: 'پیوند منقضی یا حساب قبلاً متصل شده است.' }, 409);
    return reply({ ok: true, confirmation });
  } catch (error) {
    return reply({ error: error instanceof HttpError ? 'ابتدا وارد حساب شوید.' : 'اتصال انجام نشد.' },
      error instanceof HttpError ? error.status : 500);
  }
}

export async function DELETE(request: NextRequest) {
  if (!sameStoreOrigin(request.headers.get('origin'), process.env.STORE_PUBLIC_URL))
    return reply({ error: 'درخواست معتبر نیست.' }, 403);
  try {
    const { sub } = requireAuth(request);
    const db = (await connectMongoose()).connection.db!;
    await db.collection('telegram_customer_links').deleteOne({ userId: sub });
    return reply({ ok: true });
  } catch (error) {
    return reply({ error: 'قطع اتصال انجام نشد.' }, error instanceof HttpError ? error.status : 500);
  }
}
