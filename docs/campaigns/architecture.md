# Campaign architecture
The Persian studio at /admin/campaigns calls /api/admin/campaigns. The API checks the existing database-backed promotions:write permission. Publication and pause also require the admin role. GET reads summaries, history or a revision. POST accepts save, publish, pause or simulate. Responses are private and uncached.

The Zod schema, pure evaluator, revision store and transaction ledger are separate modules in src/campaigns. The editor never determines a payable total. Only /events/[slug] reads live event content when CAMPAIGN_EVENTS=1. It reads a projected live pointer, then caches at most 64 immutable validated definitions per process. A draft preserves the published pointer. Pause clears it. When enabled, catalog pages read a projected public price map once per React request. Editor components remain restricted to administration.

The original guest fortune route remains separately gated. Only informational campaigns with deterministic automatic actions and no customer conditions can publish. Financial checkout has its own server flag and per-version admin enablement. See [reconciliation](reconciliation.md). See [release boundaries](deployment.md).
