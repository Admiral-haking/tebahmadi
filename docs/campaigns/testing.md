# Verification
Run npm run lint, node_modules/.bin/tsc --noEmit, npm run build and npm test. The complete local run used MONGO_URI=mongodb://127.0.0.1:27861/campaign_test and CAMPAIGN_TEST_REPLICA=1 with a separate single-member campaignDev replica set at 127.0.0.1:27862. Use isolated disposable instances only. Without those switches the database suites skip. The expanded run passed 217 tests in 80 files.

## 2026-12-22 · storefront price snapshot coverage

The local replica-set suite passed 440 tests in 161 files. The campaign index
script ran twice against the isolated database. Next.js 15.5.29 production
build and type validation passed. The full Playwright suite on the production
build passed 47 tests with one intentional duplicate-width check skipped,
across mobile (390 px) and desktop (1440 px). The loopback Zibal fixture journey
verified catalog price display, gift selection, paid invoice persistence,
once-only stock deduction, customer order history, admin order detail, and
the printable receipt's stored paid-line amount. The fixture generated no
external payment. No Zibal sandbox or production campaign was activated.

The later integration run also covers weighted refund suggestions, private
editor draft concurrency, poetry clearance, reading limits and report
aggregation against isolated MongoDB fixtures. Local Chrome checked the Yalda
preview at eight widths, the gift reveal and focus, and draft recovery. At the
time of this earlier run, official Zibal IPG verification had not been
performed. A later safe test-account request and pre-payment verification are
recorded under **Generic event entry and claim race recheck** below; that did
not exercise the refund endpoint.

Ten concurrent draft inserts produced one winner. Six duplicate reservations returned one draw. Six distinct accounts competing for one unit produced one winner. Repeated settlement and release changed balances once. These tests exercise a dedicated pool, not gateway callbacks. Rule tests cover configuration changes, nested predicates, exclusions, locks, replacement, shared stock, pricing and time boundaries.

The original three failures were reproduced on archived 5b2c7aa1b. Carousel tests now check the rendered Persian labels. Footer checks follow the extracted eNAMAD component and still verify that the footer includes it.

Browser verification used local Chrome and isolated Mongo. The admin API returned 401 to a guest, 403 to a customer and 200 to an administrator. The editor was checked at 390 and 1440 px. Paused event HTML omitted the message and contained a Next not-found boundary. Prior guest reading tests covered eight widths, reduced motion and a downloaded PNG. Native mobile sharing, assistive technology, live checkout, production database and external providers remain unverified.

The final browser run verified that saved Persian copy rendered for the editor and was hidden from guests. Two test units at 37 Toman plus 12 shipping yielded 86. Publishing that financial draft was rejected. The synthetic amounts are test inputs only.

## Operational integration run

Next 15.5.7 production build (166 generated pages), ESLint, standalone TypeScript and full Vitest suite passed in the prior verification run. The invoice fixture exercises actual MongoDB writes, stale rollback, duplicate attempt, manual paid evidence, repeat settlement, cancellation, over-refund guard, partial and full restoration. Two distinct attempts raced for one remaining use. Exactly one succeeded and cancellation restored eligibility. Stopping the version rejected the outstanding quote. The replica-set invoice integration test also verifies complete physical receipt is required before full-return restoration, including the final received weight for a per-unit line tracked in grams. On 2026-12-21 the full suite passed (229 passed, 7 skipped); standalone TypeScript and targeted ESLint passed. After the warehouse receipt guard change, the replica-set integration test, standalone TypeScript, targeted ESLint, full Vitest suite (229 passed, 7 skipped), and production build (166 generated pages) passed. The store pricing update adds two focused tests for stocked-variant listing bounds and card starting prices; the full suite then passed with 231 passed and 7 skipped, followed by TypeScript, targeted ESLint and another production build (166 generated pages).

Chrome on the local production build verified the three admin access results, isolated activation, stored cart and customer choice (86 to 81 Toman, synthetic data). No hydration error was reported on rerun. The Yalda section fit widths 320, 360, 390, 430, 768, 1024, 1440 and 1920 with reduced motion. A reading returned 200 and a PNG downloaded. Captures include [studio](studio-1440.png), [workflow](workflow.png), [pricing](pricing.png), [operations](operations.png), [mobile choice](cart-choice.png), [cart](cart-checkout.png), [mobile Yalda](yalda-390.png), [desktop Yalda](yalda-1440.png) and [reading](reading-390.png). No gateway, order-detail, complete reporting or physical-gift screenshot is claimed. Browser probes used temporary local scripts outside the repository.

## Catalog, physical gift and payment pass

219 tests passed in 81 files with both MongoDB switches enabled. The invoice integration scenario uses a local replica set with the actual invoice, status, inventory and payment services. Only the provider boundary and external notifications/sync are simulated. The scenario includes a valid Zibal response, duplicate callback, incorrect Rial amount, late verification after cancellation, shared gift and purchased SKU, insufficient stock, complete return with repeated receipt, and two concurrent SnappPay cancellations. Only one cancellation succeeded. A separate pair of tests checks visibility, priority, expiration and non-increasing prices. No provider sandbox or production access was used.

Local Chrome captures show [conditional product pricing](product-conditional.png), [physical gift choice](physical-gift.png) and [full cart](gift-checkout.png). Values and products are isolated fixtures. These checks do not prove separate external fulfillment, real transfer of funds or correctness across all provider integrations.

Final run after the cancellation concurrency guard passed npm run build, npm run lint, standalone tsc --noEmit, git diff --check and all 219 tests. A repeat Chrome run checked the checkout and product captures above and the [search result card](search-conditional.png). After disabling the isolated pool directly in the test database, a new search navigation no longer displayed the conditional price. No live pool was accessed.

## Finance reporting expansion

The campaign admin daily report and workbook also include a distinct payment-day view grouped by verified invoice `paidAt` in `Asia/Tehran`. It selects only invoices with campaign pool snapshots, includes paid and refunded invoices once per invoice, and reports unique account IDs and snapshot-based Toman amounts. A malformed financial snapshot makes that day's amounts unknown and increments a review count. Legacy campaign invoices without `paidAt` are excluded; they are not assigned an inferred payment date. A replica-set test crosses UTC/Tehran date boundaries, includes a secondary pool component, excludes a non-campaign invoice and checks an invalid snapshot. No production financial configuration or campaign activation is performed.

Verification on 2026-12-22: the report and workbook suites passed on a temporary local replica set (9 tests), the full Vitest suite passed (380 passed, 61 replica-set-dependent tests skipped), TypeScript passed, targeted ESLint passed and the production build passed. The focused Playwright check could not launch in this host: the Playwright browser was absent, and the available Snap Chromium is blocked by `snap-confine` capabilities. No browser assertion is claimed for this addition.

The focused weighted-return, invoice lifecycle and Zibal refund-service suites also passed against a separate temporary replica set (15 tests). Zibal calls were fixtures only; this does not verify the official merchant Sandbox.

Gift return policy coverage: the policy that requires warehouse receipt before any partial or full refund rejects the Zibal request before the provider call, then allows it after the cumulative gift receipt is recorded. The prior full-refund-only policy remains separately covered. Focused policy and refund integration tests passed (11 tests) after the change.

Yalda gift gate recheck: fortune issuance, authenticated account binding, repeat claim, cross-account rejection and checkout evaluation passed on an isolated replica set (7 tests across fortune gate, publication and invoice suites). No production campaign was published.

The campaign daily report now joins ledger rows from a date-limited, indexed range to immutable invoice snapshots and reports gross/net merchandise, campaign discount, shipping subsidy, gift retail value, measured gift cost (or `نامشخص` when a gift cost is missing or estimated), and average order value alongside refunds and budget usage. Funnel telemetry records anonymous visitors, Yalda landing and fortune views, campaign/reward impressions, selection/removal and checkout starts. Event-only days are included. Formula descriptions are shown above the Persian Jalali table and carried into CSV export. The product table groups invoice snapshot lines by SKU and gift rule, sums ordered quantities (including per-unit requested quantities), distinguishes free physical gifts from paid products, and keeps its CSV separate. Its line amounts describe order composition before product-level refund allocation and are not profit or incremental sales. Replica-set integration checks product/gift grouping, financial formulas and visitor deduplication against stored invoices/events; customer cohorts, product-level refund allocation and cross-campaign comparison remain unavailable.

Verification on 2026-12-21: the isolated invoice, report, product/gift and funnel integration passed (1 test); the event index script was run twice against an isolated Mongo database and both TTL/period indexes were observed. Full Vitest passed previously (234 passed, 7 skipped); current product-report integration, TypeScript and targeted ESLint passed. A production build is required after this report addition.

## Zibal-only checkout pass

224 tests passed across 82 files on isolated MongoDB including the replica set. TypeScript, lint and staged index provisioning (two runs on the isolated database) passed. Coverage added for wrong callback identifiers, mismatched provider response IDs, one concurrent draw per account/version, customer history isolation, date-range bounds and Tehran daily ledger aggregation. Provider responses are fixtures. The report UI and the current checkout have not been retested in a browser in this pass.

## Daily limits, locks and poems
The local run passed 225 tests in 82 files. The invoice fixture checks a consumed daily ceiling and a previously reserved selection. Fortune tests check exclusion of disabled poems, an empty selection and an editor-supplied interpretation. Provider sandbox, production telemetry and full browser coverage remain outstanding.

## Customer cohorts and workflow editing

The isolated run passed 270 tests in 100 files with the MongoDB replica-set
checks enabled. TypeScript, ESLint and the production build passed using the
repository lockfile. New checks cover historical payment timestamps, unmatched
customers, filtered order totals, discount double counting and workflow cycles.
The new workflow and reporting interfaces have not been browser-tested in this
pass. No live campaign or payment was activated.

## Product refunds and Excel reporting

Product reports use the original invoice line indexes and count a stacked order
once. Only recorded allocations are attributed to products. Unallocated refunds
are counted per affected paid SKU, so those counts must not be added across
products. Inconsistent allocations are flagged for review. Amounts after
allocated refunds are original line amounts less recorded refunds, before
discount allocation.

The admin Excel export contains daily, product, reward, customer and order
sheets with a guide. It uses literal text cells for catalog strings. The export
rejects more than 1,000 financial versions or 1,000 product or reward rows and
reports query timeouts explicitly. Interactive product and reward tables show
the first 200 rows with a warning. Date ranges remain limited to 93 days.

## Measured pricing, guest checkout and refund policy

The isolated tests cover measured unit conversion, rounding, stacked unit
prices, guest quote and reservation identity, opt-out behavior, versioned
refund policy conflicts, invoice snapshots and Excel workbook contents.
No production campaign or payment was activated.

## Browser integration suite

Build with `npm run build`, then install Chromium with
`npx playwright install chromium` or set `E2E_CHROME_PATH` to an installed
Chromium-compatible executable. Start an isolated local MongoDB replica set
and run `npm run test:e2e` with `E2E_MONGO_URI` set to a **new**, empty database
such as `mongodb://127.0.0.1:27862/e2e_unique123?replicaSet=campaignDev`.
The harness rejects non-loopback URIs and nonempty databases. It never drops
databases or overwrites existing documents. Use a fresh name for each run.
`E2E_PORT` can override the default local application port 3199.

The suite runs the production build at mobile and desktop widths. It seeds
synthetic products and an isolated campaign in that database, signs test
sessions with an ephemeral key, and uses a loopback-only Zibal protocol
fixture. It exercises cart selection, payment verification and repeated
verification without contacting the provider or charging money. It does not
verify the official sandbox, real OTP delivery, or production infrastructure.

The 2026-12-22 run passed all 12 browser cases at 390 and 1440 pixels.
The full Vitest run passed all 356 tests with both standalone and replica-set
fixtures enabled. ESLint, TypeScript and the production build also passed.
Each browser journey uses a separate customer account to preserve
selection-lock isolation.

## Generic event entry and claim race recheck

The latest isolated replica-set run passed 433 tests across 153 files (12
skipped). It covers the generic public event lookup against an active pool,
feature-flag suppression, expired and exhausted pools, and redaction of price
fields. The concurrent fortune-claim test also verifies that a duplicate
account/pool claim cannot make a different reading token appear claimed. ESLint,
TypeScript and the production build passed. A browser rerun was unavailable in
this host because Playwright's Chromium download endpoint returned HTTP 403;
no browser rerun is claimed.

The official [Zibal IPG OpenAPI](https://api.zibal.ir/static/helpdocs/ipg.json)
documents `merchant: zibal` as its test account. Using that account, one
1,000-rial payment request was created and verified before opening the payment
page; Zibal returned code 202 and the adapter reported `paid: false`. No
payment was made and no funds moved. This verifies only the IPG test account.
The official [refund API contract](https://api.zibal.ir/static/helpdocs/platform.json)
requires the platform bearer token and corporate-bank account ID; no merchant
refund credentials were available, so provider-side refund behavior remains
unverified. The Zibal documentation says refunds require corporate banking to
be activated.

## Generic physical-gift checkout browser recheck (2026-12-22)

Using a new disposable local MongoDB replica-set database and the loopback-only
Zibal protocol fixture, Playwright passed the real-cart physical-gift selection
and confirmation journey plus the paid gift-order journey at both 390 px and
1440 px (4 cases). The paid-order case checked the stored order and payment
fixture and did not contact Zibal or transfer funds. This rechecks the generic
gift flow without enabling any production campaign.

## Account cart synchronization

The 2026-12-22 run passed 363 Vitest tests, ESLint, TypeScript, the production
build and 14 browser cases at 390 and 1440 pixels. Browser tests cover guest
cart import, restoration in a separate session, account isolation and clearing
the purchased revision after a fixture payment. Replica-set tests cover
concurrent writes, duplicate operations and preserving a cart edited after
checkout. Payment verification uses the local fixture only.

Account cart addresses are kept in the checkout session and excluded from
shared cart storage. A paid invoice records the cart revision used at checkout.
If that revision has changed, the newer cart is preserved. The existing invoice
maintenance worker retries pending paid-cart cleanup after failures.

The public catalog projection was also checked against an isolated replica set.
The subsequent full run passed 365 tests, ESLint, TypeScript, the production
build and all 14 browser cases. Public feeds and product structured data omit
personalized, shipping-dependent and daily-capped campaign prices.

The account cart also persists confirmed reward choices and their campaign
versions. The browser gift journey checks the saved choice and restores it
after reload. Checkout rejects a different saved selection or campaign version.

## Favorites and catalog pricing

The 2026-12-22 isolated run passed 371 Vitest tests and 16 browser cases,
along with TypeScript, ESLint and the production build. Browser checks at
390 and 1440 pixels cover guest favorites, current campaign prices and
account merging. MongoDB tests cover account isolation and concurrent limits.

## Customer and cart targeting

The isolated run passed 376 Vitest tests and 18 browser cases, plus
TypeScript, ESLint and the production build. Tests cover customer history,
category matching, reference validation, reservation and public price
suppression. Browser checks save a targeting draft at both viewport sizes
without publishing it.

## Yalda gift artwork and information

The isolated run passed 378 Vitest tests, 20 browser cases, TypeScript,
ESLint and the production build. Browser cases verify that the open artwork
loads and that an administrator can save and preview terms and FAQ without
publication. The browser captures are linked from [Yalda](yalda.md).

## Formula editing and public poetry cache

The isolated production build, TypeScript, ESLint, index installation twice
and 432 Vitest tests passed. Playwright passed 43 cases with one duplicate
viewport sweep skipped on desktop. The sweep checks the home, cart and
administrator Yalda preview at 320, 360, 390, 430, 768, 1024, 1440 and 1920
pixels with reduced motion. Formula tests cover arithmetic, bounds,
invalid division and fail-closed rule evaluation. The browser saves a
formula to a draft. Poetry tests cover edition changes, concurrent loads
and approval mismatch. Payment testing used the local Zibal fixture.

## Daily budget contention recheck (2026-12-22)

An isolated replica-set integration test raced two separate customer orders
against a 200-Toman Tehran-day campaign budget. Exactly one 150-Toman reward
reservation was created; the second order received no campaign quote. The
stored pool retained 850 Toman and held 150 Toman. The full replica-set suite
then passed 434 tests across 154 files (12 skipped); ESLint and TypeScript
passed. This test did not change production campaign state.

## Generic event and physical-gift final verification (2026-12-22)

The final isolated Vitest run passed 434 tests across 154 files (12 skipped).
The production build, TypeScript, ESLint and `git diff --check` passed. The full
Playwright run passed 47 cases and skipped one duplicate desktop viewport sweep;
the eight-width responsive sweep runs in the mobile project. Both 390 px and
1440 px projects exercised catalog prices, account and guest carts, physical
gift selection, Zibal fixture checkout, paid-order inventory, refund policy
settings, campaign reports, generic draft preview and authorization. The
disposable local Zibal fixture did not contact Zibal or move funds. An
unauthenticated request for a private event revision received HTTP 404 before
page rendering. No production campaign was enabled.

The official platform OpenAPI contract was fetched and checked for
`POST /v1/account/refund` and `POST /v1/account/refund/inquiry`. The request
uses the successful payment `trackId`, a corporate-bank `accountId`, optional
Rial amount and bearer access token. Zibal's official refund guide says the
service requires corporate banking. The adapter matches this contract and is
covered by fixture tests; provider-side refund remains unverified because no
merchant platform token/account or isolated refund sandbox credentials are
available. Storefront payment remains Zibal-only; this store has no wallet.

## Campaign studio and Codex authoring (2026-12-29)

The guided studio at `/admin/campaigns` and Codex use one validated campaign brief. Preview evaluation is shared through `src/campaigns/preview.ts`, including current gift stock and customer-choice eligibility. Incomplete editor drafts use the existing owner-scoped autosave store. Legacy definitions with advanced fields are routed to `/admin/campaigns/advanced` rather than flattened.

Focused verification for this addition passed the campaign-brief adapter, preview service and assistant contract/permission suites (29 tests). The full repository suite passed 659 tests with 80 skipped across 235 files. `npx tsc --noEmit`, ESLint, `node --check scripts/tab-ahmadi-assistant-mcp.mjs`, the production build and `git diff --check` passed. The MCP stdio handshake and `tools/list` also confirmed the three campaign tools are registered. No signed-in browser or live financial campaign was tested or activated. The production database transaction prerequisite remains unchanged.
