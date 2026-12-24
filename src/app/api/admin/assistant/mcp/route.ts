import { NextRequest, NextResponse } from 'next/server';
import { Types } from 'mongoose';
import { z } from 'zod';
import { assistantMcpActionSchema } from '@/assistant-ops/contracts';
import { assistantActionPermissions, assistantActionScopes, assistantOperationPermissions, assistantOperationScopes } from '@/assistant-ops/operations-core';
import { bindAssistantAddressSnapshot, executeAssistantReadAction } from '@/assistant-ops/operations';
import { containsSensitiveStructuredData, hasAssistantScopes, isAssistantTokenActive } from '@/assistant-ops/security';
import { createAssistantPlan, ensureAssistantIndexes, findAssistantToken, getAssistantPlan, touchAssistantToken } from '@/assistant-ops/store';
import { publicAssistantPlanStatus } from '@/assistant-ops/store-core';
import { connectMongoose } from '@/lib/mongoose';
import { guardPublicWrite } from '@/lib/public-write-guard';
import { hasPermission } from '@/lib/auth';
import UserModel from '@/models/User';
import { AssistantRequestBodyError, readAssistantJsonBody } from '@/assistant-ops/request-body';

export const runtime = 'nodejs';

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

function bearer(request: NextRequest): string | null {
  const raw = request.headers.get('authorization') ?? '';
  const match = /^Bearer (ta_[A-Za-z0-9_-]{40,50})$/.exec(raw);
  return match?.[1] ?? null;
}

function permissionsForAction(action: z.infer<typeof assistantMcpActionSchema>) {
  if (action.action !== 'plans.status') return assistantActionPermissions(action);
  return [];
}

export async function POST(request: NextRequest) {
  const limited = guardPublicWrite(request, 'assistant-mcp', 120);
  if (limited) return limited;
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return reply({ error: 'درخواست نامعتبر است.' }, 415);
  const rawToken = bearer(request);
  if (!rawToken) return reply({ error: 'توکن اتصال معتبر نیست.' }, 401);
  try {
    const action = assistantMcpActionSchema.parse(await readAssistantJsonBody(request, 64_000));
    if (containsSensitiveStructuredData(action)) return reply({ error: 'اطلاعات حساس در درخواست پذیرفته نمی‌شود.' }, 400);
    const mongo = await connectMongoose();
    const db = mongo.connection.db!;
    await ensureAssistantIndexes(db);
    const token = await findAssistantToken(db, rawToken);
    if (!token || !isAssistantTokenActive(token)) return reply({ error: 'توکن اتصال لغو شده یا منقضی است.' }, 401);
    if (!Types.ObjectId.isValid(token.ownerId)) return reply({ error: 'مالک اتصال معتبر نیست.' }, 401);
    const user = await UserModel.findById(new Types.ObjectId(token.ownerId)).exec();
    if (!user || !user.roles?.includes('admin')) return reply({ error: 'دسترسی مدیر این اتصال دیگر فعال نیست.' }, 403);

    if (action.action === 'plans.status') {
      const plan = await getAssistantPlan(db, action.planId);
      if (!plan || plan.ownerId !== token.ownerId || plan.tokenId !== token._id) return reply({ error: 'طرح پیدا نشد یا این اتصال به آن دسترسی ندارد.' }, 404);
      const scopes = assistantOperationScopes(plan.operation);
      const permissions = assistantOperationPermissions(plan.operation);
      if (!hasAssistantScopes(token.scopes, scopes) || !permissions.every((permission) => hasPermission(user, permission))) {
        return reply({ error: 'دسترسی این اتصال به طرح برداشته شده است.' }, 403);
      }
      await touchAssistantToken(db, token._id);
      return reply({ plan: publicAssistantPlanStatus(plan) });
    }

    const requiredScopes = assistantActionScopes(action);
    const requiredPermissions = permissionsForAction(action);
    if (!hasAssistantScopes(token.scopes, requiredScopes) || !requiredPermissions.every((permission) => hasPermission(user, permission))) {
      return reply({ error: 'دسترسی این اتصال کافی نیست.' }, 403);
    }
    await touchAssistantToken(db, token._id);

    if (action.action === 'plans.create') {
      const operation = await bindAssistantAddressSnapshot(action.operation);
      const plan = await createAssistantPlan(db, {
        ownerId: token.ownerId,
        source: 'codex',
        tokenId: token._id,
        summaryFa: action.summaryFa,
        operation,
      });
      return reply({ plan: { id: plan._id, summaryFa: plan.summaryFa, status: plan.status,
        expiresAt: plan.expiresAt, approvalPath: `/admin/assistant?plan=${encodeURIComponent(plan._id)}` } }, 201);
    }
    const result = await executeAssistantReadAction(action);
    if (containsSensitiveStructuredData(result)) {
      return reply({ error: 'نتیجه شامل اطلاعات حساس است؛ جزئیات را فقط در پنل مدیر بررسی کنید.' }, 422);
    }
    return reply(result);
  } catch (error) {
    if (error instanceof AssistantRequestBodyError) return reply({ error: error.status === 413 ? 'درخواست بیش از اندازه بزرگ است.' : 'JSON درخواست معتبر نیست.' }, error.status);
    if (error instanceof z.ZodError) return reply({ error: 'ساختار فرمان معتبر نیست.' }, 400);
    if (error instanceof Error && error.message === 'assistant_address_snapshot_invalid') return reply({ error: 'اطلاعات گیرندهٔ فاکتور کامل یا معتبر نیست؛ ابتدا مشخصات ارسال را اصلاح کنید.' }, 409);
    if (error instanceof Error && error.message === 'tapin_snapshot_secret_missing') return reply({ error: 'تنظیم امنیتی برای ساخت طرح ارسال در دسترس نیست.' }, 503);
    return reply({ error: 'اجرای فرمان دستیار ممکن نشد؛ وضعیت را در پنل بررسی کنید.' }, 500);
  }
}
