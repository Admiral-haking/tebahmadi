import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAssistantAdmin } from '@/assistant-ops/admin-auth';
import { assistantOperationSchema } from '@/assistant-ops/contracts';
import { publicAssistantPlanStatus } from '@/assistant-ops/store-core';
import { assistantOperationPermissions } from '@/assistant-ops/operations-core';
import { bindAssistantAddressSnapshot } from '@/assistant-ops/operations';
import { createAssistantPlan, ensureAssistantIndexes, listAssistantPlans } from '@/assistant-ops/store';
import { connectMongoose } from '@/lib/mongoose';
import { guardPublicWrite } from '@/lib/public-write-guard';
import { hasPermission } from '@/lib/auth';
import { AssistantRequestBodyError, readAssistantJsonBody } from '@/assistant-ops/request-body';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const user = await requireAssistantAdmin(request);
    const mongo = await connectMongoose();
    await ensureAssistantIndexes(mongo.connection.db!);
    const plans = await listAssistantPlans(mongo.connection.db!, String(user._id), 40);
    return NextResponse.json({ plans: plans.map((plan) => ({ ...publicAssistantPlanStatus(plan), source: plan.source,
      operation: plan.operation })) },
      { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    const status = error instanceof Error && 'status' in error ? Number((error as Error & { status: number }).status) : 500;
    return NextResponse.json({ error: status === 403 ? 'اجازهٔ دسترسی ندارید.' : 'دریافت صف تأیید ممکن نشد.' }, { status });
  }
}

const createPlanSchema = z.strictObject({
  summaryFa: z.string().trim().min(4).max(500),
  warningsFa: z.array(z.string().trim().min(1).max(240)).max(12).optional(),
  operation: assistantOperationSchema,
});

export async function POST(request: NextRequest) {
  const limited = guardPublicWrite(request, 'assistant-plan-create', 30);
  if (limited) return limited;
  try {
    const user = await requireAssistantAdmin(request);
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
      return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 415 });
    }
    const input = createPlanSchema.parse(await readAssistantJsonBody(request, 64_000));
    const operation = await bindAssistantAddressSnapshot(input.operation);
    const permissions = assistantOperationPermissions(operation);
    if (!permissions.every((permission) => hasPermission(user, permission))) {
      return NextResponse.json({ error: 'مجوز لازم برای این عملیات فعال نیست.' }, { status: 403 });
    }
    const mongo = await connectMongoose();
    await ensureAssistantIndexes(mongo.connection.db!);
    const plan = await createAssistantPlan(mongo.connection.db!, {
      ownerId: String(user._id), source: 'panel', operation,
      summaryFa: input.summaryFa,
      warningsFa: [...(input.warningsFa ?? []), ...(operation.type === 'tapin.register' || operation.type === 'tapin.edit'
        ? ['نشانی سفارش با نسخهٔ زمان ساخت طرح سنجیده می‌شود؛ اگر تغییر کرده باشد، اجرا متوقف خواهد شد.'] : [])],
    });
    return NextResponse.json({ plan: { id: plan._id, summaryFa: plan.summaryFa,
      warningsFa: plan.warningsFa, operation: plan.operation, status: plan.status, expiresAt: plan.expiresAt } },
      { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof AssistantRequestBodyError) return NextResponse.json({ error: error.status === 413 ? 'درخواست بیش از اندازه بزرگ است.' : 'JSON درخواست معتبر نیست.' }, { status: error.status });
    if (error instanceof z.ZodError) return NextResponse.json({ error: 'اطلاعات طرح معتبر نیست.' }, { status: 400 });
    if (error instanceof Error && error.message === 'assistant_address_snapshot_invalid') return NextResponse.json({ error: 'اطلاعات گیرندهٔ فاکتور کامل یا معتبر نیست؛ ابتدا مشخصات ارسال را اصلاح کنید.' }, { status: 409 });
    if (error instanceof Error && error.message === 'tapin_snapshot_secret_missing') return NextResponse.json({ error: 'تنظیم امنیتی برای ساخت طرح ارسال در دسترس نیست.' }, { status: 503 });
    const status = error instanceof Error && 'status' in error ? Number((error as Error & { status: number }).status) : 500;
    return NextResponse.json({ error: status === 403 ? 'اجازهٔ دسترسی ندارید.' : 'ساخت طرح ممکن نشد.' }, { status });
  }
}
