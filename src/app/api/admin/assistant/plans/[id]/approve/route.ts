import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assistantOperationSchema } from '@/assistant-ops/contracts';
import { requireAssistantAdmin } from '@/assistant-ops/admin-auth';
import { assistantOperationPermissions, assistantOperationScopes } from '@/assistant-ops/operations-core';
import { executeAssistantOperation } from '@/assistant-ops/operations';
import { hasAssistantScopes, isAssistantTokenActive } from '@/assistant-ops/security';
import { ensureAssistantIndexes, finishAssistantPlan, getAssistantPlan,
  getAssistantTokenById, claimAssistantPlan, rejectAssistantPlan } from '@/assistant-ops/store';
import { connectMongoose } from '@/lib/mongoose';
import { guardPublicWrite } from '@/lib/public-write-guard';
import { hasPermission } from '@/lib/auth';
import { actorFromUser, logAuditLater, requestContext } from '@/observability/audit-log';
import { AssistantRequestBodyError, readAssistantJsonBody } from '@/assistant-ops/request-body';

type Context = { params: Promise<{ id: string }> };
const decisionSchema = z.strictObject({ decision: z.enum(['approve', 'reject']) });

export async function POST(request: NextRequest, context: Context) {
  const limited = guardPublicWrite(request, 'assistant-plan-approval', 24);
  if (limited) return limited;
  try {
    const user = await requireAssistantAdmin(request);
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
      return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 415 });
    }
    const { decision } = decisionSchema.parse(await readAssistantJsonBody(request, 2_000));
    const { id } = z.strictObject({ id: z.string().uuid() }).parse(await context.params);
    const mongo = await connectMongoose();
    const db = mongo.connection.db!;
    await ensureAssistantIndexes(db);
    const current = await getAssistantPlan(db, id);
    if (!current || current.ownerId !== String(user._id)) {
      return NextResponse.json({ error: 'طرح پیدا نشد یا متعلق به این مدیر نیست.' }, { status: 404 });
    }

    if (decision === 'reject') {
      const rejected = await rejectAssistantPlan(db, id, String(user._id));
      if (!rejected) return NextResponse.json({ error: 'طرح منقضی یا قبلاً بررسی شده است.' }, { status: 409 });
      logAuditLater({ action: 'update', entity: 'assistantPlan', entityId: id,
        summary: 'رد طرح دستیار', actor: actorFromUser(user), ...requestContext(request) });
      return NextResponse.json({ ok: true, status: 'rejected' }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    const operation = assistantOperationSchema.parse(current.operation);
    const permissions = assistantOperationPermissions(operation);
    if (!permissions.every((permission) => hasPermission(user, permission))) {
      return NextResponse.json({ error: 'مجوز لازم برای اجرای این تغییر فعال نیست.' }, { status: 403 });
    }
    let tokenRecord = null;
    if (current.source === 'codex') {
      if (!current.tokenId) return NextResponse.json({ error: 'اتصال سازندهٔ طرح پیدا نشد.' }, { status: 409 });
      tokenRecord = await getAssistantTokenById(db, current.tokenId, current.ownerId);
      if (!tokenRecord || !isAssistantTokenActive(tokenRecord as { expiresAt: Date; revokedAt: Date | null }) ||
          !hasAssistantScopes(tokenRecord.scopes ?? [], assistantOperationScopes(operation))) {
        return NextResponse.json({ error: 'اتصال Codex لغو، منقضی یا فاقد دسترسی لازم است.' }, { status: 403 });
      }
    }

    const claimed = await claimAssistantPlan(db, id, String(user._id));
    if (!claimed) return NextResponse.json({ error: 'طرح منقضی یا قبلاً بررسی شده است.' }, { status: 409 });
    if (claimed.source === 'codex') {
      const activeAfterClaim = claimed.tokenId
        ? await getAssistantTokenById(db, claimed.tokenId, claimed.ownerId)
        : null;
      if (!activeAfterClaim || !isAssistantTokenActive(activeAfterClaim as { expiresAt: Date; revokedAt: Date | null })) {
        await finishAssistantPlan(db, id, 'failed', 'اتصال Codex پیش از اجرا لغو یا منقضی شد.');
        return NextResponse.json({ error: 'اتصال Codex پیش از اجرا لغو یا منقضی شد.' }, { status: 403 });
      }
    }

    const outcome = await executeAssistantOperation(request, operation);
    await finishAssistantPlan(db, id, outcome.ok ? 'approved' : 'failed', outcome.summaryFa);
    logAuditLater({ action: 'update', entity: 'assistantPlan', entityId: id,
      summary: outcome.ok ? 'اجرای طرح دستیار' : 'اجرای ناموفق طرح دستیار', actor: actorFromUser(user),
      metadata: { operationType: operation.type, source: current.source }, ...requestContext(request) });
    return NextResponse.json({ ok: outcome.ok, status: outcome.ok ? 'approved' : 'failed',
      summaryFa: outcome.summaryFa }, { status: outcome.ok ? 200 : 502, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof AssistantRequestBodyError) return NextResponse.json({ error: error.status === 413 ? 'درخواست بیش از اندازه بزرگ است.' : 'JSON درخواست معتبر نیست.' }, { status: error.status });
    if (error instanceof z.ZodError) return NextResponse.json({ error: 'ساختار تصمیم معتبر نیست.' }, { status: 400 });
    const status = error instanceof Error && 'status' in error ? Number((error as Error & { status: number }).status) : 500;
    return NextResponse.json({ error: status === 403 ? 'اجازهٔ دسترسی ندارید.' : 'اجرای طرح ممکن نشد.' }, { status });
  }
}
