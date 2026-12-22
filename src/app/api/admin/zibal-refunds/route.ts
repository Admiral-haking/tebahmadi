import { NextRequest } from 'next/server';
import { z } from 'zod';
import { HttpError, requirePermission } from '@/lib/auth';
import { connectMongoose } from '@/lib/mongoose';
import { readZibalRefundConfig, saveZibalRefundConfig } from '@/payments/zibalRefundConfig';
import { requestZibalRefund, reconcileZibalRefund, resolveUnsentZibalRefund, previewZibalRefund } from '@/payments/zibalRefundService';
import { actorFromUser, logAudit, requestContext } from '@/observability/audit-log';

const objectId = z.string().regex(/^[a-f0-9]{24}$/);
const command = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('request'), invoiceId: objectId,
    operation: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/), amount: z.int().positive(),
    pool: z.string().regex(/^[a-z][a-z0-9_-]{0,70}$/).optional(),
    parts: z.array(z.strictObject({ line: z.union([z.int().nonnegative(), z.literal('shipping')]), amount: z.int().positive() })).min(1).max(500).optional(),
    returnAll: z.boolean().optional(),
  }),
  z.strictObject({ action: z.literal('reconcile'), id: objectId }),
  z.strictObject({ action: z.literal('resolve-unsent'), id: objectId,
    confirmedNoTransfer: z.literal(true), evidence: z.string().trim().min(10).max(250) }),
]);
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
async function admin(req: NextRequest) {
  const user = await requirePermission(req, 'accounting:admin');
  if (!user.roles.includes('admin')) throw new HttpError(403, 'Forbidden');
  return user;
}
function validMutation(req: NextRequest) {
  return req.headers.get('sec-fetch-site') !== 'cross-site' && req.headers.get('content-type')?.split(';')[0] === 'application/json';
}
function failure(error: unknown) {
  if (error instanceof HttpError) return reply({ error: 'دسترسی مجاز نیست.' }, error.status);
  if (error instanceof z.ZodError) return reply({ error: 'اطلاعات واردشده معتبر نیست.' }, 400);
  if (error instanceof Error && error.message === 'SHIPPING_REFUND_POLICY')
    return reply({ error: 'مبلغ ارسال با سیاست ثبت‌شده این سفارش سازگار نیست.' }, 409);
  if (error instanceof Error && error.message === 'GIFT_RETURN_REQUIRED')
    return reply({ error: 'پیش از بازپرداخت کامل، تحویل همه هدایای فیزیکی به انبار را ثبت کنید.' }, 409);
  if (error instanceof Error && error.message === 'REFUND_RECEIPT_REQUIRED')
    return reply({ error: 'مبلغ از ارزش اقلام تحویل‌شده به انبار بیشتر است. سهم هر قلم را بررسی کنید.' }, 409);
  return reply({ error: 'درخواست انجام نشد. وضعیت سفارش و تنظیمات زیبال را بررسی کنید.' }, 409);
}
export async function GET(req: NextRequest) {
  try {
    await admin(req);
    const mongo = await connectMongoose();
    const db = mongo.connection.db!;
    const invoiceId = req.nextUrl.searchParams.get('invoiceId');
    if (invoiceId) {
      const pool = req.nextUrl.searchParams.get('pool');
      return reply({ preview: await previewZibalRefund(db, objectId.parse(invoiceId),
        pool ? z.string().regex(/^[a-z][a-z0-9_-]{0,70}$/).parse(pool) : undefined) });
    }
    const [config, rows] = await Promise.all([
      readZibalRefundConfig(db),
      db.collection('refunds').find({ gateway: 'zibal', 'meta.zibal': { $exists: true } }, {
        projection: { invoiceId: 1, amount: 1, status: 1, requestedAt: 1, 'meta.zibal.phase': 1, 'meta.zibal.pool': 1 },
      }).sort({ requestedAt: -1 }).limit(100).toArray(),
    ]);
    return reply({ config, rows });
  } catch (error) { return failure(error); }
}
export async function PUT(req: NextRequest) {
  try {
    const user = await admin(req);
    if (!validMutation(req)) return reply({ error: 'درخواست نامعتبر است.' }, 403);
    const mongo = await connectMongoose();
    const config = await saveZibalRefundConfig(mongo.connection.db!, await req.json(), String(user._id));
    await logAudit({ action: 'update', entity: 'zibal_refund_config', actor: actorFromUser(user),
      ...requestContext(req), metadata: { enabled: config.enabled, tokenConfigured: config.tokenConfigured } });
    return reply({ config });
  } catch (error) { return failure(error); }
}
export async function POST(req: NextRequest) {
  try {
    const user = await admin(req);
    if (!validMutation(req)) return reply({ error: 'درخواست نامعتبر است.' }, 403);
    const body = command.parse(await req.json());
    const mongo = await connectMongoose();
    const client = mongo.connection.getClient();
    const result = body.action === 'request'
      ? await requestZibalRefund(client, { ...body, actor: String(user._id) })
      : body.action === 'reconcile' ? await reconcileZibalRefund(client, body.id)
      : await resolveUnsentZibalRefund(client, body.id, String(user._id), body.evidence);
    await logAudit({ action: 'other', entity: 'zibal_refund', entityId: result.id, actor: actorFromUser(user),
      ...requestContext(req), metadata: { action: body.action, phase: result.phase } });
    return reply({ result });
  } catch (error) { return failure(error); }
}
