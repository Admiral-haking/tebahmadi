# Staging deployment
Use a staging Mongo database and a staging authentication secret. Run node scripts/campaign-indexes.mjs with MONGO_URI injected through the host environment. It creates campaign revision, order, receipt and expiry indexes without modifying existing commerce records. No commercial data is seeded. Run npm run build followed by npm start.

Keep CAMPAIGN_EVENTS and YALDA_PREVIEW unset by default. In private staging set CAMPAIGN_EVENTS=1 for published information pages. Use YALDA_PREVIEW=1 only for guest poetry testing and authenticated saved-copy previews. Never put commercial data in public messages. Review content rights and rate limiting before wider distribution.

The ledger checks Mongo session and replica set or mongos capabilities before starting transactions. The production topology is unknown. Do not provision real pools. Verify provider callbacks, catalog scope, returns and late settlement in isolation before any release.

Before staging, take a consistent database snapshot covering invoices, transactions, inventory, coupons and campaign collections together. Restore into a separate private database and verify totals and indexes. Confirm replica set or mongos session support with a transaction smoke test. Check the index script twice and verify receipt uniqueness. Use sandbox credentials only. CAMPAIGN_CHECKOUT=1 enables the adapter and sweep in staging. It does not create a pool. Keep background invoice jobs running. Enable one reviewed revision explicitly, compare cart and invoice totals and test stop, cancellation, duplicate payment evidence and partial adjustments. Never point staging workers at production.

## Reservation reconciliation timer

The repository includes a systemd oneshot service and one-minute persistent timer. Set CAMPAIGN_CRON_SECRET in the service EnvironmentFile and keep the Next.js service listening on localhost port 3000, or set CAMPAIGN_RECONCILE_URL to its internal origin. Install both deploy/systemd/tebahmadi-campaign-reconcile files, run systemctl daemon-reload, then enable and start tebahmadi-campaign-reconcile.timer. Check systemctl list-timers and journalctl -u tebahmadi-campaign-reconcile.service. A missing secret fails closed. This job only reconciles existing payment evidence and does not activate a campaign.
