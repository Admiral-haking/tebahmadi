# Plan: Replace the active payment gateway with Zibal

## Goal

Replace the storefront's new-payment path from ZarinPal with the documented Zibal IPG while retaining enough legacy ZarinPal compatibility to verify already-created historical transactions safely. New payments must be visible only when Zibal is configured and enabled.

## Constraints and decisions

- Use the official Zibal IPG contract: `request`, browser redirect to `start/{trackId}`, and `verify`; the callback is only a lookup signal and never proof of payment.
- Store the app's monetary values in the existing Toman unit. Convert to integer Rials (`Toman * 10`) only at the Zibal boundary and compare the verified amount before finalizing.
- Store Zibal's `trackId` in the existing provider-identity field (`authority`) for compatibility, but label it as a Zibal track ID in metadata and UI.
- Keep callback handling server-side, validate transaction/invoice identity, use an explicit timeout, and never retry a payment request blindly.
- Keep old ZarinPal transactions readable/verifiable, but remove ZarinPal from the new visible/allowed gateway set.
- Keep merchant credentials in environment/settings only; do not add secrets or provider credentials to source.

## Review focus

1. Provider adapter must send the exact documented fields and map provider errors without inventing success.
2. Payment service must be idempotent and amount-safe across request, callback, and verify.
3. Callback parsing must not trust a positive browser parameter without a fresh provider verification.
4. Gateway controls, checkout UI, admin settings, and quality checks must agree on the same active gateway.
5. Legacy transactions and disabled-gateway protections must remain covered by tests.

## Tasks

- [x] Add failing adapter tests for request payloads, Rials conversion boundary, track ID, timeout/error handling, and verify success/failure/amount data.
- [x] Add the Zibal adapter with bounded HTTP requests, documented endpoints, response validation, and no secret logging.
- [x] Add `zibal` to the payment contract, model, schemas, controls, environment presets, admin settings, and quality view; make it the only new permitted gateway.
- [x] Integrate Zibal request and verify branches into the payment service with idempotent reuse, callback path construction, amount validation, and safe failure persistence.
- [x] Add a callback route/page bridge that carries only validated identities to the verification page; update verification parsing and policy.
- [x] Replace the checkout's new default/payment option with Zibal, update labels and campaign links, and preserve legacy ZarinPal records.
- [x] Update focused tests, run the full test suite, type-check, lint, and production build; review the final diff for secrets and unintended gateway exposure.

## Verification commands

```bash
npm test -- --run
npx tsc --noEmit
npm run lint
npm run build
```
