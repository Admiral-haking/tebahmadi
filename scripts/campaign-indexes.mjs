import { MongoClient } from "mongodb";
if (!process.env.MONGO_URI) throw Error("MONGO_URI required");
const client = new MongoClient(process.env.MONGO_URI);
try {
  await client
    .db()
    .collection("campaign_revisions")
    .createIndex(
      { slug: 1, version: -1 },
      { unique: true, name: "campaign_history" },
    );
  await client.db().collection("campaign_rate_limits").createIndex({expiresAt:1},{expireAfterSeconds:0,name:"campaign_rate_limit_expiry"});
  const events=client.db().collection("campaign_events");
  await events.createIndex({pool:1,created:1},{name:"campaign_event_period"});
  await events.createIndex({expiresAt:1},{expireAfterSeconds:0,name:"campaign_event_expiry"});
  await client.db().collection("campaign_draws").createIndex({expires:1},{expireAfterSeconds:0});
  await client.db().collection("hafez_read_counts").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  const readings = client.db().collection("campaign_fortune_readings");
  await readings.createIndex({ pool: 1, claimedBy: 1 }, { name: "fortune_account_once", unique: true,
    partialFilterExpression: { claimedBy: { $type: "string" } } });
  await readings.createIndex({ expiresAt: 1 }, { name: "fortune_reading_expiry", expireAfterSeconds: 0 });
  await client.db().collection("campaign_poetry_editions").createIndex(
    { publishedAt: -1, _id: 1 }, { name: "campaign_poetry_edition_history" });
  const drafts = client.db().collection("campaign_editor_drafts");
  await drafts.createIndex({ owner: 1, updated: -1 }, { name: "campaign_editor_draft_owner" });
  await drafts.createIndex({ expires: 1 }, { expireAfterSeconds: 0, name: "campaign_editor_draft_expiry" });
  await client.db().collection("campaign_workflow_blocks").createIndex({ active: 1, created: -1 }, { name: "campaign_workflow_block_list" });
  await client.db().collection("campaign_report_schedules").createIndex(
    { enabled: 1, lastChecked: 1, _id: 1 }, { name: "campaign_report_schedule_scan" });
  await client.db().collection("campaign_health_schedules").createIndex(
    { enabled: 1, nextAt: 1, _id: 1 }, { name: "campaign_health_schedule_scan" });
  const reportRuns = client.db().collection("campaign_report_runs");
  await reportRuns.createIndex({ slug: 1, day: -1 }, { name: "campaign_report_history" });
  await reportRuns.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "campaign_report_expiry" });
  await client.db().collection("refunds").createIndex(
    { gateway: 1, status: 1, "meta.zibal.checkLeaseUntil": 1, requestedAt: 1 },
    { name: "zibal_refund_sweep" },
  );
  await client.db().collection("invoice_returns").createIndex({ order: 1, index: 1, created: -1 }, { name: "invoice_return_history" });
  await client.db().collection("invoices").createIndex({ userId: 1, status: 1 }, { name: "campaign_customer_purchase_history" });
  await client.db().collection("invoices").createIndex({ status: 1, paidAt: 1 }, { name: "campaign_paid_at_report" });
  await client.db().collection("invoices").createIndex(
    { accountCartCleanup: 1, status: 1, createdAt: 1 }, { name: "paid_account_cart_cleanup" },
  );
  const entries = client.db().collection("campaign_ledger");
  await entries.createIndex({ pool: 1, account: 1, status: 1 });
  await entries.createIndex({ pool: 1, created: -1 });
  await entries.createIndex({ status: 1, checked: 1, expires: 1 });
  const pools = client.db().collection("campaign_pools");
  await pools.createIndex({ enabled: 1, "checkout.priority": -1, _id: 1 });
  await pools.createIndex({ "data.slug": 1, version: -1 });
  await entries.createIndex({ pool: 1, order: 1 }, { unique: true });
  await entries.createIndex({ order: 1, primaryPool: 1 }, { name: "campaign_stack_order" });
  await entries.createIndex({ status: 1, expires: 1 });
  await entries.createIndex(
    { receipt: 1 },
    { unique: true, partialFilterExpression: { receipt: { $type: "string" } } },
  );
} finally {
  await client.close();
}
