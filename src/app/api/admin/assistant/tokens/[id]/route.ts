import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAssistantAdmin } from '@/assistant-ops/admin-auth';
import { ensureAssistantIndexes, revokeAssistantToken } from '@/assistant-ops/store';
import { connectMongoose } from '@/lib/mongoose';
import { guardPublicWrite } from '@/lib/public-write-guard';
import { actorFromUser, logAuditLater, requestContext } from '@/observability/audit-log';

type Context = { params: Promise<{ id: string }> };

export async function DELETE(request: NextRequest, context: Context) {
  const limited = guardPublicWrite(request, 'assistant-token-revoke', 20);
  if (limited) return limited;
  try {
    const user = await requireAssistantAdmin(request);
    const { id } = z.strictObject({ id: z.string().uuid() }).parse(await context.params);
    const mongo = await connectMongoose();
    await ensureAssistantIndexes(mongo.connection.db!);
    const revoked = await revokeAssistantToken(mongo.connection.db!, String(user._id), id);
    if (!revoked) return NextResponse.json({ error: 'اتصال فعال متعلق به این مدیر پیدا نشد.' }, { status: 404 });
    logAuditLater({ action: 'delete', entity: 'assistantMcpToken', entityId: id,
      summary: 'لغو توکن دستیار Codex', actor: actorFromUser(user), ...requestContext(request) });
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: 'شناسه معتبر نیست.' }, { status: 400 });
    const status = error instanceof Error && 'status' in error ? Number((error as Error & { status: number }).status) : 500;
    return NextResponse.json({ error: status === 403 ? 'اجازهٔ دسترسی ندارید.' : 'لغو اتصال ممکن نشد.' }, { status });
  }
}
