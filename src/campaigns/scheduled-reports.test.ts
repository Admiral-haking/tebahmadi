import { describe, expect, it } from "vitest";
import { dueReportDay, runScheduledReports, saveReportSchedule, readReportSchedule } from "./scheduled-reports";
import { MongoClient, ObjectId } from "mongodb";

describe("scheduled reports", () => {
  it("uses Tehran time and only reports completed days after the configured time", () => {
    const config = { enabled: true, time: "09:00", nextDay: "2026-12-20" };
    expect(dueReportDay(config, new Date("2026-12-21T05:29:00Z"))).toBeNull();
    expect(dueReportDay(config, new Date("2026-12-21T05:30:00Z"))).toBe("2026-12-20");
    expect(dueReportDay({ ...config, nextDay: "2026-12-21" }, new Date("2026-12-21T06:00:00Z"))).toBeNull();
    expect(dueReportDay({ ...config, enabled: false }, new Date("2026-12-21T06:00:00Z"))).toBeNull();
  });
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("creates one snapshot under concurrent runs and rejects stale settings", async () => {
  const client = await MongoClient.connect("mongodb://127.0.0.1:27862/scheduled_" + new ObjectId() + "?replicaSet=campaignDev");
  try {
    const db = client.db(), now = new Date("2026-12-21T06:00:00Z");
    const input = { slug: "test", enabled: true, time: "09:00", retentionDays: 30, version: 0 };
    expect((await saveReportSchedule(db, input, "admin", now))?.version).toBe(1);
    expect(await saveReportSchedule(db, input, "admin", now)).toBeNull();
    await db.collection("campaign_pools").insertOne({ _id: "test_1" as unknown as ObjectId, data: { slug: "test" }, checkout: {}, version: 1 });
    const results = await Promise.all([runScheduledReports(db, now), runScheduledReports(db, now)]);
    expect(results.reduce((n, r) => n + r.completed, 0)).toBe(1);
    const saved = await readReportSchedule(db, "test");
    expect(saved.rows).toHaveLength(1);
    expect(saved.rows[0]).toMatchObject({ day: "2026-12-20", summary: { orders: 0, versions: 1 } });
    expect(saved.config?.nextDay).toBe("2026-12-21");
    expect((await runScheduledReports(db, now)).completed).toBe(0);
    await saveReportSchedule(db, { ...input, enabled: false, version: 1 }, "admin", now);
    expect((await runScheduledReports(db, new Date("2026-12-22T06:00:00Z"))).completed).toBe(0);
  } finally { await client.close(); }
});
