import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getAuth } from '@/lib/auth';
import { connectMongoose } from '@/lib/mongoose';
import UserModel from '@/models/User';
import ProductModel from '@/catalog/models/Product';
import { favoriteMutationSchema } from '@/features/favorites/validation';
import { readFavorites, updateFavorites } from '@/features/favorites/store';
import { allowCampaignRequest } from '@/campaigns/rateLimit';

export const dynamic = 'force-dynamic';
const reply = (data: unknown, status = 200) => NextResponse.json(data, {
  status, headers: { 'Cache-Control': 'private, no-store' },
});

async function identity(req: NextRequest) {
  const auth = getAuth(req);
  if (!auth || !/^[a-f\d]{24}$/i.test(auth.sub) || req.headers.get('x-favorites-owner') !== auth.sub) return null;
  const mongo = await connectMongoose(), owner = new ObjectId(auth.sub);
  if (!await UserModel.exists({ _id: owner })) return null;
  return { owner, db: mongo.connection.db! };
}

export async function GET(req: NextRequest) {
  try {
    const user = await identity(req);
    if (!user) return reply({ error: 'unauthorized' }, 401);
    return reply({ owner: String(user.owner), ids: await readFavorites(user.db, user.owner) });
  } catch { return reply({ error: 'unavailable' }, 503); }
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin'), site = req.headers.get('sec-fetch-site');
  try {
    if (!origin || new URL(origin).host !== req.headers.get('host') || (site && site !== 'same-origin') ||
        req.headers.get('content-type')?.split(';')[0] !== 'application/json') return reply({ error: 'forbidden' }, 403);
  } catch { return reply({ error: 'forbidden' }, 403); }
  try {
    const user = await identity(req);
    if (!user) return reply({ error: 'unauthorized' }, 401);
    if (!await allowCampaignRequest(user.db, 'favorites-write', String(user.owner), 120)) return reply({ error: 'rate_limit' }, 429);
    const reader = req.body?.getReader();
    if (!reader) return reply({ error: 'invalid' }, 400);
    const chunks: Uint8Array[] = []; let length = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > 4096) { await reader.cancel(); return reply({ error: 'invalid' }, 400); }
      chunks.push(value);
    }
    let raw: unknown;
    try { raw = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return reply({ error: 'invalid' }, 400); }
    const parsed = favoriteMutationSchema.safeParse(raw);
    if (!parsed.success) return reply({ error: 'invalid' }, 400);
    const enabled = parsed.data.type === 'merge' || parsed.data.enabled;
    let ids = parsed.data.type === 'merge' ? parsed.data.ids : [parsed.data.id];
    if (enabled && ids.length) {
      const products = await ProductModel.find({ _id: { $in: ids }, status: 'active' }).select({ _id: 1 }).lean();
      const available = new Set(products.map(p => String(p._id)));
      if (parsed.data.type === 'set' && !available.has(parsed.data.id)) return reply({ error: 'not_found' }, 404);
      ids = ids.filter(id => available.has(id));
    }
    const updated = await updateFavorites(user.db, user.owner, ids, enabled);
    return updated ? reply({ owner: String(user.owner), ids: updated }) : reply({ error: 'limit' }, 409);
  } catch { return reply({ error: 'unavailable' }, 503); }
}
