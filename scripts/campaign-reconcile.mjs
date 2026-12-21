const secret = process.env.CAMPAIGN_CRON_SECRET?.trim();
const baseUrl = process.env.CAMPAIGN_RECONCILE_URL?.trim() || "http://127.0.0.1:3000";
if (!secret) throw Error("CAMPAIGN_CRON_SECRET is required");
const response = await fetch(new URL("/api/campaigns/cron/reconcile", baseUrl), {
  headers: { authorization: `Bearer ${secret}` },
  signal: AbortSignal.timeout(50_000),
});
if (!response.ok) throw Error(`Campaign reconciliation failed with HTTP ${response.status}`);
const result = await response.json();
if (result.reports?.failed) throw Error("Scheduled campaign reports require retry");
