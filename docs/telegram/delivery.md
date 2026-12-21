# Delivery and verification

## Files

New components

- `src/telegram/` contains configuration, encryption, message formatting, documents, Telegram transport, reconciliation, delivery, reports, checklist, webhook handlers and tests.
- `src/app/admin/telegram/page.tsx` contains the Persian administration screen.
- `src/app/api/admin/telegram/route.ts` provides administrator configuration and operations.
- `src/app/api/telegram/webhook/route.ts` and `src/app/api/telegram/worker/route.ts` provide authenticated endpoints.
- `scripts/telegram-indexes.mjs` and `scripts/telegram-worker.mjs` support installation and operation.
- `deploy/systemd/tebahmadi-telegram.service` and `deploy/systemd/tebahmadi-telegram.timer` provide the worker schedule.
- `docs/telegram/README.md` documents architecture, setup, operations and security.

Existing components changed for Telegram

- `middleware.ts` permits the independently authenticated worker and webhook endpoints.
- `src/layout/components/admin-menu.tsx` links the admin screen.
- `src/orders/models/Invoice.ts` stores the atomic event journal.
- `src/orders/services/invoiceService.ts` records lifecycle events and checks optional packing enforcement.
- `src/payments/paymentService.ts` records failed payment events.
- `src/payments/zibalRefundService.ts` and `src/services/accounting/refundService.ts` record refund events.
- `src/campaigns/reconcile.ts` records campaign refund events.
- `src/campaigns/returns.ts` records warehouse receipt events in the inventory transaction.
- `.env.example` contains the Telegram environment settings.

## Verification

Run the following from the repository root

```bash
npm test
npm run lint -- .
npx tsc --noEmit --incremental false
npm run build
npm audit
npm audit --omit=dev
node scripts/telegram-e2e.mjs
```

Telegram-specific tests exercise formatting, encryption, access checks, document generation, reconciliation and a large order. The MongoDB integration test is opt-in through `TELEGRAM_TEST_MONGO_URI`. Use a disposable MongoDB instance because the test drops its randomly named test database. It was also run against a temporary local MongoDB instance with Telegram HTTP mocked.

The refund and warehouse receipt integration tests were also run against a disposable MongoDB replica set using `TELEGRAM_TEST_REPLICA_URI`. A local production-build HTTP smoke test passed 11 checks covering administrator access, cross-site mutation rejection, token masking, worker authentication and webhook authentication and replay. After the dependency upgrades, the full test suite passed 282 tests with 27 skipped in the default environment. All 30 Telegram and GridFS tests passed with disposable MongoDB instances enabled. Lint, TypeScript and the production build passed. The HTTP end-to-end harness also passed using a loopback Bot API mock and a disposable MongoDB instance. Run it after building, with mongod available on PATH. It checks access control, configuration, delivery, topic routing and duplicate prevention. These checks do not include live Telegram delivery.

The queue load test ran against disposable MongoDB with 250 invoices and 500 events. Reconciliation produced 500 jobs and produced no additional jobs on a second pass. This measures queue reconciliation only. It does not measure live Telegram throughput.

## Deployment review

The production dependency audit reported zero findings after upgrades and overrides. The full dependency audit also reported zero findings. Live Telegram delivery, real bot permissions, topic routing and operational load require verification in a staging environment with authorized credentials.

The implementation does not guarantee exactly-once Telegram delivery across a crash between API acceptance and persistence. Legacy integrations without recorded event timestamps cannot reconstruct intermediate transitions. Multi-page invoice images are sent page by page with delivery progress recorded. PDF documents contain all rendered pages. Telegram-side actions requiring financial execution are handled through the authenticated store panel. Audit retention is configurable for new records. Message-map retention requires a separate operational policy.

No production deployment was performed.
