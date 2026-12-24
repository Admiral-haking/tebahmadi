import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAssistantAdmin } from '@/assistant-ops/admin-auth';
import { publicAssistantToken } from '@/assistant-ops/store-core';
import { ensureAssistantIndexes, issueAssistantToken, listAssistantTokens } from '@/assistant-ops/store';
import { connectMongoose } from '@/lib/mongoose';
import { guardPublicWrite } from '@/lib/public-write-guard';
import { actorFromUser, logAuditLater, requestContext } from '@/observability/audit-log';
import { AssistantRequestBodyError, readAssistantJsonBody } from '@/assistant-ops/request-body';

const tokenIssueSchema = z.strictObject({
  name: z.string().trim().min(2).max(48),
  scopes: z.array(z.string()).min(1).max(6),
  expiresInDays: z.number().int().min(1).max(90),
});

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireAssistantAdmin(request);
    const mongo = await connectMongoose();
    await ensureAssistantIndexes(mongo.connection.db!);
    const records = await listAssistantTokens(mongo.connection.db!, String(user._id));
    return reply({ tokens: records.map(publicAssistantToken) });
  } catch (error) {
    return reply({ error: error instanceof Error && 'status' in error ? 'اجازهٔ دسترسی ندارید.' : 'دریافت اتصال‌ها ممکن نشد.' },
      error instanceof Error && 'status' in error ? Number((error as Error & { status: number }).status) : 500);
  }
}

export async function POST(request: NextRequest) {
  const limited = guardPublicWrite(request, 'assistant-token-issue', 10);
  if (limited) return limited;
  try {
    const user = await requireAssistantAdmin(request);
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return reply({ error: 'درخواست نامعتبر است.' }, 415);
    const input = tokenIssueSchema.parse(await readAssistantJsonBody(request, 8_000));
    const mongo = await connectMongoose();
    await ensureAssistantIndexes(mongo.connection.db!);
    const issued = await issueAssistantToken(mongo.connection.db!, String(user._id), input);
    logAuditLater({ action: 'create', entity: 'assistantMcpToken', entityId: issued.record._id,
      entityLabel: input.name, summary: 'صدور توکن اتصال دستیار Codex', actor: actorFromUser(user),
      changes: [{ field: 'scopes', after: input.scopes }, { field: 'expiresInDays', after: input.expiresInDays }],
      ...requestContext(request) });
    return reply({ token: issued.token, record: publicAssistantToken(issued.record), shownOnce: true }, 201);
  } catch (error) {
    if (error instanceof AssistantRequestBodyError) return reply({ error: error.status === 413 ? 'درخواست بیش از اندازه بزرگ است.' : 'JSON درخواست معتبر نیست.' }, error.status);
    if (error instanceof z.ZodError) return reply({ error: 'اطلاعات توکن معتبر نیست.' }, 400);
    const status = error instanceof Error && 'status' in error ? Number((error as Error & { status: number }).status) : 500;
    return reply({ error: error instanceof Error && error.message === 'assistant_token_limit'
      ? 'حداکثر ۱۲ اتصال فعال مجاز است.' : 'ساخت اتصال دستیار ممکن نشد.' }, status);
  }
}
