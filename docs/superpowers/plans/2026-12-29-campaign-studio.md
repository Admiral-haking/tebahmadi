# Campaign Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the confusing campaign entry path with one complete blank builder shared by the admin panel and Codex, while preserving the existing evaluator, financial ledger, and legacy revisions.

**Architecture:** Add a validated `CampaignBrief` and a lossless adapter to the current versioned `Definition`. Put the guided wizard at `/admin/campaigns`, keep the current editor at `/admin/campaigns/advanced`, and route Codex campaign plans through the same adapter and existing approval flow. Financial activation remains fail-closed when production MongoDB transactions are unavailable.

**Tech Stack:** Next.js App Router, React, TypeScript, Zod, MongoDB, Vitest.

**Spec:** `docs/campaigns/studio-v2-design.md`

## Global Constraints

- Keep campaign amounts in integer toman and timestamps as ISO UTC values entered in `Asia/Tehran`.
- Keep existing `Definition` storage, campaign evaluator, ledger, and historical revisions compatible.
- Keep Codex writes behind the existing administrator approval panel.
- Do not enable financial checkout when `CAMPAIGN_CHECKOUT` is off or MongoDB transactions are unavailable.
- Do not add a prefilled campaign, hardcoded reward list, or test data to production.
- Leave `.codex-attachments/` and unrelated working-tree data untouched.

## Review Focus

- A rule with multiple conditions must preserve all/any behavior after conversion. Test round-trip for both joins.
- A choice group must preserve minimum and maximum selections and per-item quantity. Test compile and reverse conversion.
- A custom gift needs a stable unique SKU and complete stock, supply-cost, and weight values. Test collision and invalid input.
- Old definitions with per-reward conditions that differ must remain editable in the advanced editor. Test that they are routed there rather than silently flattened.
- Production MongoDB without transactions must reject activation before writing a pool. Verify the existing fail-closed integration test and display this state in the builder.

---

### Task 1: Campaign brief contract and adapter

**Files:**
- Create `src/campaigns/brief.ts`
- Create `src/campaigns/brief.test.ts`
- Use `src/campaigns/definition.ts`, `src/campaigns/scenario-fields.ts`, and `src/campaigns/targeting.ts`

**Interfaces:**
- `campaignBriefSchema`, `CampaignBrief`, `newCampaignBrief()`, `toCampaignDefinition(brief)`, and `fromCampaignDefinition(data)`
- `fromCampaignDefinition` returns `{ ok: true, brief }` only for losslessly representable data and `{ ok: false, reason }` otherwise.

- [x] Add tests for blank conversion, all/any conditions, campaign prices, each reward kind, custom gift stock/cost/weight, automatic rewards, and choice minimum/maximum.
- [x] Confirm the contract tests failed before implementation and then passed after implementation.
- [x] Implement the strict Zod contract and deterministic bidirectional adapter. Use `MANUAL-GIFT-${reward.id}` as stable manual-gift SKU and reject duplicates.
- [x] Add invalid-date, duplicate-ID/SKU, unbounded percentage, incomplete gift, quantity, and lossy-definition assertions.
- [x] Run the focused test and confirm it passes.

### Task 2: Guided campaign builder

**Files:**
- Move the current `src/app/admin/campaigns/page.tsx` to `src/app/admin/campaigns/CampaignStudio.tsx`
- Create `src/app/admin/campaigns/page.tsx`
- Create `src/app/admin/campaigns/advanced/page.tsx`
- Create `src/app/admin/campaigns/CampaignBuilder.tsx`
- Create `src/app/admin/campaigns/builder.module.css`
- Use `VariantPicker.tsx`, `TargetingEditor.tsx`, and `Operations.tsx`

**Interfaces:**
- The new page lists saved revisions and selects a `CampaignBrief` for create/edit.
- `CampaignBuilder` edits only the brief and emits a validated brief. Saving converts with `toCampaignDefinition` and calls the existing `/api/admin/campaigns` route.

- [x] Add schema checks for empty drafts, choice bounds and complete definitions. The form remains a small client component, so state-only helpers were not introduced.
- [x] Implement the step flow for details, audience, pricing, conditions/rewards, preview, save and recovery.
- [x] Keep the complete v1 editor reachable at `/admin/campaigns/advanced`.
- [x] Keep financial activation behind the existing operations and transaction-readiness controls; the current activation handler remains authoritative.
- [x] Run focused suites, lint, typecheck, build and diff checks. Signed-in browser verification still needs an administrator session.

### Task 3: Codex campaign brief operations

**Files:**
- Modify `src/assistant-ops/contracts.ts`
- Modify `src/assistant-ops/operations-core.ts`
- Modify `src/assistant-ops/operations.ts`
- Modify `src/assistant-ops/contracts.test.ts`
- Modify `src/assistant-ops/operations-core.test.ts`
- Extend the existing assistant contract and permission tests

**Interfaces:**
- Add `campaigns.preview` with a `CampaignBrief` and synthetic amount, quantity, budget, shipping, and ISO timestamp. It is read-only and returns evaluator trace plus payable amount and rewards.
- Add the `campaign.saveBrief` plan operation with a `CampaignBrief`; execution converts through `toCampaignDefinition` and delegates to the existing save route.
- Existing `campaign.enable`, `campaign.stop`, and `campaigns.list` remain compatible.

- [x] Add schema and permission tests for preview and campaign plans.
- [x] Confirm the new contract tests failed before implementation.
- [x] Implement read preview with a shared service used by the panel and Codex, then map `campaign.saveBrief` to the existing versioned save operation.
- [x] Ensure plan previews omit customer-sensitive data and campaign writes still require panel approval.
- [x] Run MCP tests and the related campaign conversion tests.

### Task 4: User guidance and release verification

**Files:**
- Modify `docs/integrations/codex-assistant-mcp.md`
- Modify `docs/campaigns/architecture.md`
- Modify `docs/campaigns/testing.md`
- Verify routes, tests, and generated production bundle

- [x] Document the Codex product lookup, preview and approval flow.
- [x] Document the production transaction prerequisite without changing server topology or enabling the feature.
- [x] Run campaign unit tests, assistant-operation tests, lint, typecheck, `git diff --check`, and the repository test suite.
- [x] Run the production build. Workspace disk space remained sufficient.
- [x] Review the final diff for preserved history, unchanged variant discount data, and absence of unrelated files.

## Handoff

No production activation is included. Production activation must follow a separately verified replica-set readiness and payment-flow test.
