import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { normalizeAssistantAiPlan, type AssistantAiPlanKind } from '@/assistant-ops/ai-plan';
import { assistantOperationSchema } from '@/assistant-ops/contracts';
import { requireAssistantAdmin } from '@/assistant-ops/admin-auth';
import { createAssistantPlan, ensureAssistantIndexes } from '@/assistant-ops/store';
import { containsSensitivePromptData, containsSensitiveStructuredData } from '@/assistant-ops/security';
import { connectMongoose } from '@/lib/mongoose';
import { guardPublicWrite } from '@/lib/public-write-guard';
import ProductModel from '@/catalog/models/Product';
import ProductTypeModel from '@/catalog/models/ProductType';
import { buildProductValidator } from '@/catalog/validation/productZod';
import { readVersion } from '@/campaigns/store';
import { getAiProviderAsync, resolveAiProvider } from '@/utils/ai-provider';
import { chatCompletionWithRetry } from '@/utils/ai-proxy';
import { AssistantRequestBodyError, readAssistantJsonBody } from '@/assistant-ops/request-body';

export const runtime = 'nodejs';

const requestSchema = z.strictObject({
  kind: z.enum(['campaign', 'product.create', 'product.update']),
  prompt: z.string().trim().min(8).max(6_000),
  productTypeId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  productId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
});

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

function productPayloadFromDocument(product: Awaited<ReturnType<typeof ProductModel.findById>> & object) {
  const record = product as unknown as Record<string, any>;
  return {
    productTypeId: String(record.productTypeId), title: record.title, slug: record.slug,
    description: record.description, brand: record.brand, seoTitle: record.seoTitle,
    seoDescription: record.seoDescription, attributeValues: record.attributeValues ?? [],
    variants: (record.variants ?? []).map((variant: Record<string, any>) => ({
      sku: variant.sku, attributeValues: variant.attributeValues ?? [], price: variant.price,
      offer: variant.offer, inventory: variant.inventory, minimumOrderQuantity: variant.minimumOrderQuantity,
      maximumOrderQuantity: variant.maximumOrderQuantity, mediaIds: (variant.mediaIds ?? []).map(String),
      barcode: variant.barcode, active: variant.active,
    })),
    categories: (record.categories ?? []).map(String), status: record.status,
    showInCart: Boolean(record.showInCart),
  };
}

export async function POST(request: NextRequest) {
  const limited = guardPublicWrite(request, 'assistant-ai-plan', 8);
  if (limited) return limited;
  try {
    const user = await requireAssistantAdmin(request);
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return reply({ error: 'درخواست نامعتبر است.' }, 415);
    const input = requestSchema.parse(await readAssistantJsonBody(request, 10_000));
    if (containsSensitivePromptData(input.prompt)) return reply({ error: 'شماره، ایمیل یا کد ملی را در توضیح وارد نکنید.' }, 400);
    const permission = input.kind === 'campaign' ? 'promotions:write' : 'products:write';
    const { requirePermission } = await import('@/lib/auth');
    await requirePermission(request, permission);

    const provider = await getAiProviderAsync();
    if (!resolveAiProvider(provider).apiKey) return reply({ error: 'کلید سرویس هوش مصنوعی در تنظیمات فعال نیست.' }, 503);

    let typeId = input.productTypeId;
    let existingStatus: 'draft' | 'active' | 'archived' | undefined;
    let expectedProductUpdatedAt: string | undefined;
    let productContext = '';
    let sensitiveProductContext: unknown;
    if (input.kind !== 'campaign') {
      if (input.kind === 'product.create' && !typeId) return reply({ error: 'نوع محصول را انتخاب کنید.' }, 400);
      if (input.kind === 'product.update') {
        if (!input.productId) return reply({ error: 'محصول برای ویرایش انتخاب نشده است.' }, 400);
        const existing = await ProductModel.findById(input.productId).lean();
        if (!existing) return reply({ error: 'محصول انتخاب‌شده پیدا نشد.' }, 404);
        typeId = String(existing.productTypeId);
        existingStatus = existing.status;
        const existingUpdatedAt = existing.updatedAt instanceof Date ? existing.updatedAt : new Date(existing.updatedAt);
        if (!Number.isFinite(existingUpdatedAt.getTime())) return reply({ error: 'نسخهٔ فعلی محصول خوانده نشد؛ دوباره تلاش کنید.' }, 409);
        expectedProductUpdatedAt = existingUpdatedAt.toISOString();
        const currentProduct = productPayloadFromDocument(existing);
        productContext = `\nمحصول فعلی برای حفظ فیلدهای تغییرنکرده:\n${JSON.stringify(currentProduct)}`;
        sensitiveProductContext = currentProduct;
      }
      const productType = await ProductTypeModel.findById(typeId).lean();
      if (!productType) return reply({ error: 'نوع محصول پیدا نشد.' }, 404);
      const attributes = productType.attributes ?? [];
      productContext += `\nشناسه نوع محصول: ${String(productType._id)}\nمشخصات قابل استفاده: ${JSON.stringify(attributes)}`;
      if (containsSensitiveStructuredData({ product: sensitiveProductContext, productTypeId: String(productType._id), attributes })) {
        return reply({ error: 'متن محصول انتخاب‌شده اطلاعات تماس دارد؛ برای جلوگیری از ارسال آن به مدل، ویرایش هوشمند غیرفعال شد.' }, 422);
      }
    }

    const kind = input.kind as AssistantAiPlanKind;
    const system = kind === 'campaign'
      ? 'تو دستیار ساخت پیش‌نویس جشنواره فروشگاه فارسی هستی. فقط JSON معتبر با کلیدهای summaryFa,warningsFa,data برگردان. data باید یک تعریف کامل جشنواره مطابق schema شامل schema,slug,title,headline,start,end,prices,freight,groups,scenarios باشد. هیچ فیلدی را حدس نزن که کاربر نگفته؛ ابهام‌ها را در warningsFa بگو. هرگز جشنواره را منتشر یا فعال نکن. متن فارسی باشد. شماره تلفن، ایمیل یا کد ملی تولید نکن.'
      : 'تو دستیار کاتالوگ فروشگاه فارسی هستی. فقط JSON معتبر با کلیدهای summaryFa,warningsFa,payload برگردان. payload باید فیلدهای کامل محصول مطابق نوع انتخابی داشته باشد: title,slug,description,brand,attributeValues,variants,categories,status,showInCart. برای هر variant مقدار sku,attributeValues,price,inventory,active را بنویس. برای ایجاد محصول status را draft بگذار. در ویرایش، اطلاعاتی که نباید تغییر کند از محصول پایه حفظ شود. هیچ اتصال marketplace یا فایل آپلودی ایجاد نکن. متن فارسی باشد و اطلاعات مشتری نساز.';
    const userText = `نوع طرح: ${kind}\nتوضیح مدیر:\n${input.prompt}${productContext}`;
    const response = await chatCompletionWithRetry({
      messages: [{ role: 'system', content: system }, { role: 'user', content: userText }],
      temperature: 0.1, max_tokens: 7_000, response_format: { type: 'json_object' },
    }, { provider, retries: 1, retryDelay: 800 });
    const content = response.data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || content.length > 80_000) return reply({ error: 'پاسخ مدل برای ساخت طرح معتبر نبود.' }, 502);

    let expected = 0;
    let modelValue: unknown;
    try { modelValue = JSON.parse(content); }
    catch { return reply({ error: 'پاسخ مدل JSON معتبر نبود؛ توضیح را کوتاه‌تر و روشن‌تر کنید.' }, 422); }
    if (kind === 'campaign') {
      const data = (modelValue as { data?: { slug?: string } })?.data;
      if (data?.slug) expected = (await readVersion(data.slug))?.version ?? 0;
    }
    let normalized;
    try {
      normalized = normalizeAssistantAiPlan(kind, modelValue, { expected, productTypeId: typeId,
        productId: input.productId, existingStatus, expectedUpdatedAt: expectedProductUpdatedAt });
      if (normalized.operation.type === 'product.create' || normalized.operation.type === 'product.update') {
        const operation = normalized.operation;
        const productType = await ProductTypeModel.findById(typeId).exec();
        if (!productType) return reply({ error: 'نوع محصول دیگر در دسترس نیست.' }, 409);
        const validator = buildProductValidator(productType);
        validator.productSchema.parse(operation.payload);
      }
    } catch (error) {
      return reply({ error: error instanceof Error && error.message === 'sensitive_ai_output'
        ? 'پاسخ مدل شامل اطلاعات حساس بود و برای امنیت ذخیره نشد.'
        : 'پیش‌نویس با قواعد نوع محصول یا جشنواره سازگار نیست؛ جزئیات را در فرم همان بخش تکمیل کنید.' }, 422);
    }

    const mongo = await connectMongoose();
    await (await import('@/assistant-ops/store')).ensureAssistantIndexes(mongo.connection.db!);
    const operation = assistantOperationSchema.parse(normalized.operation);
    const plan = await (await import('@/assistant-ops/store')).createAssistantPlan(mongo.connection.db!, {
      ownerId: String(user._id), source: 'panel', operation, summaryFa: normalized.summaryFa,
      warningsFa: [...normalized.warningsFa, ...(kind === 'product.create' ? ['محصول به‌صورت پیش‌نویس ساخته خواهد شد.'] : []),
        ...(kind === 'campaign' ? ['این طرح فقط نسخهٔ جشنواره را ذخیره می‌کند؛ انتشار و فعال‌سازی پرداخت جداگانه و با تنظیم مالی تأیید می‌شود.'] : [])],
    });
    return reply({ plan: { id: plan._id, summaryFa: plan.summaryFa, warningsFa: plan.warningsFa,
      operation: plan.operation, status: plan.status, expiresAt: plan.expiresAt } }, 201);
  } catch (error) {
    if (error instanceof AssistantRequestBodyError) return reply({ error: error.status === 413 ? 'درخواست بیش از اندازه بزرگ است.' : 'JSON درخواست معتبر نیست.' }, error.status);
    if (error instanceof z.ZodError) return reply({ error: 'ورودی طرح کامل یا معتبر نیست.' }, 400);
    const status = error instanceof Error && 'status' in error ? Number((error as Error & { status: number }).status) : 500;
    return reply({ error: status === 403 ? 'اجازهٔ دسترسی ندارید.' : 'ساخت پیش‌نویس ممکن نشد.' }, status);
  }
}
