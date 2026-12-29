import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';

const endpointValue = process.env.TAB_AHMADI_ASSISTANT_URL;
const token = process.env.TAB_AHMADI_ASSISTANT_TOKEN;

function resolveEndpoint(value) {
  if (!value) throw new Error('TAB_AHMADI_ASSISTANT_URL is required');
  const url = new URL(value);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new Error('Assistant API must use HTTPS (HTTP is allowed only on localhost)');
  }
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/api/admin/assistant/mcp') {
    throw new Error('Assistant API URL must be the fixed /api/admin/assistant/mcp endpoint');
  }
  return url.toString();
}

if (!token || !/^ta_[A-Za-z0-9_-]{40,50}$/.test(token)) {
  throw new Error('TAB_AHMADI_ASSISTANT_TOKEN is missing or malformed');
}
const endpoint = resolveEndpoint(endpointValue);

async function callApi(action) {
  const response = await fetch(endpoint, {
    method: 'POST',
    redirect: 'error',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(action),
    signal: AbortSignal.timeout(20_000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof data.error === 'string' ? data.error : 'Assistant request failed';
    throw new Error(message);
  }
  return data;
}

function result(data) {
  return { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data };
}

function createServer() {
  const server = new McpServer({ name: 'tab-ahmadi-assistant', version: '1.0.0' }, { capabilities: { tools: {} } });
  const register = (name, description, inputSchema, action) => {
    const readOnly = !['plan_create', 'campaigns_save_plan', 'campaigns_save_definition_plan'].includes(name);
    return server.registerTool(name, {
      title: name,
      description,
      inputSchema,
      annotations: { readOnlyHint: readOnly, destructiveHint: false, idempotentHint: readOnly },
    }, async (input) => {
      try { return result(await callApi(action(input))); }
      catch (error) {
        return { isError: true, content: [{ type: 'text', text: error instanceof Error ? error.message : 'Assistant request failed' }] };
      }
    });
  };

  register('campaigns_list', 'فهرست نسخه‌های جشنواره را بخوان؛ هیچ تغییری ایجاد نمی‌کند.',
    z.object({ slug: z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/).optional() }),
    ({ slug }) => ({ action: 'campaigns.list', ...(slug ? { slug } : {}) }));
  register('campaigns_get', 'تعریف کامل آخرین نسخهٔ یک جشنواره یا نسخهٔ مشخص را برای بازبینی و ویرایش بخوان؛ هیچ چیزی ذخیره یا فعال نمی‌شود.',
    z.object({ slug: z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/), version: z.number().int().positive().optional() }),
    ({ slug, version }) => ({ action: 'campaigns.get', slug, ...(version ? { version } : {}) }));
  register('campaigns_preview', 'یک تعریف کامل جشنواره را با سبد نمونه و موجودی فعلی بررسی کن؛ پیش‌نمایش چیزی را ذخیره یا فعال نمی‌کند.',
    z.object({
      brief: z.record(z.string(), z.unknown()), version: z.number().int().nonnegative(),
      amount: z.number().int().nonnegative(), quantity: z.number().int().nonnegative(),
      budget: z.number().int().nonnegative(), shipping: z.number().int().nonnegative(),
      at: z.iso.datetime(),
    }),
    (input) => ({ action: 'campaigns.preview', ...input }));
  register('campaigns_simulate', 'تعریف کامل موتور جشنواره را با سناریوی دقیق داده‌شده شبیه‌سازی کن؛ هیچ چیزی ذخیره یا فعال نمی‌شود. موجودی نمونه را در input.stock بفرست.',
    z.object({ definition: z.record(z.string(), z.unknown()), input: z.record(z.string(), z.unknown()) }),
    ({ definition, input }) => ({ action: 'campaigns.simulate', definition, input }));
  register('campaigns_save_plan', 'تعریف جشنواره را به نسخهٔ فروشگاه تبدیل و فقط یک طرح بازبینی می‌سازد. مدیر باید پیش‌نمایش را در پنل ببیند و طرح را تأیید کند.',
    z.object({ summaryFa: z.string().trim().min(4).max(500), expected: z.number().int().nonnegative(), brief: z.record(z.string(), z.unknown()) }),
    ({ summaryFa, expected, brief }) => ({ action: 'plans.create', summaryFa, operation: { type: 'campaign.saveBrief', expected, brief } }));
  register('campaigns_save_definition_plan', 'تعریف کامل موتور جشنواره را به نسخهٔ فروشگاه تبدیل و فقط طرح بازبینی می‌سازد؛ شامل قانون‌های پیشرفته، شاخه‌ها و سناریوها. مدیر باید طرح را در پنل مرور و تأیید کند.',
    z.object({ summaryFa: z.string().trim().min(4).max(500), expected: z.number().int().nonnegative(), definition: z.record(z.string(), z.unknown()) }),
    ({ summaryFa, expected, definition }) => ({ action: 'plans.create', summaryFa,
      operation: { type: 'campaign.save', expected, data: definition } }));
  register('products_search', 'کالاها را با نام یا شناسهٔ غیرحساس جست‌وجو کن.',
    z.object({ query: z.string().trim().min(2).max(100) }),
    ({ query }) => ({ action: 'products.search', query }));
  register('orders_search', 'فقط با شماره فاکتور، شناسهٔ سفارش تاپین یا بارکد رهگیری جست‌وجو کن؛ شماره تلفن پذیرفته نیست.',
    z.object({ query: z.string().trim().min(5).max(64) }),
    ({ query }) => ({ action: 'orders.search', query }));
  register('tapin_refresh', 'وضعیت یک مرسولهٔ ثبت‌شده را از تاپین تازه‌سازی کن.',
    z.object({ invoiceId: z.string().regex(/^[0-9a-f]{24}$/i) }),
    ({ invoiceId }) => ({ action: 'tapin.refresh', invoiceId }));
  register('tapin_label', 'بررسی کن که برچسب تاپین در پنل سفارش قابل دریافت است.',
    z.object({ invoiceId: z.string().regex(/^[0-9a-f]{24}$/i) }),
    ({ invoiceId }) => ({ action: 'tapin.label', invoiceId }));
  register('plan_create', 'یک طرح تغییر نام‌دار بساز. این ابزار تغییر را اجرا نمی‌کند؛ مدیر باید آن را در پنل مرور و تأیید کند.',
    z.object({ summaryFa: z.string().trim().min(4).max(500), operation: z.record(z.string(), z.unknown()) }),
    ({ summaryFa, operation }) => ({ action: 'plans.create', summaryFa, operation }));
  register('plan_status', 'وضعیت طرحی را که همین اتصال ساخته است بخوان.',
    z.object({ planId: z.string().uuid() }),
    ({ planId }) => ({ action: 'plans.status', planId }));
  return server;
}

serveStdio(createServer, { onerror: (error) => process.stderr.write(`[tab-ahmadi-mcp] ${error.message}\n`) });
