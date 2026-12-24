# Telegram Private and Group Menu Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give authorized Telegram users a clear Persian interactive menu in private chats and registered groups, with role-safe order actions, usable command prompts, and a working packing checklist.

**Architecture:** Keep command metadata and keyboard construction in a small pure module. Integrate it with the existing webhook and callback collection, retaining server-side authorization and keeping customer/order details and typed inputs in private chats. Extend the existing admin webhook operation to register Persian command descriptions for private and group scopes and report command-registration health separately.

**Tech Stack:** Next.js 15 App Router, TypeScript, MongoDB, Telegram Bot API, Zod, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-24-telegram-private-group-menu-design.md`

## Global Constraints

- Use one shared inline-menu design in private chats and registered groups; do not add a persistent Reply Keyboard.
- Keep `viewer`, `packer`, and `operator` roles and check permissions on the server for every command and callback.
- Keep order details and sensitive inputs in private chats; group order lists show only order number and status.
- Do not add a database migration; reuse `telegram_callbacks` and its existing TTL index.
- Keep Telegram Privacy Mode enabled and respond in groups only for registered destinations, authorized users, explicit commands, or replies to bot prompts.
- Register Persian command descriptions for `all_private_chats` and `all_group_chats` without making webhook registration fail silently when command registration fails.

## Review Focus

- A viewer clicking a group action must not consume a one-time operator/packer callback; test denial alert and callback preservation.
- A reply to a ForceReply prompt from another user, chat, topic, or after expiry must not run or consume the pending action; test each binding and expiry.
- Group `/order`, `/track`, and other sensitive input must not expose order/customer information; test a registered group invocation and private continuation.
- Checklist buttons must stay bound to the current order contents and become visibly checked after each accepted tap; test stale hashes and message markup refresh.
- `setMyCommands` failure must be visible independently while webhook registration reports its own result; test both success and partial failure.

---

### Task 1: Define command registry and role-aware menu keyboards

**Files:**
- Create: `src/telegram/menu.ts`
- Test: `src/telegram/menu.test.ts`

**Interfaces:**
- Produces `type TelegramRole = "viewer" | "packer" | "operator"`.
- Produces `type MenuPage = "home" | "orders" | "fulfillment" | "reports" | "help"`.
- Produces `commandDefinitions`, each containing the Telegram command name, Persian description, and minimum role.
- Produces `menuKeyboard(role: TelegramRole, page: MenuPage, group: boolean): { inline_keyboard: Array<Array<{ text: string; callback_data?: string }>> }`.
- Produces `parseMenuCallback(data: string): { page: MenuPage } | { action: "order" | "search" | "check" | "track" | "note" | "issue" | "assign" | "settings"; orderNumber?: string } | null`.

- [x] **Step 1: Write tests** for all page keyboards, viewer/packer/operator visibility, callback allowlisting, and rejection of malformed or oversized callback data.
- [x] **Step 2: Run the focused test** with `npx vitest run src/telegram/menu.test.ts` and confirm it fails because the module is missing.
- [x] **Step 3: Implement** command metadata, Persian labels/descriptions, role-aware page builders, and strict callback parsing in `src/telegram/menu.ts`; group keyboards may show shared controls, with authorization deferred to the webhook.
- [x] **Step 4: Run the focused test** and confirm all menu tests pass.

### Task 2: Add secure private input prompts and interactive webhook menu

**Files:**
- Modify: `src/telegram/webhook.ts`
- Modify: `src/telegram/checklist.ts` only if a small helper is needed to map stored checklist state to keyboard rows
- Modify: `src/telegram/webhook.test.ts`
- Create: `src/telegram/menu-flow.test.ts`

**Interfaces:**
- Consumes the `TelegramRole`, `MenuPage`, `menuKeyboard`, and `parseMenuCallback` exports from Task 1.
- Uses `telegram_callbacks` documents with chat, topic, operator, action/input type, expiry, order ID where relevant, and the ForceReply prompt message ID for bound replies.
- `/start`, `/menu`, and `/help` render the home menu. Menu callbacks edit the originating message when possible and always answer callback queries.

- [x] **Step 1: Add failing webhook tests** for home/menu navigation in private and group, `@botusername` command parsing, role-specific actions, and unknown callback rejection.
- [x] **Step 2: Add failing input tests** for private ForceReply flows, mismatched user/chat/topic/reply message and expired records; assert rejected inputs do not consume pending actions.
- [x] **Step 3: Implement menu callback routing** with server role checks, clear alerts for insufficient roles, and no callback consumption before authorization.
- [x] **Step 4: Implement private input state** for `/order`, `/search`, `/track`, `/issue`, `/note`, and `/assign`; store a bound pending action, send ForceReply with a Persian example, validate the reply, and atomically consume only a matching, unexpired action.
- [x] **Step 5: Implement group privacy behavior** so a sensitive group command gets a short reply with a URL button to the bot’s private deep link, and a sensitive menu callback opens the same deep link through `answerCallbackQuery.url`. Both carry a short, one-use action nonce bound to the original user; private `/start` continuation rejects other users. Do not echo order numbers or other arguments into bot replies in the group.
- [x] **Step 6: Replace silent command failures** with Persian usage examples, not-found messages, and invalid-input explanations; preserve existing command semantics and role gates.
- [x] **Step 7: Implement `/check <order-number>`** using `checklistLabels` and `checklistHash`; create one-time buttons for each current item, update the corresponding checklist record, refresh the keyboard after a successful tap, and reject stale order/hash callbacks.
- [x] **Step 8: Add the help/settings menu behavior**: show concise Persian command examples and a link to `${STORE_PUBLIC_URL}/admin/telegram` protected by the existing site login; keep `/settings`’s existing text fallback when no valid public HTTPS base URL is configured.
- [x] **Step 9: Run** `npx vitest run src/telegram/menu.test.ts src/telegram/menu-flow.test.ts src/telegram/webhook.test.ts` and confirm private/group, role, privacy, input-binding, and checklist cases pass.

### Task 3: Make existing order callbacks role-safe

**Files:**
- Modify: `src/telegram/webhook.ts`
- Test: `src/telegram/webhook.test.ts`

**Interfaces:**
- Existing `act:`, `doc:`, `confirm:`, and `pack:` callback data formats remain valid for queued order notifications.
- Authorization failures answer the clicking user with `answerCallbackQuery` and leave callback records available for an authorized user where the action is shared.

- [x] **Step 1: Add failing regression tests** for a viewer clicking shared `act:` actions, a packer clicking operator-only actions, and a permitted operator/packer completing the same action afterward.
- [x] **Step 2: Implement pre-consumption authorization** by inspecting the action record and required role before atomic deletion; bind user-specific callbacks to their operator and retain atomic one-time consumption for allowed clicks.
- [x] **Step 3: Run** `npx vitest run src/telegram/webhook.test.ts src/telegram/fulfillment.test.ts` and confirm both regression and existing callback behavior pass.

### Task 4: Register Persian Bot API commands and expose sync health

**Files:**
- Modify: `src/app/api/admin/telegram/route.ts`
- Modify: `src/app/admin/telegram/page.tsx`
- Create: `src/app/api/admin/telegram/route.test.ts`

**Interfaces:**
- Consumes `commandDefinitions` from Task 1.
- `POST action=webhook` sets the webhook and then registers commands using `setMyCommands` for `{ type: "all_private_chats" }` and `{ type: "all_group_chats" }`.
- Response retains `ok` and adds `webhookConfigured` and `commandsConfigured` with a safe Persian error/status field that never includes the bot token.
- GET may expose the last command-sync outcome if persisted; persistence is not required for this plan if the action response and UI are sufficient.

- [x] **Step 1: Add failing tests** for successful webhook plus both command scopes, webhook success with command-registration failure, and webhook failure.
- [x] **Step 2: Implement command registration** using Persian descriptions and distinguish webhook result from command-sync result; avoid logging or returning credentials.
- [x] **Step 3: Update the admin UI** so “ثبت وب‌هوک” reports webhook and command-menu outcomes separately and provides a clear retry instruction when only command registration fails.
- [x] **Step 4: Run** `npx vitest run src/app/api/admin/telegram/route.test.ts` and confirm partial failures remain visible.

### Task 5: Verify the full Telegram interaction surface

**Files:**
- Modify: `src/telegram/webhook.test.ts` and related focused tests from prior tasks
- Modify: `src/telegram/menu-flow.test.ts`
- Modify: `docs/telegram/README.md`

- [x] **Step 1: Add end-to-end mocked webhook coverage** for private and group chats, registered topics, each role, `/command@botusername`, private continuation links, ForceReply bindings, stale checklist callbacks, and command-registration partial failure.
- [x] **Step 2: Run** `npx vitest run src/telegram src/app/api/admin/telegram` and resolve all failures caused by this feature.
- [x] **Step 3: Run** `npm run lint`, `npx tsc --noEmit`, and `git diff --check`.
- [x] **Step 4: Update** `docs/telegram/README.md` with menu commands, role behavior, group privacy, private-input flow, and the fact that group access still requires a registered Chat ID and authorized user.
- [x] **Step 5: Review** the final diff and verify only Telegram menu files plus the plan/spec/docs and feature tests are staged for any later commit; preserve all unrelated pre-existing modifications.

### Task 6: Complete order discovery and contextual actions in both chat types

**Files:**
- Modify: `src/telegram/menu.ts`
- Modify: `src/telegram/webhook.ts`
- Modify: `src/telegram/menu.test.ts`
- Modify: `src/telegram/menu-flow.test.ts`
- Modify: `docs/telegram/README.md`

- [x] **Step 1:** Add recent, payment, preparation, shipping, delivery, cancellation and refund queues with Persian labels and registered command descriptions.
- [x] **Step 2:** Add paginated order controls that edit the current menu message; keep shared group detail actions reusable by each authorized member and carry each selected order into that member’s one-use private continuation.
- [x] **Step 3:** Add contextual detail actions for preparation, checklist, packing, tracking, notes, issue reporting, assignment, documents and gifts; reject stale or ineligible order actions with a clear Persian response.
- [x] **Step 4:** Add clear not-found and format responses, return navigation for report/status results, and update the operations guide.
- [x] **Step 5:** Verify focused Telegram flows, full test suite, lint, typecheck, `git diff --check`, and production build.

## Deployment Notes

- Do not deploy group interaction until a real group Chat ID is added through the Telegram admin panel; no group Chat ID is currently available.
- First verify the existing private chat with the configured bot, then verify the group in a registered test destination.
- Keep live bot credentials out of source, tests, logs, plan files, and user-facing output.
- Production commit/push/deploy should include only reviewed feature files; the worktree contains unrelated pre-existing changes and is ahead of its remote branch.

## Completion

- Focused Telegram suite: 5 files passed, 64 tests passed.
- `npm test -- --reporter=dot`: 145 files passed, 29 skipped; 476 tests passed, 65 skipped.
- `npm run lint`, `npx tsc --noEmit`, `git diff --check`, and `npm run build`: passed.
- Live Telegram verification was not run; a real group Chat ID is not configured in this worktree.
