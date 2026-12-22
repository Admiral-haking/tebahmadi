# Staging deployment

For Zibal corporate banking refunds, follow [the Persian setup guide](zibal-refunds.md). The feature is disabled until configured by an administrator. Verify the provider account and isolated reconciliation before enabling requests.
Use a staging Mongo database and a staging authentication secret. Run node scripts/campaign-indexes.mjs with MONGO_URI injected through the host environment. It creates campaign revision, order, receipt and expiry indexes without modifying existing commerce records. No commercial data is seeded. Run npm run build followed by npm start.

Keep CAMPAIGN_EVENTS and YALDA_PREVIEW unset by default. In private staging set CAMPAIGN_EVENTS=1 to collect anonymous campaign funnel events for active campaign pools. The browser receives a random HttpOnly visitor cookie; only its SHA-256 digest is stored with event type, campaign/version and expiry. Set CAMPAIGN_EVENT_RETENTION_DAYS to 93–730 days (default 180); the API falls back to 180 for invalid values. Install the event-period and expiry indexes with the idempotent index script. Use YALDA_PREVIEW=1 only for guest poetry testing and authenticated saved-copy previews. Never put commercial data in public messages. Review content rights and rate limiting before wider distribution.

The ledger checks Mongo session and replica set or mongos capabilities before starting transactions. The production topology is unknown. Do not provision real pools. Verify provider callbacks, catalog scope, returns and late settlement in isolation before any release.

Before staging, take a consistent database snapshot covering invoices, transactions, inventory, coupons and campaign collections together. Restore into a separate private database and verify totals and indexes. Confirm replica set or mongos session support with a transaction smoke test. Check the index script twice and verify receipt uniqueness. Use sandbox credentials only. CAMPAIGN_CHECKOUT=1 enables the adapter and sweep in staging. It does not create a pool. Keep background invoice jobs running. Enable one reviewed revision explicitly, compare cart and invoice totals and test stop, cancellation, duplicate payment evidence and partial adjustments. Never point staging workers at production.

## Reservation reconciliation timer

The repository includes a systemd oneshot service and one-minute persistent timer. Set CAMPAIGN_CRON_SECRET in the service EnvironmentFile and keep the Next.js service listening on localhost port 3000, or set CAMPAIGN_RECONCILE_URL to its internal origin. Install both deploy/systemd/tebahmadi-campaign-reconcile files, run systemctl daemon-reload, then enable and start tebahmadi-campaign-reconcile.timer. Check systemctl list-timers and journalctl -u tebahmadi-campaign-reconcile.service. A missing secret fails closed. This job only reconciles existing payment evidence and does not activate a campaign.

## Account carts

Authenticated carts use the `account_carts` collection with the account ID as
the unique `_id`. No address is stored there. The index script also creates
`paid_account_cart_cleanup` on invoices. Keep the invoice maintenance scheduler
enabled on a worker so pending paid-cart cleanup can be retried. A cart changed
after checkout is preserved and the invoice cleanup status is `changed`.

## Search indexes

Before enabling search on a new database, review the existing text indexes
and the index-build load window. Run `node scripts/search-indexes.mjs` with
the intended `MONGO_URI` in the environment. Repeating it preserves compatible
indexes. An incompatible text index requires manual review. The script never
drops indexes or modifies documents.
