import { NextRequest } from 'next/server';
import { z } from 'zod';
import { HttpError, requirePermission } from '@/lib/auth';
import { connectMongoose } from '@/lib/mongoose';
import { readPoetryClearance, savePoetryClearance } from '@/campaigns/yalda-publication';
import { readCorpusInfo } from '@/campaigns/poetry-corpus';

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
async function admin(req: NextRequest) {
  const user = await requirePermission(req, 'promotions:write');
  if (!user.roles.includes('admin')) throw new HttpError(403, 'Forbidden');
  return user;
}
function failure(error: unknown) {
  if (error instanceof HttpError) return reply({}, error.status);
  if (error instanceof z.ZodError || error instanceof SyntaxError) return reply({}, 400);
  if (error instanceof Error && error.message === 'VERSION_CONFLICT') return reply({}, 409);
  return reply({}, 503);
}
export async function GET(req: NextRequest) {
  try {
    await admin(req);
    const mongo = await connectMongoose();
    const [row, corpus] = await Promise.all([readPoetryClearance(mongo.connection.db!), readCorpusInfo(mongo.connection.db!)]);
    return reply({ config: row ?? { approved: false, edition: '', reference: '', version: 0 },
      fingerprint: corpus.fingerprint, count: corpus.count, attribution: corpus.attribution, sourceUrl: corpus.sourceUrl });
  } catch (error) { return failure(error); }
}
export async function POST(req: NextRequest) {
  try {
    const user = await admin(req);
    if (req.headers.get('sec-fetch-site') === 'cross-site' ||
        req.headers.get('content-type')?.split(';')[0] !== 'application/json') return reply({}, 403);
    const mongo = await connectMongoose();
    const config = await savePoetryClearance(mongo.connection.getClient(), await req.json(), String(user._id));
    return reply({ config });
  } catch (error) { return failure(error); }
}
