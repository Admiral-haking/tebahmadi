# دستیار عملیاتی جشنواره، کالا و سفارش — برنامهٔ پیاده‌سازی

> اجرای این برنامه توسط Codex در همین worktree؛ پیش از تغییر production، تغییرها باید review و جداگانه deploy شوند.

**هدف:** پیاده‌سازی دستیار فارسی در پنل و MCP محلی Codex، با سرویس عملیات مشترک و تأیید مدیر برای همهٔ تغییرها.
**طرح مرجع:** `docs/superpowers/specs/2026-12-23-admin-assistant-operations-design.md`

## فایل‌های مورد انتظار

- `src/assistant-ops/`: قرارداد ابزارها، توکن‌های MCP، برنامه‌های موقت، سرویس عملیات مجاز و آزمون‌های واحد.
- `src/app/api/admin/assistant/`: API پنل برای طرح‌ریزی، فهرست/تأیید برنامه‌ها، توکن MCP و endpoint ابزار MCP.
- `src/app/admin/assistant/`: رابط فارسی برای دستیار، صف تأیید، وضعیت آمادگی checkout و اتصال Codex.
- `scripts/tab-ahmadi-assistant-mcp.mjs`: سرور MCP روی stdio که فقط APIهای HTTPS پنل را فراخوانی می‌کند.
- `docs/integrations/codex-assistant-mcp.md`: راهنمای ساخت توکن و ثبت اتصال در Codex؛ بدون secret.
- `package.json` و lockfileها: وابستگی و فرمان اجرای MCP.

## Task 1 — قرارداد امن، توکن و برنامهٔ تغییر

1. در `src/assistant-ops/assistant-ops.test.ts` تست‌های RED بنویس: هش/فرمت توکن، رد توکن منقضی یا لغوشده، scope ناکافی، برنامهٔ فقط-مالک، انقضای ۱۰ دقیقه‌ای و رد PII در درخواست AI.
2. تست‌ها را اجرا کن و شکست مورد انتظارِ نبود سرویس را ثبت کن.
3. schemaهای Zod برای scopeهای محدود، درخواست‌های MCP، برنامه‌های pending و نتیجه‌های هر مرحله را در `src/assistant-ops/contracts.ts` پیاده کن.
4. سرویس ذخیره‌سازی در `src/assistant-ops/store.ts` برای توکن‌های هش‌شده و برنامه‌های کوتاه‌عمر بساز؛ ایندکس TTL، وضعیت یک‌بارمصرف و مالکیت را پوشش دهد.
5. تست‌های توکن/برنامه را سبز کن و سپس تست هم‌زمانی/مصرف دوباره را اضافه و اجرا کن.

## Task 2 — لایهٔ عملیات دامنه

1. تست‌های RED برای ابزارهای فهرست جشنواره، جست‌وجوی کالا و سفارش، آماده‌سازی تغییر، snapshot/hashes، preview و read-back بنویس.
2. `src/assistant-ops/operations.ts` را به عملیات نام‌دار محدود کن؛ هیچ URL، کوئری یا نام collection از ورودی اجرا نشود.
3. برای جشنواره، از `listVersions`, `readVersion`, `appendVersion`, `evaluate` و endpoint/سرویس checkout استفاده کن؛ فعال‌سازی بودجه و تنظیم‌های اجباری را صریح بخواهد و به readiness `CAMPAIGN_CHECKOUT` و تراکنش‌ها احترام بگذارد.
4. برای کالا، از `createProduct`/`updateProduct`, اعتبارسنجی موجود و lookup نوع/دسته استفاده کن؛ ایجاد draft و فعال‌سازی جدا باشد.
5. برای سفارش، فقط پیشرفت انجام سفارش/رهگیری و APIهای فعلی Tapin را تغییر بده؛ وضعیت پرداخت فاکتور را دست نزن چون موجودی و همگام‌سازی حسابداری را تغییر می‌دهد. MCP نتیجهٔ PII-free برگرداند و plan مرسوله نشانی را نگه ندارد.
6. هر عملیات را پس از اجرای پنل دوباره بخوان؛ نتیجهٔ جزئی را به تفکیک مرحله بازگردان و نتیجهٔ نامعلوم Tapin را retry نکن.
7. تست‌های سرویس را با fixtureهای غیرواقعی سبز کن.

## Task 3 — APIهای احراز هویت و تأیید

1. تست‌های RED برای احراز کاربر پنل، Bearer محدود MCP، scope mapping، CSRF/content-type، اندازهٔ درخواست و rate limit اضافه کن.
2. API ساخت/لغو/فهرست توکن فقط برای admin پیاده کن؛ secret یک‌بار برگردد و در DB/log نماند.
3. API MCP فقط read/plan/status و ابزارهای نام‌دار را بپذیرد؛ search سفارش فقط با invoice/Tapin/barcode باشد.
4. API پنل برای برنامه‌ریزی natural-language جشنواره/کالا، فهرست pending، و تأیید اجرای برنامه بساز؛ تأییدکننده باید همان مدیر و هنوز مجاز باشد.
5. هنگام approve، دادهٔ حساس مرسوله را از invoice جاری بساز، hash را دوباره بررسی کن و اگر عوض شده برنامه را رد کن.
6. تست‌های منفی و مثبت API را اجرا کن.

## Task 4 — دستیار و صف تأیید پنل

1. تست‌های component RED برای ورودی فارسی، missing fields، preview، approval, failure/partial result و mobile layout بنویس.
2. در `src/app/admin/assistant/page.tsx` رابط جمع‌شونده/تمام‌صفحهٔ موبایل بساز: تب جشنواره/کالا/سفارش، تاریخچهٔ برنامه‌ها، preview/diff، readiness، تأیید/رد.
3. مسیر جشنواره و کالا از AI provider فعلی فقط پس از رد/پاک‌سازی PII استفاده کند؛ خروجی مدل را سخت‌گیرانه validate و هیچ‌گاه مستقیم اجرا نکند.
4. مسیر سفارش ساخت‌یافته باشد، بدون ارسال متن خام/دادهٔ مشتری به AI.
5. صدور/لغو توکن و نمایش یک‌بارهٔ snippet اتصال Codex را اضافه کن.
6. تست‌های component و responsive را سبز کن.

## Task 5 — MCP محلی Codex و راهنمای اتصال

1. تست‌های RED برای API client امن و رد URL ناامن/تغییر دامنه، headerهای بدون لاگ، خطاهای timeout و عدم چاپ stdout اضافه کن.
2. از `@modelcontextprotocol/server` v2 با stdio استفاده کن. ابزارهای read/plan/status را بر اساس `contracts.ts` ثبت کن؛ هیچ apply tool نباشد.
3. MCP API base URL را به `https:` محدود کن (localhost فقط برای تست)، token را از env بگیرد، هیچ secret/log در stdout ننویسد و PII را نمایش ندهد.
4. با Inspector/stdio client ابزارها را با fixture/test server verify کن.
5. راهنمای Codex و دستور راه‌اندازی را مستند کن و snippet را با صفحهٔ admin هماهنگ کن.

## Task 6 — یکپارچه‌سازی، امنیت و کل suite

1. مسیرهای route، پنل، دسترسی‌های roles/scopes، fail-closed checkout و عدم PII را end-to-end در محیط mock بررسی کن.
2. `npm test`، lint، typecheck، build و `git diff --check` اجرا کن؛ تست‌های integration با MongoDB را اجرا کن اگر test replica موجود باشد، وگرنه دقیقاً ثبت کن چه چیزی اجرا نشد.
3. `node scripts/secret-scan.mjs` را روی فایل‌های جدید اجرا کن.
4. final whole-branch review انجام بده؛ Critical/Important را با TDD رفع کن و همهٔ بررسی‌های لازم را تکرار کن.
5. وجود تغییرهای پیشین در `instagram-banner` و `.codex-attachments/` را دست‌نخورده نگه دار؛ آن‌ها را stage/commit نکن.

## Review Focus

- مالکیت/انقضای توکن و برنامه هنگام revoke یا تغییر role.
- جلوگیری از دوبار اجرا، race و stale plan؛ خصوصاً ارسال Tapin با نتیجهٔ ambiguous.
- عدم نشت نشانی، تلفن، کلید در AI prompt، MCP response، audit log، error یا test fixture.
- حفاظت از checkout فعال، بودجهٔ جشنواره و مسیرهای خارجی Tapin؛ fail-closed در نبود feature flag یا Mongo transaction.
- RTL/mobile و اینکه رابط تأیید قبل از عملیات اثرگذار، همهٔ تغییرات قابل‌مشاهده را نشان دهد.

## Execution ledger

- Task 1 security primitives: `security.test.ts` ابتدا با خطای missing module شکست خورد و بعد از پیاده‌سازی `security.ts` پنج تست سبز شدند.
- Ruling: دستیار فقط مرحلهٔ انجام سفارش/رهگیری را تغییر می‌دهد و وضعیت پرداخت را لمس نمی‌کند — `updateInvoiceStatus` می‌تواند موجودی و همگام‌سازی Holoo را اجرا کند و طرح، امور مالی را خارج از دستیار گذاشته است — هزینهٔ این تصمیم: تغییر وضعیت پرداخت باید از پنل سفارش/مالی فعلی انجام شود.
- Task 1: توکن‌های یک‌بارنمایش با ذخیرهٔ digest، scope محدود، انقضا/لغو و طرح‌های یک‌بارمصرف ۱۰ دقیقه‌ای پیاده شد؛ آزمون رقابت claim و مالکیت در `store-core.test.ts` است.
- Task 2: عملیات نام‌دار جشنواره، کالا، پیشرفت سفارش و Tapin به مسیرهای فعلی وصل شد؛ تغییر کالای قدیمی با `updatedAt` اتمیک محافظت می‌شود. ثبت/ویرایش Tapin فقط اثر انگشت HMAC نشانی را نگه می‌دارد و اگر نشانی عوض شده باشد اجرا را رد می‌کند.
- Task 3: routeهای پنل/MCP، کنترل نقش و مجوز، rate limit، content-type، سقف body، PII screen و پیام‌های fail-closed پیاده شدند. جست‌وجوی سفارش در MCP فقط با شناسه‌های عملیاتی است.
- Task 4: پنل فارسی دارای ورودی جشنواره/کالا، جست‌وجو و مدیریت سفارش، فعال/توقف جشنواره با بودجه و مدت، اتصال توکن و صف تأیید موبایل‌پذیر است. تغییر کامل پیش از تأیید در جزئیات بازشونده نمایش داده می‌شود.
- Task 5: سرور stdio MCP، ابزارهای read/plan/status و راهنمای اتصال محلی اضافه شد؛ هیچ ابزار اجرای مستقیم ندارد. توکن فقط از env خوانده می‌شود و stdout فقط پروتکل MCP است.
- Task 6: `npm test -- --run` با ۱۴۲ فایل موفق، ۲۹ فایل skip و ۴۱۶ تست موفق، ۶۵ skip تمام شد؛ `npm run lint`، `npx tsc --noEmit`، `npm run build` و `git diff --check` موفق شدند. پوشش واقعی Mongo/Tapin به‌علت نبود `MONGO_URI`/اعتبار اتصال در محیط محلی اجرا نشد.
- بررسی secret: `scripts/secret-scan.mjs` در مخزن موجود نیست؛ جست‌وجوی دستی patternهای bearer/jwt در فایل‌های پیاده‌سازی و مستندات خروجی نداشت. تغییرهای قبلی `instagram-banner` و `.codex-attachments/` دست‌نخورده ماندند.
- بازبینی نهایی پس از اصلاح مدیریت نتیجهٔ نامعلوم سفارش و هشدارهای CSS: `npx tsc --noEmit`، `npm run lint`، `npm run build` و `git diff --check` موفق شدند. مجموعهٔ کامل تست در مرحلهٔ پیشین با ۴۱۶ تست موفق اجرا شد؛ پس از اصلاح کوچک try/catch تست‌ها دوباره اجرا نشدند. بررسی زندهٔ MongoDB/Tapin نیز به‌دلیل نبود تنظیمات اتصال محلی انجام نشد.
