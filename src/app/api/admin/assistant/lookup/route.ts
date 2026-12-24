import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assistantMcpActionSchema } from '@/assistant-ops/contracts';
import { requireAssistantAdmin } from '@/assistant-ops/admin-auth';
import { assistantActionPermissions } from '@/assistant-ops/operations-core';
import { executeAssistantReadAction } from '@/assistant-ops/operations';
import { containsSensitiveStructuredData } from '@/assistant-ops/security';
import { guardPublicWrite } from '@/lib/public-write-guard';
import { AssistantRequestBodyError, readAssistantJsonBody } from '@/assistant-ops/request-body';
import { hasPermission } from '@/lib/auth';

export async function POST(request: NextRequest) {
  const limited = guardPublicWrite(request, 'assistant-lookup', 60);
  if (limited) return limited;
  try {
    const user = await requireAssistantAdmin(request);
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
      return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 415 });
    }
    const action = assistantMcpActionSchema.parse(await readAssistantJsonBody(request, 16_000));
    if (action.action === 'plans.create' || action.action === 'plans.status') {
      return NextResponse.json({ error: 'این درخواست از مسیر جست‌وجو پشتیبانی نمی‌شود.' }, { status: 400 });
    }
    if (containsSensitiveStructuredData(action)) {
      return NextResponse.json({ error: 'اطلاعات تماس را برای جست‌وجو وارد نکنید.' }, { status: 400 });
    }
    const permissions = assistantActionPermissions(action);
    if (!permissions.every((permission) => hasPermission(user, permission))) {
      return NextResponse.json({ error: 'مجوز لازم برای جست‌وجو فعال نیست.' }, { status: 403 });
    }
    const result = await executeAssistantReadAction(action);
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof AssistantRequestBodyError) return NextResponse.json({ error: error.status === 413 ? 'درخواست بیش از اندازه بزرگ است.' : 'JSON درخواست معتبر نیست.' }, { status: error.status });
    if (error instanceof z.ZodError) return NextResponse.json({ error: 'ساختار جست‌وجو معتبر نیست.' }, { status: 400 });
    const status = error instanceof Error && 'status' in error ? Number((error as Error & { status: number }).status) : 500;
    return NextResponse.json({ error: status === 403 ? 'اجازهٔ دسترسی ندارید.' : 'جست‌وجو انجام نشد.' }, { status });
  }
}
