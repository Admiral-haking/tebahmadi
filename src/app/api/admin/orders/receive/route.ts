import { NextRequest } from 'next/server';
import { z } from 'zod';
import { HttpError, requirePermission } from '@/lib/auth';
import { connectMongoose } from '@/lib/mongoose';
import { receiveRegularLine } from '@/campaigns/returns';
import { actorFromUser, logAudit, requestContext } from '@/observability/audit-log';

const input = z.strictObject({
  order: z.string().regex(/^[a-f0-9]{24}$/),
  index: z.int().nonnegative(),
  target: z.number().positive(),
});
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function POST(req: NextRequest) {
  try {
    const user = await requirePermission(req, 'orders:write');
    if (!user.roles.some(role => role === 'admin' || role === 'manager') ||
      req.headers.get('sec-fetch-site') === 'cross-site' ||
      req.headers.get('content-type')?.split(';')[0] !== 'application/json')
      return reply({ error: 'دسترسی مجاز نیست.' }, 403);
    const body = input.parse(await req.json());
    const mongo = await connectMongoose();
    const result = await receiveRegularLine(mongo.connection.getClient(), body.order, body.index, body.target, String(user._id));
    await logAudit({ action: 'other', entity: 'invoice_warehouse_receipt', entityId: body.order,
      actor: actorFromUser(user), ...requestContext(req), metadata: { index: body.index, target: body.target } });
    return reply({ result });
  } catch (error) {
    if (error instanceof HttpError) return reply({ error: 'دسترسی مجاز نیست.' }, error.status);
    if (error instanceof z.ZodError || (error instanceof Error && error.message === 'INVALID_RETURN'))
      return reply({ error: 'مقدار مرجوعی معتبر نیست.' }, 400);
    return reply({ error: 'وضعیت سفارش یا موجودی نیازمند بررسی است.' }, 409);
  }
}
