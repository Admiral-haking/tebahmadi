import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getAuth } from '@/lib/auth';
import { connectMongoose } from '@/lib/mongoose';
import UserModel from '@/models/User';
import { accountCartOperationSchema } from '@/features/cart/account-cart-schema';
import { readAccountCart, writeAccountCart } from '@/features/cart/account-cart-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reply = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store' },
});

async function ownerFor(request: NextRequest) {
  const auth = getAuth(request);
  if (!auth || !/^[a-f\d]{24}$/i.test(auth.sub) || request.headers.get('x-cart-owner') !== auth.sub) return null;
  const mongoose = await connectMongoose();
  const owner = new ObjectId(auth.sub);
  if (!await UserModel.exists({ _id: owner })) return null;
  return { owner, db: mongoose.connection.getClient().db() };
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  try { return !!origin && new URL(origin).host === request.headers.get('host') && (!site || site === 'same-origin'); }
  catch { return false; }
}

async function readBody(request: NextRequest): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw Error('empty');
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 256_000) { await reader.cancel(); throw Error('too_large'); }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function GET(request: NextRequest) {
  try {
    const identity = await ownerFor(request);
    if (!identity) return reply({ error: 'unauthorized' }, 401);
    const { cart, revision } = await readAccountCart(identity.db, identity.owner);
    return reply({ owner: String(identity.owner), cart, revision });
  } catch { return reply({ error: 'unavailable' }, 503); }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request) || !request.headers.get('content-type')?.startsWith('application/json'))
    return reply({ error: 'forbidden' }, 403);
  try {
    const identity = await ownerFor(request);
    if (!identity) return reply({ error: 'unauthorized' }, 401);
    let body: unknown;
    try { body = await readBody(request); } catch { return reply({ error: 'invalid_body' }, 400); }
    const parsed = accountCartOperationSchema.safeParse(body);
    if (!parsed.success) return reply({ error: 'invalid_operation' }, 400);
    const { status, document } = await writeAccountCart(identity.db, identity.owner, parsed.data);
    return reply({ owner: String(identity.owner), cart: document.cart, revision: document.revision,
      ...(status === 'limit' ? { error: 'cart_limit' } : {}) }, status === 'conflict' ? 409 : status === 'limit' ? 422 : 200);
  } catch { return reply({ error: 'unavailable' }, 503); }
}
