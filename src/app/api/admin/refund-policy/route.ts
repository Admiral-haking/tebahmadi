import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { HttpError, requirePermission } from '@/lib/auth';
import { connectMongoose } from '@/lib/mongoose';
import { readRefundPolicy, saveRefundPolicy } from '@/payments/refundPolicy';
import { actorFromUser, logAudit, requestContext } from '@/observability/audit-log';

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
async function admin(req: NextRequest) {
  const user = await requirePermission(req, 'accounting:admin');
  if (!user.roles.includes('admin')) throw new HttpError(403, 'Forbidden');
  return user;
}
function failure(error: unknown) {
  if (error instanceof HttpError) return reply({}, error.status);
  if (error instanceof z.ZodError) return reply({ error: 'تنظیمات معتبر نیست.' }, 400);
  if (error instanceof Error && error.message === 'POLICY_CONFLICT')
    return reply({ error: 'تنظیمات تغییر کرده است. صفحه را تازه‌سازی کنید.' }, 409);
  return reply({ error: 'ذخیره تنظیمات انجام نشد.' }, 500);
}
export async function GET(req: NextRequest) {
  try {
    await admin(req);
    return reply({ policy: await readRefundPolicy((await connectMongoose()).connection.db!) });
  } catch (error) { return failure(error); }
}
export async function PUT(req: NextRequest) {
  try {
    const user = await admin(req);
    if (req.headers.get('sec-fetch-site') === 'cross-site' ||
        req.headers.get('content-type')?.split(';')[0] !== 'application/json') return reply({}, 403);
    const policy = await saveRefundPolicy((await connectMongoose()).connection.db!, await req.json(), String(user._id));
    await logAudit({ action: 'update', entity: 'refund_policy', actor: actorFromUser(user),
      ...requestContext(req), metadata: { ...policy } });
    return reply({ policy });
  } catch (error) { return failure(error); }
}
