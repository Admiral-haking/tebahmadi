import { describe, expect, it } from "vitest";
import { budgetIssues } from "./health";

describe("campaign budget diagnostics", () => {
  it("compares held and consumed amounts against the ledger after refunds", () => {
    const pool = { held: 20, consumed: 70, remaining: 100, budget: 190 };
    const ledger = { held: 20, consumed: 70, invalid: 0 };
    expect(budgetIssues(pool, ledger)).toEqual([]);
    expect(budgetIssues({ ...pool, held: 19, consumed: 71 }, ledger))
      .toEqual(["held", "consumed"]);
    expect(budgetIssues({ ...pool, remaining: -1 }, { ...ledger, invalid: 1 }))
      .toEqual(["invalid", "remaining", "total"]);
    expect(budgetIssues({ held: 20, consumed: 70, remaining: 100 }, ledger)).toEqual(["baseline"]);
  });
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("scans consistent balances, mappings and idempotent scheduled reviews", async () => {
  const { MongoClient, ObjectId } = await import("mongodb");
  const { blank, newRule } = await import("./templates");
  const { poolSchema } = await import("./ledger");
  const { scanCampaignHealth, reviewCampaignHealth } = await import("./health");
  const { saveHealthSchedule, runScheduledHealth } = await import("./health-schedule");
  const client = await MongoClient.connect("mongodb://127.0.0.1:27862/health_" + new ObjectId() + "?replicaSet=campaignDev");
  const now = new Date("2026-12-21T12:00:00Z");
  try {
    const db = client.db();
    const pool = poolSchema.parse({ _id: "test_1", version: 1, enabled: true, budget: 100,
      remaining: 70, held: 20, consumed: 10, stock: {}, timeoutMs: 60000,
      checkout: { priority: 1, coupons: "after", limit: null, dailyBudget: 15, actor: "admin", updated: now,
        mappings: [{ sku: "gift", variant: "missing" }] },
      data: { ...blank, slug: "test", title: "test", headline: "test", start: "2026-01-01T00:00:00Z",
        end: "2027-01-01T00:00:00Z", groups: [{ id: "g", title: "g", policy: "cumulative", limit: 1, lock: false,
          rules: [{ ...newRule("gift"), title: "gift", action: "gift", sku: "gift" }] }] },
    });
    await db.collection<typeof pool>("campaign_pools").insertOne(pool);
    await db.collection("campaign_ledger").insertMany([
      { pool: "test_1", order: "a", status: "reserved", quote: { cost: 20 }, expires: new Date(+now - 1), created: now },
      { pool: "test_1", order: "b", status: "redeemed", quote: { cost: 15 }, restored: 5, created: now },
    ]);
    const result = await scanCampaignHealth(client, "test", now);
    expect(result?.issues.map(i => i.kind).sort()).toEqual(["daily_budget", "expired_reservation", "gift_mapping"]);
    const id = result!.issues[0].id;
    expect(await reviewCampaignHealth(client, "test", id, "بررسی توسط مدیر", "admin", now)).toBe(true);
    expect((await scanCampaignHealth(client, "test", now))?.reviews).toHaveLength(1);
    expect(await saveHealthSchedule(db, { slug: "test", version: 0, enabled: true, intervalMinutes: 5 }, "admin", now)).toBeTruthy();
    expect(await saveHealthSchedule(db, { slug: "test", version: 0, enabled: false, intervalMinutes: 5 }, "admin", now)).toBeNull();
    const runs = await Promise.all([runScheduledHealth(client, now), runScheduledHealth(client, now)]);
    expect(runs.reduce((n, r) => n + r.completed, 0)).toBe(1);
    expect(runs.reduce((n, r) => n + r.failed, 0)).toBe(0);
  } finally { await client.close(); }
});
