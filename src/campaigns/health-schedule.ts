import { randomUUID } from "node:crypto";
import type { Db, MongoClient } from "mongodb";
import { z } from "zod";
import { healthSlug, scanCampaignHealth } from "./health";

export const healthScheduleInput = z.strictObject({
  slug: healthSlug, version: z.int().nonnegative(), enabled: z.boolean(),
  intervalMinutes: z.int().min(5).max(10080),
});
type Schedule = z.infer<typeof healthScheduleInput> & {
  _id: string; nextAt: Date; lease?: string; leaseUntil?: Date; actor: string;
  lastChecked?: Date; lastError?: boolean; result?: Awaited<ReturnType<typeof scanCampaignHealth>>;
};
export async function readHealthSchedule(db: Db, slug: string) {
  return db.collection<Schedule>("campaign_health_schedules").findOne({ _id: healthSlug.parse(slug) });
}
export function healthScheduleView(row: Schedule | null) {
  if (!row) return null;
  return { version: row.version, enabled: row.enabled, intervalMinutes: row.intervalMinutes,
    lastChecked: row.lastChecked, lastError: row.lastError,
    lastIssueCount: row.result?.issues.length, truncated: row.result?.truncated };
}
export async function saveHealthSchedule(db: Db, raw: unknown, actor: string, now = new Date()) {
  const input = healthScheduleInput.parse(raw);
  try {
    return await db.collection<Schedule>("campaign_health_schedules").findOneAndUpdate(
      { _id: input.slug, version: input.version },
      { $set: { slug: input.slug, enabled: input.enabled, intervalMinutes: input.intervalMinutes, actor, nextAt: now },
        $inc: { version: 1 }, $unset: { lease: "", leaseUntil: "" } },
      { upsert: input.version === 0, returnDocument: "after" });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return null;
    throw error;
  }
}
export async function runScheduledHealth(client: MongoClient, now = new Date()) {
  const schedules = client.db().collection<Schedule>("campaign_health_schedules");
  let completed = 0, failed = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    const lease = randomUUID();
    const config = await schedules.findOneAndUpdate({
      enabled: true, nextAt: { $lte: now },
      $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: now } }],
    }, { $set: { lease, leaseUntil: new Date(+now + 120000) } },
    { sort: { nextAt: 1, _id: 1 }, returnDocument: "after" });
    if (!config) break;
    try {
      const result = await scanCampaignHealth(client, config._id, now);
      const saved = await schedules.updateOne({ _id: config._id, version: config.version, lease }, {
        $set: { result, lastChecked: now, lastError: false,
          nextAt: new Date(+now + config.intervalMinutes * 60000) },
        $unset: { lease: "", leaseUntil: "" },
      });
      if (saved.matchedCount) completed++;
    } catch {
      await schedules.updateOne({ _id: config._id, version: config.version, lease }, {
        $set: { lastChecked: now, lastError: true, nextAt: new Date(+now + 300000) },
        $unset: { lease: "", leaseUntil: "" },
      });
      failed++;
    }
  }
  return { completed, failed };
}
