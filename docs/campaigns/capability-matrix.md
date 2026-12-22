# Pre-integration audit

## Latest generic event and gift verification, 2026-12-22

The final isolated Vitest run passed 434 tests across 154 files (12 skipped).
The production build, TypeScript, ESLint, and all 47 active Playwright cases
passed; one duplicate desktop viewport sweep was skipped because the same
eight-width check runs in the mobile project. Browser coverage includes
catalog prices, guest/account carts, physical gift choice, local Zibal fixture
payment, inventory persistence, refund-policy configuration, reports, and
private generic event previews. Private previews are rejected with HTTP 404
before streaming for unauthenticated visitors. No production campaign was
activated. See [testing](testing.md) for exact conditions.

The official Zibal refund contract is available and the local adapter matches
its platform endpoints. Provider-side refund execution remains unverified
because merchant platform access and an isolated refund sandbox are not
available. Zibal requires corporate banking for refunds; no store wallet is
implemented or used.

## Verification update, 2026-12-22

The isolated suite passed 411 tests, TypeScript, ESLint, the production build
and 32 mobile/desktop browser cases. The optional Yalda fortune gate binds a
server-issued reading to an authenticated account and is checked during checkout.
Its concurrent claims and login continuity were tested against local MongoDB.
Public catalog pricing is prohibited for gated campaigns. The security review
and runtime instrumentation are documented in [security audit](security-audit.md)
and [performance report](../performance/optimization-report.md).
Official Zibal sandbox access, production topology and commercial poetry rights
remain unverified. No production campaign was activated.
Inspection of the working tree before checkout changes, 2026-12-21.

## Verification update, 2026-12-22, workflow routes

The isolated suite passed 440 tests, TypeScript, ESLint, the production build,
and 47 browser cases. One desktop-only duplicate viewport sweep is skipped
because the same eight-width sweep runs in the mobile project. The map now
creates and displays forward-only group routes. Administrators can set ordered
conditions on earlier rule selection and a final default route in either the
map or form. Checkout evaluation and replica-set reservation tests confirm the
selected route is the route persisted and reserved. No production campaign was
activated. Zibal's official merchant sandbox, production database topology,
and production-origin telemetry remain unverified.

| Capability | Initial status | Evidence |
|---|---|---|
| Persistence | Verified locally in prior suite | store.ts appends revision IDs and tracks live pointers |
| Engine | Partial | evaluate.ts uses numeric inputs and 17 policies, no cross-campaign execution |
| Admin | Partial | page.tsx stores drafts and simulates, publication blocks financial data |
| Storefront | Partial | events render messages, Yalda runs under preview flag |
| Pricing | Missing | computePricing only considers catalog, coupon and shipping |
| Cart | Missing | priceCartAction has no promotion state, stale requests can win |
| Checkout | Missing | executeInvoiceCreation does not call ledger |
| Inventory | Partial | existing invoice stock deduction and separate pool units |
| Payments | Missing | finalizeSuccessfulPayment updates transaction and invoice only |
| Refund | Missing | invoice transitions restore merchandise and coupon only |
| Reporting | Missing | revision history only |
| Performance | Partial | public timing available, origin telemetry unavailable |
| Security | Partial | permissions checked on admin mutations, no operational checkout controls |
| Automation | Missing | no reconciliation runner |
| Deployment | Blocked | production topology, provider test credentials and poetry rights unverified |

## After integration, 2026-12-21

Verified means observed locally under the conditions in [testing](testing.md). No production activation.

| Capability | Status | Evidence and boundaries |
|---|---|---|
| Persistence | Verified locally | Invoice snapshot, pool, ledger and refund adjustments exercised on replica set. Index script ran twice. |
| Domain engine | Verified locally for checkout subset | Shared evaluate.ts, priority ordering and explicit cross-pool stacking. Each contributing pool has its own reservation. |
| Admin | Implemented, partially browser-verified | Operations, SKU picker, ordered workflow, typed relationships, forward-only conditional group routes, zoom, pan, reusable blocks, draft autosave and revision history. The shared form and map save the same route configuration. |
| Storefront | Implemented, partially browser-verified | Guest fortune, PNG, authenticated choice, gift reveal, persisted selection locks and physical gift choice in cart. Yalda appearance and featured variants can be edited in the studio. The featured catalog loader is verified against an isolated database. |
| Pricing | Implemented, broad local journey verified | Shared active-campaign catalog price map feeds home, category/list/search aggregations, product details and variants, related items, favorites, cart availability/suggestions, and Torob/Zarebin feeds. Listing min/max bounds, sort order, filters and card starting price ignore out-of-stock variants. Public feeds and product structured data only claim guest-eligible prices without personal rules or shipping benefits; daily caps are checked against the ledger. The invoice service revalidates the database price and campaign quote before payment. Browser E2E verifies the paid line snapshot in customer order history, admin order detail and printable receipt. Other display combinations remain unverified; final amounts remain server evaluated. |
| Cart | Verified locally for account sync | Server quote and selection in CartSummary. Authenticated carts and confirmed reward choices persist per account with revision checks and idempotent operations. Checkout compares choices and campaign versions with the server quote. Guest carts merge once; account changes are isolated. Checkout clears only the paid cart revision, preserving later edits and saved lines. See [testing](testing.md). Other drawer and mutation combinations remain unverified. |
| Checkout | Verified locally for subset | Real invoice service rejects stale tokens, reuses attempt key and prevents concurrent cap overrun. Local Zibal fixture E2E verifies a paid physical-gift order, repeated callback, once-only inventory deduction, and the same stored line amount in customer history, admin detail and receipt print content. Official Zibal merchant sandbox and real payment/refund remain unverified. |
| Inventory | Partial | Paid stock deduction, cancellation restoration, physical gift stock checks, and cumulative warehouse receipt are integrated. `receiveLine` accepts fixed counts and per-unit quantities, converts returned weight/volume to the inventory tracking unit, and is transactionally idempotent under repeated acknowledgements. Local replica-set coverage exercises 0.125 kg returned against gram-tracked stock and concurrent duplicate receipts. Live warehouse and external stock sync remain unverified. |
| Payment | Implemented, provider unverified | Zibal verification and historical SnappPay cancellation use stubbed provider adapters with real invoice and transaction services. Late conflicting receipts require manual investigation. |
| Refund | Implemented locally, provider unverified | The [Zibal workflow](zibal-refunds.md) requests full or partial refunds through the documented corporate banking API and reconciles provider inquiry before recording completion. A durable invoice lock prevents concurrent requests and manual campaign adjustments while a request is pending. Campaign allocations use invoice line/shipping snapshots. Administrators can require physical gifts to be received before any refund or only before a full refund. Full campaign returns require complete warehouse receipt for all lines. Replica-set tests use a provider fixture. Official sandbox and merchant access remain unverified. No wallet exists in this store. |
| Reporting | Partial | Daily report and CSV include anonymous per-day visitor counts, landing/fortune views, campaign and reward impressions, reward selections/removals, checkout starts, settled orders/customers, payable/refunds, gross and net merchandise, campaign discounts, shipping subsidy, gift retail value, measured gift cost when reliably stored, average order value, and net campaign budget use. A separate payment-day view groups campaign invoice snapshots by verified `paidAt` in Tehran time, and is included in the daily workbook export. A product/physical-gift table and CSV aggregate quantities and stored invoice-line amounts from paid or refunded campaign invoice snapshots. Event counts are directional and cookie-based; the funnel report remains reservation-day grouped. Legacy invoices without `paidAt` are excluded from payment-day reporting, and malformed monetary snapshots are flagged rather than summed. Customer cohorts, cross-campaign comparison, explicit product-level refund allocation and multi-sheet Excel exports are available. Product amounts after allocated refunds exclude discount allocation; unallocated and inconsistent refunds are flagged. Attributed sales are not claimed as incremental revenue; profit is not reported without trustworthy costs. |
| Performance | Partial | [Measurements](../performance/latency-report.md). Origin diagnosis blocked by missing telemetry. |
| Security | Partial | Role checks observed, invalid financial configurations rejected. No independent audit. |
| Automation | Partial | Request-time schedule, bounded reservation sweep, optional scheduled report snapshots and read-only scheduled budget, reservation and gift mapping diagnostics. Physical warehouse counts and manual financial corrections remain external. |
| Deployment | Blocked | Production topology, provider sandbox and poetry clearance unverified. Keep financial flag off. |

### Implementation map

- src/campaigns/{catalog,catalog.test,gifts,checkout,ledger,reconcile,invoice.integration.test}.ts and scripts/campaign-indexes.mjs
- src/app/api/admin/campaigns/checkout/route.ts and src/app/admin/campaigns/{Operations,VariantPicker,Workflow,page}.tsx
- src/app/(public)/cart/actions.ts, src/components/cart/{CartSummary,CartProvider}.tsx, src/orders/{services/invoiceService,models/Invoice}.ts
- src/payments/paymentService.ts, src/views/admin/orders/detail.tsx and src/views/orders/index.tsx
- src/observability/store-timing.ts, src/lib/{cache,mongoose}.ts and src/seo/services/metadataGenerator.ts
- src/app/(public)/yalda and public/images/yalda-table.svg

- src/views/{home/components/loaders,store/components/product-loader,product/data}.ts, product detail and related components, src/components/product/card.tsx
- src/orders/services/cartAvailabilityService.ts, src/components/cart/{CartLineItem.tsx,cart-availability.ts}, src/payments/snappPayCalc.ts

## Zibal scope update

New storefront payments use Zibal exclusively. Other providers and a wallet are outside the current scope. Historical modules remain in the repository. The public refund contract was inspected, but no merchant sandbox or live refund was verified. The server checks callback identity before handling paid retries. Browser redirect status does not authorize cancellation. Uncertain outcomes require independent reconciliation. Campaign activation remains off unless an administrator deliberately publishes an enabled campaign and the deployment feature flag is set; no production activation was performed.

Random and weighted policies now use a persisted per-account ticket for each version. The TTL index in scripts/campaign-indexes.mjs expires these tickets after the campaign ends. The evaluator reads paid invoice count, sum of invoice totals and redeemed uses when requested by rules. Locked groups reuse prior reserved and redeemed choices for the same customer and version. The new daily accounting view covers the latest 20 versions, with a 93-day maximum range and CSV. This does not cover visitor analytics or line-level return allocation.

## Current implementation boundaries

The [weighted refund suggestion](warehouse-fa.md) uses cumulative warehouse
receipts, paid merchandise and historical allocations. It is an optional
administrator-reviewed calculation. The Zibal request still validates its
amount and line caps independently. Official provider sandbox verification
remains dependent on merchant access.

The refund preview and Zibal partial-refund validation now use the same
paid-line allocation. Product-specific savings are deducted first, then
remaining order discounts are distributed with integer rounding. Incomplete
or inconsistent historical campaign snapshots require review. The public
product list and Azkivam feed also use guest-eligible catalog prices.

Product reports, CSV and Excel now show paid line amounts after product and
order discounts and the net after recorded refunds. They use the same
largest-remainder allocation as weighted refund suggestions. Missing
historical pricing, inconsistent allocations and unallocated refunds are
shown as unknown where the corresponding net cannot be established.

The workflow editor now has server-side private autosaves and recovery.
[Yalda publication](yalda.md) has configurable homepage and floating entries,
an interactive gift reveal leading to the real cart, and a corpus fingerprint
clearance gate. Opening the artwork alone does not grant a reward. When the
admin enables the fortune gate, a server-issued reading is bound to the signed-in
account; the shared cart and checkout evaluator then applies configured eligible
gifts and rewards. The guest reading, account binding, repeat claim, cross-account
rejection and checkout gate passed replica-set tests. Preview requires an
administrator. Commercial poetry rights and live MongoDB topology still need
verification before activation.

Campaign comparison supports two to five slugs, up to 20 versions each and
93 days. It shows visitor-days, not distinct people over the entire period.
Daily report snapshots can now be scheduled in the admin panel and are
generated by the existing reconciliation timer. This is disabled by default
and does not send messages. The daily report also provides period-deduplicated
new, returning and unknown customer cohorts with CSV. Classification compares
the first paid campaign invoice in the reservation-date range with all paid or
refunded store invoices for the customer. It uses recorded payment timestamps,
with invoice ID as a deterministic tie breaker. Missing timestamps remain unknown
where chronology cannot be established. Inconsistent customer links are counted
separately. Reports reject more than 10,000 customer groups or queries exceeding
four seconds rather than returning partial counts. Run the index script before
using this report.

The order drill-down filters whole paid or refunded orders by product SKU,
customer ID, reward ID and invoice status. Its totals include all lines of
matching orders. Product savings and additional campaign savings are shown
separately. The daily report shows total campaign merchandise savings once.

The workflow canvas now edits groups, rules, nested conditions, formulas and
actions using the same draft definition. Branches can be moved without cycles,
and the shared evaluator provides live scenario results. Administrators can
save and archive reusable rules. External rule links are deliberately removed
when a block is reused and can be configured after insertion. The editor
remains lazy-loaded and form editing is still available.

## Cross-campaign integration

Checkout supports explicit opt-in stacking in priority order, with exclusive
behavior as the default. Each campaign reserves and settles its own budget,
and the invoice keeps component snapshots. The local replica-set test covers
stacked pricing, settlement, partial refunds, report attribution and missing
reservation detection. Reports deduplicate orders across selected pools.
Public prices remain conditional display hints. Run the index script before
deployment. Production origin telemetry remains unverified. The workflow is a
bounded forward-only graph and does not run arbitrary code. No campaign was
activated.

## Measured and guest catalog prices

Catalog price rules now support fixed and measured variants. Measured savings
use the catalog price unit and the same quantity conversion and line rounding
as invoice creation. The store, product detail, cart hints and feeds show the
configured unit where available. Guest checkout can use an explicitly enabled
public price-only campaign. Its configuration must have public catalog display,
no personalized rules, shipping benefit or per-customer limit. The actual
reservation still uses the order account and the normal budget transaction.
Guest pricing and refund suggestions remain disabled by default.

Public catalog prices are evaluated in priority order against each pool's
remaining budget for one unit. An unaffordable reduction is skipped. Daily
limits use a single batched ledger lookup for the current Tehran business day,
shared with checkout. The cart and checkout revalidate the entire quantity,
shipping and current budgets. Catalog callers without customer context never
publish personalized pricing.

## Browser integration verification

The local production build passed mobile and desktop journeys for guest
browsing, administrator-only Yalda preview and PNG download, authorization,
physical gift selection, checkout through a loopback Zibal fixture, repeated
verification, and admin refund-policy saving. The browser checks confirm
paid invoice and transaction state and no duplicate stock deduction. Official
Zibal sandbox access, real OTP delivery and production infrastructure remain
unverified. The test campaign exists only in an isolated local database.

## Customer and cart targeting

Versioned targeting lets an administrator select named customers, purchase
history cohorts, SKUs and exact product categories. Customer criteria are
ORed, cart criteria are ORed, and both sets must match when configured.
Product criteria qualify the order, while configured rules determine the
benefits applied to it. Categories do not implicitly include descendants.
The new/returning distinction uses the existence of a paid or refunded invoice.
Targeted campaigns cannot publish public catalog prices or guest prices.
Checkout and simulation share the targeting decision. Reference validation
runs before financial activation, which remains a separate operation.
