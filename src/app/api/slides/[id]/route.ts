import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectMongoose } from '@/lib/mongoose';
import { requirePermission } from '@/lib/auth';
import { deleteSlide, updateSlide } from '@/content/services/slideService';
import { slideUpdateSchema } from '@/content/validation/slideSchema';
import { zObjectIdString } from '@/lib/z';

const paramsSchema = z.object({ id: zObjectIdString });

type RouteContext = { params: Promise<{ id: string }> };

export async function PUT(request: NextRequest, context: RouteContext) {
  await connectMongoose();
  await requirePermission(request, 'catalog:publish');
  const parsed = paramsSchema.safeParse(await context.params);
  if (!parsed.success) return NextResponse.json({ error: 'invalid_id' }, { status: 400 });
  const body = await request.json().catch(() => null);
  const input = slideUpdateSchema.safeParse(body);
  if (!input.success) return NextResponse.json({ error: input.error.flatten() }, { status: 400 });
  const slide = await updateSlide(parsed.data.id, input.data);
  if (!slide) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  return NextResponse.json({ data: slide });
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const params = await context.params;
  await connectMongoose();
  await requirePermission(request, 'catalog:publish');

  const parsed = paramsSchema.safeParse(params);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const removed = await deleteSlide(parsed.data.id);
  if (!removed) {
    return NextResponse.json({ error: 'not_found' }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}

