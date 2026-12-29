"use client";

import { useCallback, useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Bot, Box, Check, ChevronDown, CircleAlert, Clipboard, Code2, Gift, LoaderCircle,
  RefreshCw, Search, ShieldCheck, Sparkles, Truck, X } from 'lucide-react';
import type { AssistantOperation, AssistantScope } from '@/assistant-ops';
import styles from './assistant.module.css';

type Plan = {
  id: string; source: 'panel' | 'codex'; summaryFa: string; warningsFa?: string[];
  operation: AssistantOperation; status: string; createdAt: string; expiresAt: string;
  updatedAt?: string; resultSummaryFa?: string;
};
type Token = { id: string; name: string; scopes: AssistantScope[]; createdAt: string; expiresAt: string; revokedAt: string | null; lastUsedAt?: string };
type ProductType = { id: string; name: string };
type ProductHit = { id: string; title: string; slug: string; status: string; variants: Array<{ sku?: string; price?: number; stock?: number }> };
type OrderHit = { id?: string; number?: string; status?: string; total?: number; progress?: string; siteTrackingCode?: string; tapinOrderId?: number; tapinBarcode?: string; tapinStatus?: number; items?: Array<{ title?: string; variant?: string; quantity?: number; total?: number }> } | null;
type CampaignHit = { _id?: string; slug?: string; title?: string; version?: number; live?: number | null };

const SCOPE_OPTIONS: { id: AssistantScope; label: string }[] = [
  { id: 'campaigns:read', label: 'مشاهده جشنواره‌ها' }, { id: 'campaigns:write', label: 'ساخت طرح جشنواره' },
  { id: 'products:read', label: 'مشاهده کالاها' }, { id: 'products:write', label: 'ساخت و ویرایش کالا' },
  { id: 'orders:read', label: 'مشاهده سفارش و تاپین' }, { id: 'orders:write', label: 'ساخت طرح تغییر سفارش و ارسال' },
];
const money = (value?: number) => typeof value === 'number' ? `${new Intl.NumberFormat('fa-IR').format(value)} تومان` : '—';
const when = (value?: string) => value ? new Intl.DateTimeFormat('fa-IR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) : '—';
const STATUS: Record<string, string> = { pending: 'در انتظار بررسی', running: 'در حال اجرا', approved: 'انجام شد', rejected: 'رد شد', failed: 'ناموفق', expired: 'منقضی' };
const PROGRESS: Record<string, string> = { 'in-progress': 'در حال آماده‌سازی', 'packaged-posted': 'تحویل به پست', 'order-finished': 'تحویل سفارش' };
const INVOICE_STATUS: Record<string, string> = { draft: 'پیش‌نویس', pending: 'در انتظار پرداخت', paid: 'پرداخت‌شده', canceled: 'لغوشده', refunded: 'بازپرداخت‌شده' };
const TAPIN: Record<number, string> = { 1: 'آماده چاپ برچسب', 2: 'آماده تحویل به پست', 3: 'اعلام خطا', 80: 'حذف مرسوله' };

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'درخواست انجام نشد.');
  return data as T;
}

function previewRows(operation: AssistantOperation): Array<[string, string]> {
  switch (operation.type) {
    case 'campaign.save': return [
      ['جشنواره', operation.data.title], ['شناسه', operation.data.slug], ['قیمت‌گذاری ویژه', `${operation.data.prices.length} مورد`],
      ['گروه‌های جایزه', `${operation.data.groups.length} گروه`], ['وضعیت', 'ذخیره به‌صورت نسخه؛ هنوز منتشر یا فعال نمی‌شود'],
    ];
    case 'campaign.saveBrief': return [
      ['جشنواره', operation.brief.title], ['شناسه', operation.brief.slug],
      ['قیمت‌گذاری ویژه', `${operation.brief.prices.length} مورد`],
      ['گروه‌های جایزه', `${operation.brief.groups.length} گروه`],
      ['وضعیت', 'ذخیره به‌صورت نسخه؛ هنوز منتشر یا فعال نمی‌شود'],
    ];
    case 'campaign.enable': return [['جشنواره', operation.slug], ['نسخه', String(operation.version)],
      ['بودجه', money(operation.config.budget)], ['مدت', `${operation.config.minutes} دقیقه`], ['بازپرداخت', operation.config.refund]];
    case 'campaign.stop': return [['جشنواره', operation.slug], ['نسخه', String(operation.version)], ['عمل', 'توقف سبد جشنواره']];
    case 'product.create':
    case 'product.update': return [['کالا', String(operation.payload.title ?? 'بدون عنوان')],
      ['شناسه', operation.type === 'product.update' ? operation.productId : String(operation.payload.slug ?? 'جدید')],
      ['وضعیت', String(operation.payload.status ?? 'پیش‌نویس')],
      ['واریانت‌ها', `${Array.isArray(operation.payload.variants) ? operation.payload.variants.length : 0} مورد`],
      ...(operation.type === 'product.update' ? [['نسخهٔ خوانده‌شده', when(operation.expectedUpdatedAt)] as [string, string]] : [])];
    case 'order.progress': return [['شمارهٔ سفارش', operation.invoiceId], ['مرحله', PROGRESS[operation.progress]],
      ...(operation.trackingCode ? [['کد رهگیری', operation.trackingCode] as [string, string]] : [])];
    case 'tapin.register': return [['سفارش', operation.invoiceId], ['عمل', 'ثبت مرسوله در تاپین'],
      ['وزن بسته', `${operation.input.packageWeight} گرم`], ['نوع ثبت', String(operation.input.registerType)],
      ['نشانی سفارش', operation.expectedAddressHash ? 'اگر نشانی تغییر کند، اجرا متوقف می‌شود' : 'نسخهٔ نشانی ثبت نشده']];
    case 'tapin.edit': return [['سفارش', operation.invoiceId], ['عمل', 'ویرایش مشخصات مرسوله در تاپین'],
      ['وزن بسته', `${operation.input.packageWeight} گرم`], ['نوع بسته', String(operation.input.boxId)],
      ['هزینهٔ ارسال تأییدشده', money(operation.input.expectedQuote.sendPrice)],
      ['نشانی سفارش', operation.expectedAddressHash ? 'اگر نشانی تغییر کند، اجرا متوقف می‌شود' : 'نسخهٔ نشانی ثبت نشده']];
    case 'tapin.status': return [['سفارش', operation.invoiceId], ['عمل', `تغییر وضعیت تاپین: ${TAPIN[operation.status]}`]];
  }
}

const REVIEW_KEYS: Record<string, string> = {
  expected: 'نسخهٔ مبنا', expectedUpdatedAt: 'نسخهٔ کالا هنگام ساخت طرح', data: 'اطلاعات جشنواره',
  payload: 'تغییرهای کالا', productTypeId: 'نوع کالا', productId: 'شناسهٔ کالا', slug: 'شناسه',
  title: 'عنوان', headline: 'تیتر', description: 'توضیح', brand: 'برند', seoTitle: 'عنوان سئو',
  seoDescription: 'توضیحات سئو', attributeValues: 'ویژگی‌ها', variants: 'واریانت‌ها', sku: 'شناسهٔ واریانت',
  price: 'قیمت', offer: 'قیمت فروش', inventory: 'موجودی', quantity: 'تعداد', minimumOrderQuantity: 'حداقل سفارش',
  maximumOrderQuantity: 'حداکثر سفارش', mediaIds: 'تصاویر', barcode: 'بارکد', active: 'فعال', categories: 'دسته‌ها',
  showInCart: 'نمایش در سبد', status: 'وضعیت', start: 'شروع', end: 'پایان', freight: 'هزینهٔ ارسال',
  prices: 'قیمت‌های ویژه', name: 'نام کالا', groups: 'شرایط و هدایا', policy: 'روش انتخاب', limit: 'سقف انتخاب',
  mode: 'روش اعطای جایزه', minimum: 'حداقل انتخاب', maximum: 'حداکثر انتخاب', kind: 'نوع جایزه',
  operator: 'مقایسه', retailValue: 'ارزش هدیه',
  minSelections: 'حداقل انتخاب', lock: 'قفل گروه', rules: 'قانون‌ها', id: 'شناسه', priority: 'اولویت',
  weight: 'وزن', join: 'رابط شرط‌ها', branches: 'گروه‌های شرطی', count: 'تعداد', parent: 'وابسته به',
  tier: 'سطح', conditions: 'شرایط', field: 'موضوع شرط', math: 'نحوه محاسبه', operand: 'مقدار پایه',
  op: 'مقایسه', value: 'مقدار شرط', requires: 'نیازمند', excludes: 'به‌جز', replaces: 'جایگزین',
  action: 'نوع اقدام', amount: 'مقدار اقدام', cap: 'سقف', cost: 'هزینهٔ تأمین', giftSource: 'منبع هدیه',
  giftQuantity: 'تعداد هدیه', giftStock: 'موجودی هدیه', giftRetail: 'ارزش هدیه', giftWeightGrams: 'وزن هدیه',
  base: 'مبنای محاسبه', scenarios: 'سناریوهای نمونه', input: 'ورودی سناریو', values: 'مقادیر', quantities: 'تعدادها',
  selected: 'انتخاب‌شده', confirmed: 'تأییدشده', stock: 'موجودی', draw: 'قرعه', at: 'زمان', target: 'مخاطب',
  guest: 'مهمان', account: 'شناسهٔ حساب', cohort: 'گروه کاربر', lines: 'ردیف‌ها', categoryIds: 'شناسهٔ دسته',
  appearance: 'ظاهر', information: 'متن معرفی', targeting: 'مخاطب جشنواره', featuredSkus: 'کالاهای منتخب',
  homeBanner: 'نمایش در بنر خانه', bannerLabel: 'عنوان بنر', floatingButton: 'دکمه شناور', requireFortune: 'نیاز به فال',
  maxReadings: 'حداکثر دفعات', copy: 'متن‌های نمایشی', intro: 'مقدمه', wish: 'آرزو', read: 'متن فال', again: 'دوباره',
  reflection: 'بازتاب', closing: 'پایان', gift: 'هدیه', open: 'شروع', continue: 'ادامه',
  invoiceId: 'شناسهٔ سفارش', progress: 'مرحلهٔ سایت', trackingCode: 'کد رهگیری', shopId: 'فروشگاه تاپین',
  provinceCode: 'کد استان', cityCode: 'کد شهر', boxId: 'نوع بسته', packageWeight: 'وزن بسته (گرم)',
  orderType: 'نوع سفارش', registerType: 'روش ثبت', contentType: 'نوع محتوا', hasInsurance: 'بیمه', payType: 'روش پرداخت',
  employeeCode: 'کد کارمند', prePaidPrice: 'مبلغ پیش‌پرداخت', presenterCode: 'کد ارائه‌دهنده', kioskId: 'کد کیوسک',
  itemWeights: 'وزن واریانت‌ها', variantId: 'واریانت', weightGrams: 'وزن (گرم)', expectedQuote: 'مبلغ استعلام‌شده',
  expectedAddressHash: 'کنترل یکسان‌بودن نشانی',
  sendPrice: 'هزینهٔ ارسال', totalPrice: 'هزینهٔ کل', refund: 'بازپرداخت', stacking: 'ترکیب با پیشنهادها',
  dailyBudget: 'بودجهٔ روزانه', budget: 'بودجه', catalog: 'دامنهٔ کالاها', guestPricing: 'قیمت مهمان',
  guestRewards: 'هدیهٔ مهمان', giftFreightCap: 'سقف ارسال هدیه', minutes: 'مدت (دقیقه)', coupons: 'کد تخفیف',
};
const REVIEW_VALUES: Record<string, Record<string, string>> = {
  operation: { 'campaign.save': 'ذخیرهٔ نسخهٔ جشنواره', 'campaign.saveBrief': 'ذخیرهٔ نسخهٔ جشنواره', 'campaign.enable': 'فعال‌سازی سبد جشنواره', 'campaign.stop': 'توقف سبد جشنواره',
    'product.create': 'ساخت پیش‌نویس کالا', 'product.update': 'ویرایش کالا', 'order.progress': 'تغییر مرحلهٔ سفارش',
    'tapin.register': 'ثبت مرسوله در تاپین', 'tapin.edit': 'ویرایش مرسوله در تاپین', 'tapin.status': 'تغییر وضعیت تاپین' },
  status: { draft: 'پیش‌نویس', active: 'فعال', archived: 'بایگانی‌شده' },
  operationKind: { save: 'ذخیرهٔ نسخه', publish: 'انتشار', pause: 'توقف' },
  mode: { automatic: 'اعطای خودکار', choice: 'انتخاب مشتری' },
  kind: { catalog: 'کالای فروشگاه', custom: 'گیفت دستی', fixed: 'تخفیف مبلغی', percent: 'تخفیف درصدی', shipping: 'ارسال رایگان', message: 'پیام' },
  operator: { gte: 'حداقل', lte: 'حداکثر', eq: 'برابر', ne: 'نابرابر', gt: 'بیشتر', lt: 'کمتر' },
  action: { fixed: 'تخفیف ثابت', percent: 'تخفیف درصدی', shipping: 'تخفیف ارسال', gift: 'هدیهٔ کالا', message: 'نمایش پیام' },
  policy: { cumulative: 'تجمیعی', exclusive: 'انحصاری', highest: 'بالاترین سطح', lowest: 'پایین‌ترین سطح', first: 'اولین', last: 'آخرین',
    priority: 'اولویت', choice: 'انتخاب مشتری', best: 'بیشترین منفعت', cheapest: 'کمترین هزینه', random: 'تصادفی', weighted: 'وزن‌دار',
    maximum: 'حداکثر تعداد', minimum: 'حداقل تعداد', exact: 'تعداد دقیق', budget: 'در حد بودجه', sequential: 'مرحله‌ای' },
  join: { all: 'همه', any: 'حداقل یکی', none: 'هیچ‌کدام', min: 'حداقل', max: 'حداکثر', exact: 'دقیقاً', xor: 'فقط یکی' },
  op: { gte: 'بزرگ‌تر یا برابر', lte: 'کوچک‌تر یا برابر', eq: 'برابر', ne: 'نابرابر', gt: 'بزرگ‌تر', lt: 'کوچک‌تر' },
  math: { identity: 'بدون تغییر', add: 'جمع', subtract: 'تفریق', multiply: 'ضرب', divide: 'تقسیم' },
  field: { subtotal: 'جمع سبد', eligible: 'مبلغ مشمول', quantity: 'تعداد', shipping: 'هزینهٔ ارسال', spent: 'خرید قبلی',
    budget: 'ماندهٔ بودجه', orders: 'تعداد سفارش', weight: 'وزن', participations: 'دفعات شرکت' },
  progress: { 'in-progress': 'در حال آماده‌سازی', 'packaged-posted': 'تحویل به پست', 'order-finished': 'تحویل سفارش' },
  refund: { retain: 'حفظ مبلغ', full: 'کامل', proportional: 'متناسب' },
  stacking: { exclusive: 'مستثنا', stack: 'قابل ترکیب' },
  coupons: { exclude: 'مستثنا', after: 'پس از تخفیف' },
  giftSource: { catalog: 'کالای فروشگاه', custom: 'هدیهٔ دستی' },
};

function reviewDetails(operation: AssistantOperation): string {
  const raw = operation.type === 'campaign.saveBrief'
    ? { 'عملیات': 'ذخیرهٔ نسخهٔ جشنواره', brief: operation.brief, expected: operation.expected }
    : operation.type === 'campaign.save'
    ? { 'عملیات': 'ذخیرهٔ نسخهٔ جشنواره', ...operation.data, expected: operation.expected }
    : operation.type === 'campaign.enable'
      ? { 'عملیات': 'فعال‌سازی سبد جشنواره', slug: operation.slug, version: operation.version, ...operation.config }
      : operation.type === 'campaign.stop'
        ? { 'عملیات': 'توقف سبد جشنواره', slug: operation.slug, version: operation.version }
        : operation.type === 'product.create'
          ? { 'عملیات': 'ساخت پیش‌نویس کالا', ...operation.payload }
          : operation.type === 'product.update'
            ? { 'عملیات': 'ویرایش کالا', productId: operation.productId, expectedUpdatedAt: operation.expectedUpdatedAt, ...operation.payload }
            : operation.type === 'order.progress'
              ? { 'عملیات': 'تغییر مرحلهٔ سفارش', invoiceId: operation.invoiceId, progress: PROGRESS[operation.progress], trackingCode: operation.trackingCode }
              : operation.type === 'tapin.status'
                ? { 'عملیات': 'تغییر وضعیت تاپین', invoiceId: operation.invoiceId, status: TAPIN[operation.status] }
                : { 'عملیات': operation.type === 'tapin.register' ? 'ثبت مرسوله در تاپین' : 'ویرایش مرسوله در تاپین',
                    invoiceId: operation.invoiceId, ...operation.input,
                    'مشخصات گیرنده': 'هنگام اجرا از فاکتور فعلی خوانده می‌شود و در طرح ذخیره نشده است' };

  const localize = (value: unknown, key?: string): unknown => {
    if (Array.isArray(value)) return value.map((item) => localize(item));
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([childKey, childValue]) =>
        [REVIEW_KEYS[childKey] ?? childKey, localize(childValue, childKey)]));
    }
    if (typeof value === 'string') {
      if (key === 'expectedAddressHash') return 'نشانی هنگام اجرا با نسخهٔ زمان ساخت طرح سنجیده می‌شود.';
      if (['start', 'end', 'expectedUpdatedAt', 'at'].includes(key ?? '') && Number.isFinite(Date.parse(value))) {
        return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
      }
      return REVIEW_VALUES[key ?? '']?.[value] ?? value;
    }
    return value;
  };
  return JSON.stringify(localize(raw), null, 2);
}

function PlanPreview({ plan }: { plan: Plan }) {
  return <div className={styles.preview}>
    <dl>{previewRows(plan.operation).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <details className={styles.fullDetails}><summary>دیدن همهٔ فیلدهای اثرگذار</summary><pre dir="rtl">{reviewDetails(plan.operation)}</pre></details>
    {plan.warningsFa?.length ? <ul>{plan.warningsFa.map((warning) => <li key={warning}>{warning}</li>)}</ul> : null}
  </div>;
}

export default function AssistantPanel({ initialPlanId }: { initialPlanId?: string }) {
  const [focusedPlanId, setFocusedPlanId] = useState(initialPlanId ?? '');
  const [tab, setTab] = useState<'campaign' | 'product' | 'orders' | 'codex'>('campaign');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [tokens, setTokens] = useState<Token[]>([]);
  const [types, setTypes] = useState<ProductType[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [productMode, setProductMode] = useState<'create' | 'update'>('create');
  const [typeId, setTypeId] = useState('');
  const [productQuery, setProductQuery] = useState('');
  const [productHits, setProductHits] = useState<ProductHit[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<ProductHit | null>(null);
  const [orderQuery, setOrderQuery] = useState('');
  const [order, setOrder] = useState<OrderHit>(null);
  const [progress, setProgress] = useState('in-progress');
  const [trackingCode, setTrackingCode] = useState('');
  const [tapinStatus, setTapinStatus] = useState(1);
  const [campaigns, setCampaigns] = useState<CampaignHit[]>([]);
  const [selectedCampaign, setSelectedCampaign] = useState<CampaignHit | null>(null);
  const [budget, setBudget] = useState('');
  const [minutes, setMinutes] = useState('1440');
  const [tokenName, setTokenName] = useState('Codex محلی');
  const [tokenScopes, setTokenScopes] = useState<AssistantScope[]>(['campaigns:read', 'products:read', 'orders:read']);
  const [issuedSecret, setIssuedSecret] = useState('');
  const [copied, setCopied] = useState(false);

  const refresh = useCallback(async () => {
    const [planData, tokenData, typeData] = await Promise.all([
      request<{ plans: Plan[] }>('/api/admin/assistant/plans'),
      request<{ tokens: Token[] }>('/api/admin/assistant/tokens'),
      request<{ productTypes: ProductType[] }>('/api/catalog/product-types'),
    ]);
    setPlans(planData.plans);
    setTokens(tokenData.tokens);
    setTypes(typeData.productTypes);
    setTypeId((current) => current || typeData.productTypes[0]?.id || '');
  }, []);

  useEffect(() => {
    void refresh().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : 'دریافت اطلاعات ناموفق بود.'));
  }, [refresh]);

  const selectedPlan = useMemo(() => plans.find((plan) => plan.id === focusedPlanId), [plans, focusedPlanId]);
  const pendingCount = plans.filter((plan) => plan.status === 'pending' && new Date(plan.expiresAt).getTime() > Date.now()).length;
  const activeTokens = tokens.filter((token) => !token.revokedAt && new Date(token.expiresAt).getTime() > Date.now()).length;

  async function run<T>(task: () => Promise<T>, success?: (value: T) => void | Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { const result = await task(); await success?.(result); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'عملیات انجام نشد.'); }
    finally { setBusy(false); }
  }

  async function makeAiPlan() {
    await run(async () => {
      const kind = productMode === 'create' ? 'product.create' : 'product.update';
      const body = tab === 'campaign' ? { kind: 'campaign', prompt }
        : { kind, prompt, productTypeId: typeId, ...(selectedProduct ? { productId: selectedProduct.id } : {}) };
      const result = await request<{ plan: Plan }>('/api/admin/assistant/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return result.plan;
    }, async (plan) => { setNotice('پیش‌نویس آماده شد. آن را در صف تأیید مرور کنید.'); setPrompt(''); setFocusedPlanId(plan.id); await refresh(); window.history.replaceState(null, '', `/admin/assistant?plan=${plan.id}`); });
  }

  async function lookupProducts() {
    await run(async () => request<{ products: ProductHit[] }>('/api/admin/assistant/lookup', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'products.search', query: productQuery }),
    }), (result) => { setProductHits(result.products); setSelectedProduct(null); });
  }

  async function lookupOrder() {
    await run(async () => request<{ order: OrderHit }>('/api/admin/assistant/lookup', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'orders.search', query: orderQuery }),
    }), (result) => setOrder(result.order));
  }

  async function refreshTapin() {
    if (!order?.id) return;
    await run(async () => {
      await request<Record<string, unknown>>('/api/admin/assistant/lookup', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'tapin.refresh', invoiceId: order.id }),
      });
      const refreshed = await request<{ order: OrderHit }>('/api/admin/assistant/lookup', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'orders.search', query: order.number ?? order.id }),
      });
      return refreshed.order;
    }, (refreshedOrder) => { setOrder(refreshedOrder); setNotice('وضعیت از تاپین تازه‌سازی شد.'); });
  }

  async function createManualPlan(summaryFa: string, operation: AssistantOperation, warningsFa: string[] = []) {
    await run(async () => request<{ plan: Plan }>('/api/admin/assistant/plans', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ summaryFa, operation, warningsFa }),
    }), async ({ plan }) => { setNotice('طرح در صف تأیید قرار گرفت.'); setFocusedPlanId(plan.id); await refresh(); window.history.replaceState(null, '', `/admin/assistant?plan=${plan.id}`); });
  }

  async function reviewPlan(id: string, decision: 'approve' | 'reject') {
    await run(async () => request<{ summaryFa?: string }>('/api/admin/assistant/plans/' + id + '/approve', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision }),
    }), async (result) => { setNotice(result.summaryFa ?? (decision === 'approve' ? 'طرح بررسی شد.' : 'طرح رد شد.')); await refresh(); });
  }

  async function loadCampaigns() {
    await run(async () => request<{ campaigns: CampaignHit[] }>('/api/admin/assistant/lookup', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'campaigns.list' }),
    }), (result) => setCampaigns(result.campaigns));
  }

  async function createCampaignStopPlan(campaign: CampaignHit) {
    const slug = campaign.slug ?? campaign._id ?? '';
    const version = campaign.version ?? 0;
    if (!slug || !version) { setError('نسخهٔ جشنواره پیدا نشد.'); return; }
    await createManualPlan(`توقف سبد جشنوارهٔ ${campaign.title ?? slug}`, { type: 'campaign.stop', slug, version });
  }

  async function createCampaignEnablePlan() {
    if (!selectedCampaign) return;
    const slug = selectedCampaign.slug ?? selectedCampaign._id ?? '';
    const version = selectedCampaign.version ?? 0;
    const budgetNumber = Number(budget);
    const minutesNumber = Number(minutes);
    if (!slug || !version || !Number.isSafeInteger(budgetNumber) || budgetNumber < 1 || !Number.isSafeInteger(minutesNumber) || minutesNumber < 1) {
      setError('نسخهٔ جشنواره، بودجهٔ مثبت و مدت معتبر را وارد کنید.'); return;
    }
    await createManualPlan(`فعال‌سازی سبد جشنوارهٔ ${selectedCampaign.title ?? slug}`,
      { type: 'campaign.enable', slug, version, config: { refund: 'retain', stacking: 'exclusive', budget: budgetNumber,
        priority: 0, minutes: minutesNumber, coupons: 'exclude', limit: null } },
      ['پیش از تأیید، بودجه و مدت را دوباره بررسی کنید. فعال‌سازی فقط در صورت آماده‌بودن تنظیمات مالی و تراکنش Mongo انجام می‌شود.']);
  }

  async function issueToken() {
    await run(async () => request<{ token: string }>('/api/admin/assistant/tokens', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: tokenName, scopes: tokenScopes, expiresInDays: 30 }),
    }), async ({ token }) => { setIssuedSecret(token); await refresh(); });
  }

  const snippet = issuedSecret ? JSON.stringify({ mcpServers: { 'tab-ahmadi': {
    command: 'node', args: ['/مسیر/پروژه/scripts/tab-ahmadi-assistant-mcp.mjs'],
    env: { TAB_AHMADI_ASSISTANT_URL: `${typeof window === 'undefined' ? 'https://tebahmadi.ir' : window.location.origin}/api/admin/assistant/mcp`, TAB_AHMADI_ASSISTANT_TOKEN: issuedSecret },
  } } }, null, 2) : '';

  async function copySnippet() {
    try { await navigator.clipboard.writeText(snippet); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { setError('کپی خودکار ممکن نشد؛ متن را دستی کپی کنید.'); }
  }

  return <main className={styles.page} dir="rtl">
    <header className={styles.hero}>
      <div className={styles.heroIcon}><Sparkles size={24} /></div>
      <div><p className={styles.eyebrow}>ابزار امن مدیریت فروشگاه</p><h1>دستیار فروشگاه</h1>
        <p>با یک توضیح، پیش‌نویس جشنواره یا کالا بسازید؛ سفارش و ارسال را جست‌وجو کنید. هیچ تغییری بدون تأیید شما اجرا نمی‌شود.</p></div>
      <button className={styles.refresh} onClick={() => void refresh()} disabled={busy} aria-label="تازه‌سازی"><RefreshCw size={17} />تازه‌سازی</button>
    </header>

    <section className={styles.stats} aria-label="وضعیت دستیار">
      <div><span className={styles.statIcon}><ShieldCheck size={18} /></span><strong>{pendingCount}</strong><small>طرح در انتظار</small></div>
      <div><span className={styles.statIcon}><Code2 size={18} /></span><strong>{activeTokens}</strong><small>اتصال Codex فعال</small></div>
      <div><span className={styles.statIcon}><BadgeCheck size={18} /></span><strong>تأیید مدیر</strong><small>پیش از همهٔ تغییرها</small></div>
    </section>

    <nav className={styles.tabs} aria-label="ابزارهای دستیار">
      {([['campaign', 'جشنواره'], ['product', 'کالا'], ['orders', 'سفارش و ارسال'], ['codex', 'اتصال Codex']] as const).map(([key, label]) =>
        <button key={key} className={tab === key ? styles.activeTab : ''} onClick={() => { setTab(key); setError(''); setNotice(''); }}>
          {key === 'campaign' ? <Gift size={17} /> : key === 'product' ? <Box size={17} /> : key === 'orders' ? <Truck size={17} /> : <Code2 size={17} />}{label}
        </button>)}
    </nav>

    {error ? <div className={styles.alertError} role="alert"><CircleAlert size={18} />{error}<button onClick={() => setError('')} aria-label="بستن"><X size={16} /></button></div> : null}
    {notice ? <div className={styles.alertSuccess} role="status"><Check size={18} />{notice}<button onClick={() => setNotice('')} aria-label="بستن"><X size={16} /></button></div> : null}

    {(tab === 'campaign' || tab === 'product') && <section className={styles.workspace}>
      <div className={styles.workspaceHead}><div><span className={styles.sectionIcon}>{tab === 'campaign' ? <Gift size={19} /> : <Box size={19} />}</span>
        <div><h2>{tab === 'campaign' ? 'ساخت یا مدیریت جشنواره' : 'افزودن یا ویرایش کالا'}</h2><p>{tab === 'campaign' ? 'دستور را بنویسید؛ دستیار فقط نسخهٔ پیش‌نویس می‌سازد.' : 'اطلاعات نوع کالا را انتخاب کنید تا پیش‌نویس با قواعد همان نوع بررسی شود.'}</p></div></div></div>
      {tab === 'product' && <div className={styles.formGrid}>
        <label>کار موردنظر<select value={productMode} onChange={(event) => { setProductMode(event.target.value as 'create' | 'update'); setSelectedProduct(null); }}>
          <option value="create">افزودن کالای جدید</option><option value="update">ویرایش کالای موجود</option></select></label>
        {productMode === 'create' ? <label>نوع کالا<select value={typeId} onChange={(event) => setTypeId(event.target.value)}>
          {types.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</select></label> :
          <div className={styles.productPicker}><label>جست‌وجوی کالای موجود<div className={styles.inline}><input value={productQuery} onChange={(event) => setProductQuery(event.target.value)} placeholder="نام یا شناسهٔ کالا" /><button className={styles.outlineButton} onClick={() => void lookupProducts()} disabled={busy}><Search size={16} />جست‌وجو</button></div></label>
            {productHits.length > 0 && <div className={styles.hitList}>{productHits.map((hit) => <button key={hit.id} className={selectedProduct?.id === hit.id ? styles.hitSelected : ''} onClick={() => setSelectedProduct(hit)}><span>{hit.title}</span><small>{hit.slug}</small></button>)}</div>}
            {selectedProduct && <p className={styles.selectedLine}><Check size={15} /> انتخاب شد: {selectedProduct.title}</p>}
          </div>}
      </div>}
      <label className={styles.promptLabel}>{tab === 'campaign' ? 'جزئیات جشنواره' : 'مشخصات و تغییر موردنظر'}
        <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} rows={5}
          placeholder={tab === 'campaign' ? 'مثلاً: جشنواره نوروز از ۱ تا ۱۵ فروردین؛ خرید بالای ۲ میلیون تومان یک تینت هدیه بدهد. فعلاً پیش‌نویس بساز.' : 'نام، توضیحات، قیمت، واریانت‌ها و موجودی را واضح بنویسید. محصول ایجادشده پیش‌نویس می‌ماند.'} />
      </label>
      <div className={styles.actionLine}><span><ShieldCheck size={16} /> پیش از اجرا، تغییرها در صف تأیید نمایش داده می‌شوند.</span>
        <button className={styles.primaryButton} onClick={() => void makeAiPlan()} disabled={busy || prompt.trim().length < 8 || (tab === 'product' && (!typeId || (productMode === 'update' && !selectedProduct)))}>
          {busy ? <LoaderCircle className={styles.spin} size={17} /> : <Sparkles size={17} />}ساخت پیش‌نویس</button></div>
      {tab === 'campaign' && <div className={styles.campaignTools}><div className={styles.subhead}><h3>جشنواره‌های ذخیره‌شده</h3><button className={styles.outlineButton} onClick={() => void loadCampaigns()} disabled={busy}><RefreshCw size={15} />بارگذاری</button></div>
        {campaigns.length > 0 ? <div className={styles.campaignList}>{campaigns.map((campaign) => { const slug = campaign.slug ?? campaign._id ?? ''; return <article key={`${slug}-${campaign.version}`}>
          <div><strong>{campaign.title ?? slug}</strong><small>نسخه {campaign.version ?? '—'} · {campaign.live ? 'انتشار اطلاعیه فعال' : 'منتشرنشده'}</small></div>
          <button className={styles.outlineButton} onClick={() => setSelectedCampaign(campaign)}>تنظیم فعال‌سازی</button>
          <button className={styles.dangerOutline} onClick={() => void createCampaignStopPlan(campaign)} disabled={!campaign.live}>ساخت طرح توقف</button>
        </article>; })}</div> : <p className={styles.emptyHint}>برای دیدن نسخه‌ها «بارگذاری» را بزنید.</p>}
        {selectedCampaign && <div className={styles.launchForm}><strong>طرح فعال‌سازی: {selectedCampaign.title ?? selectedCampaign.slug ?? selectedCampaign._id}</strong>
          <div className={styles.formGrid}><label>بودجه (تومان)<input inputMode="numeric" type="number" min="1" value={budget} onChange={(event) => setBudget(event.target.value)} placeholder="الزامی" /></label>
            <label>مدت (دقیقه)<input inputMode="numeric" type="number" min="1" max="525600" value={minutes} onChange={(event) => setMinutes(event.target.value)} /></label></div>
          <div className={styles.actionLine}><span>بازپرداخت محفوظ، کد تخفیف مستثنا، محدودیت مصرف نامحدود.</span><button className={styles.primaryButton} onClick={() => void createCampaignEnablePlan()}>ساخت طرح فعال‌سازی</button></div>
        </div>}
      </div>}
    </section>}

    {tab === 'orders' && <section className={styles.workspace}>
      <div className={styles.workspaceHead}><div><span className={styles.sectionIcon}><Truck size={19} /></span><div><h2>سفارش و مرسوله</h2><p>با شماره فاکتور، شناسهٔ سفارش تاپین یا بارکد رهگیری جست‌وجو کنید؛ اطلاعات تماس در خروجی نمایش داده نمی‌شود.</p></div></div></div>
      <div className={styles.inline}><input value={orderQuery} onChange={(event) => setOrderQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void lookupOrder(); }} placeholder="مثلاً INV-…، شناسه تاپین یا بارکد" />
        <button className={styles.primaryButton} onClick={() => void lookupOrder()} disabled={busy || orderQuery.trim().length < 5}><Search size={16} />جست‌وجوی سفارش</button></div>
      {order && <article className={styles.orderCard}><div className={styles.orderTop}><div><small>سفارش</small><h3>{order.number ?? order.id}</h3></div><span className={styles.statusPill}>{INVOICE_STATUS[order.status ?? ''] ?? 'وضعیت نامشخص'}</span></div>
        <div className={styles.orderFacts}><div><small>جمع سفارش</small><strong>{money(order.total)}</strong></div><div><small>مرحلهٔ سایت</small><strong>{PROGRESS[order.progress ?? ''] ?? 'ثبت نشده'}</strong></div>
          <div><small>شناسهٔ تاپین</small><strong>{order.tapinOrderId ?? 'ثبت نشده'}</strong></div><div><small>بارکد</small><strong className={styles.barcode}>{order.tapinBarcode ?? 'ثبت نشده'}</strong></div>
          {order.tapinStatus !== undefined && <div><small>وضعیت تاپین</small><strong>{TAPIN[order.tapinStatus] ?? `کد ${order.tapinStatus}`}</strong></div>}
          {order.siteTrackingCode && <div><small>رهگیری سایت</small><strong className={styles.barcode}>{order.siteTrackingCode}</strong></div>}
        </div>
        {order.items?.length ? <ul className={styles.itemList}>{order.items.map((item, index) => <li key={index}><span>{item.title}{item.variant ? ` · ${item.variant}` : ''}</span><span>{item.quantity} عدد</span></li>)}</ul> : null}
        <div className={styles.orderActions}><button className={styles.outlineButton} onClick={() => void refreshTapin()} disabled={busy || !order.tapinOrderId}><RefreshCw size={15} />تازه‌سازی تاپین</button>
          {order.id && <a className={styles.outlineButton} href={`/admin/orders/${order.id}`}>مدیریت کامل سفارش</a>}
          {order.tapinOrderId && order.id && <a className={styles.textButton} href={`/api/admin/tapin/shipments/${order.id}/label`} target="_blank" rel="noreferrer">دریافت برچسب</a>}
        </div>
        <div className={styles.formGrid}><label>مرحلهٔ سایت<select value={progress} onChange={(event) => setProgress(event.target.value)}>{Object.entries(PROGRESS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          {progress === 'packaged-posted' && <label>کد رهگیری پستی<input value={trackingCode} onChange={(event) => setTrackingCode(event.target.value)} placeholder="کد بارکد مرسوله" /></label>}
          <button className={styles.outlineButton} onClick={() => order.id && void createManualPlan(`تغییر مرحلهٔ سفارش ${order.number ?? ''}`,
            { type: 'order.progress', invoiceId: order.id, progress: progress as 'in-progress' | 'packaged-posted' | 'order-finished',
              ...(progress === 'packaged-posted' && trackingCode ? { trackingCode } : {}) },
            progress === 'packaged-posted'
              ? ['با تأیید این مرحله، کد رهگیری ثبت و پیامک رهگیری برای مشتری ارسال می‌شود.']
              : progress === 'order-finished'
                ? ['با تأیید تحویل سفارش، درخواست ثبت دیدگاه برای مشتری در صف پیامک قرار می‌گیرد.']
                : [])}
            disabled={!order.id || (progress === 'packaged-posted' && !trackingCode)}>ساخت طرح تغییر مرحله</button>
        </div>
        {order.tapinOrderId && order.id && <div className={styles.formGrid}><label>وضعیت تاپین<select value={tapinStatus} onChange={(event) => setTapinStatus(Number(event.target.value))}>{Object.entries(TAPIN).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <button className={styles.outlineButton} onClick={() => void createManualPlan(`تغییر وضعیت تاپین سفارش ${order.number ?? ''}`,
            { type: 'tapin.status', invoiceId: order.id!, status: tapinStatus as 1 | 2 | 3 | 80 },
            tapinStatus === 80 ? ['این فرمان مرسوله را در تاپین حذف می‌کند؛ پیش از تأیید شناسهٔ مرسوله را دوباره بررسی کنید.'] : [])}>ساخت طرح تغییر وضعیت تاپین</button></div>}
      </article>}
      {!order && orderQuery && !busy ? <p className={styles.emptyHint}>برای نمایش سفارش، جست‌وجو را اجرا کنید.</p> : null}
    </section>}

    {tab === 'codex' && <section className={styles.workspace}>
      <div className={styles.workspaceHead}><div><span className={styles.sectionIcon}><Code2 size={19} /></span><div><h2>اتصال Codex</h2><p>توکن محدود بسازید. ابزارهای Codex فقط می‌خوانند و طرح می‌سازند؛ اجرای هر طرح با تأیید در همین پنل است.</p></div></div></div>
      <div className={styles.tokenCreator}><label>نام اتصال<input value={tokenName} onChange={(event) => setTokenName(event.target.value)} maxLength={48} /></label>
        <fieldset><legend>دسترسی‌ها</legend><div className={styles.scopeGrid}>{SCOPE_OPTIONS.map((scope) => <label key={scope.id}><input type="checkbox" checked={tokenScopes.includes(scope.id)} onChange={(event) => setTokenScopes((current) => event.target.checked ? [...current, scope.id] : current.filter((value) => value !== scope.id))} />{scope.label}</label>)}</div></fieldset>
        <button className={styles.primaryButton} onClick={() => void issueToken()} disabled={busy || tokenScopes.length === 0}><Code2 size={16} />صدور توکن ۳۰ روزه</button>
      </div>
      {issuedSecret && <div className={styles.secretBox}><div><ShieldCheck size={18} /><strong>توکن فقط همین یک‌بار نمایش داده می‌شود. آن را در Codex محلی قرار دهید و با کسی به‌اشتراک نگذارید.</strong></div>
        <pre dir="ltr">{snippet}</pre><button className={styles.outlineButton} onClick={() => void copySnippet()}><Clipboard size={16} />{copied ? 'کپی شد' : 'کپی تنظیم اتصال'}</button>
        <button className={styles.textButton} onClick={() => setIssuedSecret('')}>بستن و پاک‌کردن از صفحه</button></div>}
      <div className={styles.tokenList}><h3>اتصال‌های ثبت‌شده</h3>{tokens.length ? tokens.map((token) => <article key={token.id}>
        <div><strong>{token.name}</strong><small>{token.scopes.map((scope) => SCOPE_OPTIONS.find((option) => option.id === scope)?.label ?? scope).join('، ')}</small><small>انقضا: {when(token.expiresAt)}</small></div>
        <span className={token.revokedAt || new Date(token.expiresAt).getTime() <= Date.now() ? styles.revoked : styles.live}>{token.revokedAt ? 'لغوشده' : new Date(token.expiresAt).getTime() <= Date.now() ? 'منقضی' : 'فعال'}</span>
        {!token.revokedAt && <button className={styles.dangerOutline} onClick={() => void run(async () => request(`/api/admin/assistant/tokens/${token.id}`, { method: 'DELETE' }), async () => { setNotice('توکن لغو شد.'); await refresh(); })}>لغو توکن</button>}
      </article>) : <p className={styles.emptyHint}>هنوز اتصال Codex ثبت نشده است.</p>}</div>
    </section>}

    <section className={styles.queue}>
      <div className={styles.queueHeader}><div><span className={styles.sectionIcon}><ShieldCheck size={19} /></span><div><h2>صف بررسی و تأیید</h2><p>پیش از تأیید، خلاصه و اثر عملیات را مرور کنید. طرح‌های تأییدشده دوباره اجرا نمی‌شوند.</p></div></div><button className={styles.outlineButton} onClick={() => void refresh()} disabled={busy}><RefreshCw size={15} />به‌روزرسانی صف</button></div>
      {selectedPlan && selectedPlan.status === 'pending' && <article className={`${styles.planCard} ${styles.focusPlan}`}>
        <div className={styles.planHeading}><div><small>{selectedPlan.source === 'codex' ? 'درخواست از Codex' : 'درخواست از پنل'} · انقضا {when(selectedPlan.expiresAt)}</small><h3>{selectedPlan.summaryFa}</h3></div><span className={styles.pending}>{STATUS[selectedPlan.status]}</span></div>
        <PlanPreview plan={selectedPlan} /><div className={styles.planActions}><button className={styles.primaryButton} onClick={() => void reviewPlan(selectedPlan.id, 'approve')} disabled={busy}><Check size={17} />تأیید و اجرا</button><button className={styles.dangerOutline} onClick={() => void reviewPlan(selectedPlan.id, 'reject')} disabled={busy}><X size={16} />رد طرح</button></div>
      </article>}
      {plans.length ? <div className={styles.planList}>{plans.map((plan) => <details key={plan.id} className={styles.planCard} open={plan.id === initialPlanId && plan.id !== selectedPlan?.id}>
        <summary><span><strong>{plan.summaryFa}</strong><small>{when(plan.createdAt)} · {plan.source === 'codex' ? 'Codex' : 'پنل'}</small></span><span className={plan.status === 'pending' ? styles.pending : plan.status === 'approved' ? styles.live : styles.revoked}>{STATUS[plan.status] ?? plan.status}<ChevronDown size={15} /></span></summary>
        <PlanPreview plan={plan} />{plan.resultSummaryFa && <p className={styles.result}>{plan.resultSummaryFa}</p>}
          {plan.status === 'pending' && plan.id !== selectedPlan?.id && <div className={styles.planActions}><button className={styles.primaryButton} onClick={() => { setFocusedPlanId(plan.id); void reviewPlan(plan.id, 'approve'); }} disabled={busy}>تأیید و اجرا</button><button className={styles.dangerOutline} onClick={() => void reviewPlan(plan.id, 'reject')} disabled={busy}>رد طرح</button></div>}
      </details>)}</div> : <div className={styles.emptyQueue}><Bot size={23} /><strong>صف تأیید خالی است</strong><span>پس از ساخت یک طرح، جزئیات آن اینجا نمایش داده می‌شود.</span></div>}
    </section>
    <footer className={styles.footer}><ShieldCheck size={15} /> دسترسی‌ها در هر درخواست دوباره بررسی می‌شوند؛ توکن‌ها در پایگاه داده فقط به‌صورت هش نگهداری می‌شوند.</footer>
  </main>;
}
