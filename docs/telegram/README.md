# مدیریت سفارش در تلگرام

## معماری

```mermaid
flowchart LR
  A[Invoice and payment services] -->|atomic invoice event journal| B[MongoDB invoices]
  B --> C[Reconciliation worker]
  C --> D[MongoDB delivery outbox]
  D --> E[Telegram Bot API]
  E --> F[Private management groups]
  F -->|authenticated webhook| G[Authorized commands and checklist]
  G --> B
  G --> H[Audit and checklist collections]
```

The existing MongoDB deployment holds the event journal and delivery queue. Core invoice creation, status and progress changes append events in the same invoice write. The worker reconciles with an overlapping time window and deterministic job IDs. This avoids Telegram calls in checkout and works with standalone MongoDB. Existing integrations that write invoices directly are covered by timestamp/status reconciliation where available. Intermediate changes without a persisted event or timestamp cannot be recovered. Telegram has no general idempotency key for sending messages. A crash after Telegram accepts a send and before its ID is stored can produce a duplicate.

## Configuration

Set these variables in the server environment. Generate independent random secrets and keep them in the deployment secret store.

```dotenv
TELEGRAM_ENCRYPTION_KEY=
TELEGRAM_WORKER_SECRET=
TELEGRAM_WORKER_URL=http://127.0.0.1:3000
STORE_PUBLIC_URL=https://tebahmadi.ir
```

The encryption key must be 32 random bytes encoded in base64. It encrypts the bot token with AES-256-GCM. Back up the key securely. Changing it without re-encrypting the token makes the stored token unreadable. The worker secret protects the worker endpoint. Never commit secrets or place them in client-side environment variables.

1. Create a bot with BotFather and obtain its token.
2. Add the bot to the private management group and permit message and photo posting. Enable topics if needed.
3. In /admin/telegram, enter the token, numeric chat IDs, optional topic IDs and the numeric Telegram IDs of authorized operators. Configure event destinations and save.
4. Send a test to each saved destination. Register the webhook from the same page. The public URL must serve HTTPS. Restrict group membership appropriately.
5. Enable the integration and verify the worker and queue status. The bot starts observing events from activation time.

## Deployment

Review the code and tests before deploying. Install indexes with `node scripts/telegram-indexes.mjs` using the server environment. The script creates indexes only. Adjust the paths and user in the supplied systemd service for the actual installation. Install and enable the timer only after deployment approval. The service calls the authenticated worker periodically. A manual run is available in the admin page.

## API

- GET /api/admin/telegram returns settings without tokens, queue counts and recent jobs.
- POST /api/admin/telegram accepts JSON actions save, test, webhook, run, retry, resend and packing-override. Requires a current administrator account.
- POST /api/telegram/worker requires the worker bearer secret.
- POST /api/telegram/webhook requires Telegram's secret-token header. Commands require both an allowed chat and an explicitly listed Telegram user. Roles provide viewer, packing and operator permissions.

## Collections

- invoices.telegramEvents stores the event journal alongside the order.
- telegram_settings stores encrypted credentials, routing and reconciliation checkpoints.
- telegram_outbox stores delivery state, attempts and expiry for successful jobs.
- telegram_messages maps orders and destinations to main message IDs.
- telegram_file_cache stores Telegram file IDs scoped to the bot.
- telegram_checklists, telegram_callbacks and telegram_audit store packing records, short-lived callback tokens and audit entries.
- telegram_reports stores scheduled report delivery state.

## Operations

Use `/start`, `/menu` or `/help` to open the Persian inline menu. Telegram command descriptions are registered for both `all_private_chats` and `all_group_chats` when webhook setup runs. The admin page reports webhook registration and command-menu synchronization separately; rerun “Register webhook” when the command menu reports a partial failure.

The private and group menus share the same page layout. The `viewer` role can inspect paginated queues for recent, unpaid, paid, preparing, shipped, delivered, canceled and refunded orders and open order details privately. The `packer` role can use preparation, checklist, packing and tracking actions. The `operator` role can confirm orders, record internal notes, assign work, report issues and send documents. These permissions are checked again by the webhook for every command and callback; hiding a button is not the security boundary. Existing direct commands continue to work. Group detail buttons remain shared so each authorized member can open a separate, one-use private continuation.

Group access requires the group Chat ID to be registered in `/admin/telegram` and each user’s numeric Telegram ID to be allowlisted. Add a Topic ID when the bot is restricted to a Telegram forum topic. Group order lists contain only order number and status. Order details, tracking inputs and other sensitive values continue in the clicking user’s private chat through an expiring, one-use deep link. Replies to ForceReply prompts are bound to the same user, private chat, prompt message and expiry. Telegram Privacy Mode should remain enabled.

Available commands include `/orders`, `/order NUMBER`, `/pending`, `/paid`, `/packing`, `/shipped`, `/delivered`, `/canceled`, `/refunded`, `/stats`, `/report`, `/status`, `/search QUERY` and `/settings`. Packers can use `/prepare NUMBER`, `/check NUMBER`, `/pack NUMBER`, `/packed NUMBER` and `/track NUMBER CODE`. Operators can use `/confirm NUMBER`, `/note NUMBER TEXT`, `/issue NUMBER TEXT` and `/assign NUMBER USER_ID`. Order lists are paginated and show Persian payment and shipping states. Private order details provide contextual buttons for the checklist, preparation, packing, tracking, notes, assignment, issue reporting, documents and campaign gifts; actions requiring typed data open a bound private prompt. Group lists show only order number and status, and shared detail buttons can be used independently by authorized members. Invalid inputs and missing orders receive Persian explanations and examples. The document menu generates privacy-filtered PDF or JPEG invoices, warehouse and packing lists, payment summaries and financial summaries. PDFs use rasterized Persian text. Checklist callbacks are single-use and expire. Optional checklist enforcement blocks the existing shipment transition until all items are complete. An administrator can record a reasoned exception in the admin page.

The worker uses a persisted circuit cooldown for repeated network errors and rate limits. Message failures retry with exponential delay and respect Telegram's retry-after response. Permanent failures appear in the admin page and can be retried. Check the worker timer, URL, secret, token, bot permissions, chat and topic IDs when delivery fails. A deleted main message is recreated on the next update. Use manual resend to restore an order immediately.

Reports use Tehran time, with daily, weekly and Persian monthly windows. The weekly window runs on Saturday. Reports are generated for the current scheduled window when the worker is running. Missed windows are recovered from a durable cursor, bounded by the retention period and processed in batches.

## Privacy and security

The message formatter uses an allowlist and masks phone numbers. Addresses, postal codes, gateway payloads and tokens are excluded. Admin API mutations require JSON and reject cross-site requests. The webhook checks its secret, chat and operator ID. Callback tokens expire and are consumed once. Financial changes and cancellations remain in the authenticated store panel. Restrict database access and rotate secrets through the deployment process.

## Verification and limitations

Run `npm test`, `npm run lint -- src/telegram src/app/admin/telegram src/app/api/admin/telegram src/app/api/telegram`, `npx tsc --noEmit` and `npm run build`. Live Telegram delivery requires a bot and private group. MongoDB integration tests in this repository may be skipped when a test database is unavailable.

The implementation sends photos individually or in galleries of up to ten images. Gallery failures fall back to individual photos. Tracking can be recorded with /track NUMBER CODE or in the authenticated order panel. Financial approval uses the authenticated order panel. Reports cover sales, discounts, shipping, top products, campaign gifts and available preparation metrics. Some event types require additional source events from the store. Retention expiry is applied to sent queue entries. Audit records are retained indefinitely by default. An administrator may set a retention period of 30 to 3650 days for new audit records. Changing the setting leaves existing expiry dates unchanged. Install the indexes before enabling expiry. Message mappings require a separate retention policy. The database and Telegram API cannot provide exactly-once delivery across a network failure. Live Telegram verification with staging credentials is still required before production approval. MongoDB integration tests use mocked Telegram HTTP.

## Security review

The integration uses encrypted bot credentials, authenticated worker and webhook endpoints, explicit chat and user allowlists, single-use callback tokens, HTML escaping and masked contact data. Administrative operations require an active administrator account. Telegram requests to cancel or return create review records and do not execute financial operations. The webhook records update IDs to suppress repeated deliveries.

The repository-wide audit on 2026-12-21 reported zero findings with both `npm audit` and `npm audit --omit=dev`. Next.js, Mongoose, MongoDB, Sharp and Vitest were updated. The lockfile includes security updates and overrides for Next.js's PostCSS and PrismJS. Review the current results of both audit commands before deployment.

See [MongoDB migration](mongodb-migration.md) for compatibility changes and verification. The existing undici dependency requires Node.js 22.19 or newer. Local verification used Node.js 22.18 and emitted an engine warning.

## خرید و لینک سفارش

در گفت‌وگوی خصوصی، `/shop` منوی خرید عمومی و `/neworder` ساخت سبد برای اپراتور را باز می‌کند. کالا، مدل و تعداد را انتخاب کنید. در سبد می‌توانید تعداد را ویرایش یا کالا را حذف کنید. اپراتور پس از تأیید، لینک قابل ارسال به مشتری می‌گیرد. لینک تا ۲۴ ساعت معتبر است و سبد موجود مشتری را حفظ می‌کند. پرداخت، نشانی، هزینه ارسال، تخفیف و موجودی نهایی در سایت بررسی می‌شوند. لینک به‌تنهایی سفارش یا تراکنش بانکی ایجاد نمی‌کند.

نشانی عمومی HTTPS در `STORE_PUBLIC_URL` لازم است. پس از انتشار، اسکریپت `scripts/telegram-indexes.mjs` را با محیط سرور اجرا کنید و از بخش مدیریت ربات، ثبت وب‌هوک را برای همگام‌سازی فرمان‌های تازه انجام دهید. منوی گروه برای حفظ حریم خصوصی ادامه خرید و ساخت سبد را به گفت‌وگوی خصوصی هدایت می‌کند.

در انتخاب تعداد، دکمه‌های افزایش و کاهش مقدار را تا سقف موجودی تغییر می‌دهند. دکمهٔ مقدار دلخواه برای ورود عدد فارسی یا اعشاری است. سبدهای طولانی صفحه‌بندی می‌شوند و هر ردیف دکمه ویرایش و حذف دارد. اپراتور می‌تواند لینک را کپی یا از طریق تلگرام به اشتراک بگذارد. رنگ دکمه‌ها به نسخه و ظاهر برنامه تلگرام وابسته است.
