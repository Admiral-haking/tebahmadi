# Telegram Order Messages and Site SEO Implementation Plan

> **For agentic workers:** Follow the repository's existing tests and conventions. Execute the tasks in order and verify each task before continuing.

**Goal:** Make Telegram order updates readable as one evolving order card and improve consistent technical SEO coverage across public site pages.

**Architecture:** Keep the existing durable Telegram outbox and stable per-order message. Add routine event context to the order card and reserve standalone messages for urgent incidents. Reuse the shared SEO metadata generator for public pages, normalize metadata centrally, and test route policy and sitemap output without inventing product claims.

**Tech Stack:** Next.js App Router, TypeScript, MongoDB, Telegram Bot API, Vitest.

**Spec:** User request on 2026-12-30 and existing Telegram/SEO patterns in `src/telegram` and `src/seo`.

## Global Constraints

- Keep Telegram customer-data visibility governed by existing destination settings and roles.
- Preserve the current durable outbox, retry, and message-receipt behavior.
- Keep private and transaction-specific pages out of search indexes.
- Do not invent product efficacy claims or rewrite database-backed product copy without reviewing the source content.
- Do not add a dependency for metadata formatting or Telegram rendering.

## Review Focus

- Coalesced or repeated routine order events must still appear on the current order card.
- Urgent payment, inventory, and shipment incidents must remain visible.
- A deleted or uneditable Telegram message must not silently lose current order details.
- Query parameters and malformed canonical inputs must not create indexable duplicate URLs.
- Private routes and preview routes must remain noindex.

---

### Task 1: Structure Telegram Order Updates

**Files:**
- Modify `src/telegram/order.ts` to render compact status and latest-event sections while preserving the existing privacy controls.
- Modify `src/telegram/worker.ts` to include coalesced routine events in the card and avoid extra routine reply messages. Keep urgent incident replies.
- Test `src/telegram/order.test.ts`, `src/telegram/worker.test.ts`, and existing notification tests.

- [x] Add failing tests for latest-event rendering and one-message routine delivery.
- [x] Run the focused tests and confirm they fail for the expected behavior.
- [x] Implement the minimal formatter and worker changes.
- [x] Run the focused tests and existing Telegram notification tests.

### Task 2: Normalize Shared SEO Metadata

**Files:**
- Modify `src/seo/services/metadataGenerator.ts` to normalize whitespace, bound title and description lengths, and produce stable canonical URLs.
- Add `src/seo/services/metadataGenerator.test.ts` for title, description, canonical, noindex, and Open Graph behavior.

- [x] Add failing tests for normalization, canonical query removal, and noindex precedence.
- [x] Run the focused SEO tests and confirm expected failures.
- [x] Implement shared normalization with the existing brand and URL helpers.
- [x] Run metadata tests and type checking for the SEO module.

### Task 3: Complete Public Route SEO Coverage

**Files:**
- Update `src/app/(public)/events/[slug]/page.tsx`, `src/app/(public)/yalda/page.tsx`, `src/app/(public)/page/[slug]/page.tsx`, `src/app/(public)/favorites/page.tsx`, and `src/app/(public)/social/page.tsx` to use consistent metadata and correct indexing policy.
- Modify `src/app/sitemap.ts` to use valid source update timestamps and deduplicate normalized public URLs.
- Add or update route and sitemap tests where the existing test setup supports the route.

- [x] Add tests for preview/private noindex and canonical route behavior.
- [x] Run the focused tests and confirm expected failures.
- [x] Implement route metadata and sitemap corrections.
- [x] Run route, sitemap, and SEO tests.

### Task 4: Full Verification

- [x] Run `npm test`.
- [x] Run `npm run lint`.
- [x] Run `npx tsc --noEmit`.
- [x] Run `npm run build`.
- [x] Run `git diff --check` and inspect the final diff for scope, privacy, and missing coverage.
