import { randomUUID } from "node:crypto";
import { DateTime } from "luxon";
import type { Db } from "mongodb";
import { z } from "zod";
import { dailyReport, reportPeriod } from "./report";
import { summarizeCampaignDays, type CampaignComparison } from "./comparison";

const zone = "Asia/Tehran";
export const reportSlug = z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/);
export const scheduleInput = z.strictObject({
  slug: reportSlug, enabled: z.boolean(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  retentionDays: z.int().min(7).max(365), version: z.int().nonnegative(),
});
type Schedule = z.infer<typeof scheduleInput> & {
  _id: string; nextDay: string; updated: Date; actor: string; lastChecked?: Date;
};
type Run = {
  _id: string; slug: string; day: string; status: "running" | "failed" | "complete";
  lease?: string; leaseUntil?: Date; expiresAt: Date; created: Date;
  summary?: Omit<CampaignComparison, "slug">;
};
function local(now: Date) { return DateTime.fromJSDate(now, { zone }); }
function yesterday(now: Date) { return local(now).minus({ days: 1 }).toISODate()!; }
export function dueReportDay(config: Pick<Schedule, "enabled" | "time" | "nextDay">, now: Date) {
  const date = local(now);
  if (!config.enabled || !date.isValid || date.toFormat("HH:mm") < config.time ||
      !/^\d{4}-\d{2}-\d{2}$/.test(config.nextDay) ||
      !DateTime.fromISO(config.nextDay, { zone }).isValid || config.nextDay > yesterday(now)) return null;
  return config.nextDay;
}
export async function saveReportSchedule(db: Db, raw: unknown, actor: string, now = new Date()) {
  const input = scheduleInput.parse(raw);
  const schedules = db.collection<Schedule>("campaign_report_schedules");
  const previous = await schedules.findOne({ _id: input.slug });
  if ((previous?.version ?? 0) !== input.version) return null;
  const nextDay = previous?.enabled && input.enabled ? previous.nextDay : yesterday(now);
  try {
    return await schedules.findOneAndUpdate({ _id: input.slug, version: input.version }, {
      $set: { ...input, version: input.version + 1, nextDay, updated: now, actor },
    }, { upsert: input.version === 0, returnDocument: "after" });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return null;
    throw error;
  }
}
export async function readReportSchedule(db: Db, slug: string) {
  reportSlug.parse(slug);
  const [config, rows, failures] = await Promise.all([
    db.collection<Schedule>("campaign_report_schedules").findOne({ _id: slug }),
    db.collection<Run>("campaign_report_runs").find({ slug, status: "complete" },
      { projection: { day: 1, summary: 1, created: 1 } }).sort({ day: -1 }).limit(30).toArray(),
    db.collection<Run>("campaign_report_runs").find({ slug, status: "failed" },
      { projection: { day: 1, status: 1 } }).sort({ day: -1 }).limit(10).toArray(),
  ]);
  return { config, rows, failures };
}
export async function runScheduledReports(db: Db, now = new Date()) {
  const schedules = db.collection<Schedule>("campaign_report_schedules");
  const runs = db.collection<Run>("campaign_report_runs");
  const candidates = await schedules.find({ enabled: true }).sort({ lastChecked: 1, _id: 1 }).limit(25).toArray();
  let completed = 0, failed = 0, attempted = 0;
  for (const config of candidates) {
    if (attempted >= 3) break;
    const current = await schedules.updateOne(
      { _id: config._id, version: config.version, enabled: true }, { $set: { lastChecked: now } });
    if (!current.matchedCount) continue;
    const day = dueReportDay(config, now);
    if (!day) continue;
    // Skip days outside the configured retention window after extended downtime.
    const oldest = local(now).minus({ days: config.retentionDays }).toISODate()!;
    if (day < oldest) {
      await schedules.updateOne({ _id: config._id, version: config.version, nextDay: day }, { $set: { nextDay: oldest } });
      continue;
    }
    attempted++;
    const _id = config.slug + ":" + day, lease = randomUUID();
    let claimed: Run | null = null;
    try {
      claimed = await runs.findOneAndUpdate({
        _id, $or: [{ status: "failed" }, { status: "running", leaseUntil: { $lte: now } }],
      }, { $set: { slug: config.slug, day, status: "running", lease,
        leaseUntil: new Date(+now + 120_000), expiresAt: new Date(+now + config.retentionDays * 86400_000) },
        $setOnInsert: { created: now } }, { upsert: true, returnDocument: "after" });
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) { failed++; continue; }
    }
    let ready = false;
    if (!claimed) {
      ready = Boolean(await runs.findOne({ _id, status: "complete" }));
    } else {
      try {
        const pools = await db.collection("campaign_pools").find({ "data.slug": config.slug, checkout: { $exists: true } },
          { projection: { _id: 1 } }).sort({ version: -1 }).limit(21).toArray();
        const ids = pools.slice(0, 20).map(p => String(p._id));
        const period = reportPeriod.parse({ start: day, end: day });
        const days = ids.length ? await dailyReport(db, ids, period) : [];
        const summary = { ...summarizeCampaignDays(days), versions: ids.length, truncated: pools.length > 20 };
        const saved = await runs.updateOne({ _id, lease, status: "running" }, {
          $set: { status: "complete", summary }, $unset: { lease: "", leaseUntil: "" },
        });
        ready = saved.matchedCount === 1;
        if (ready) completed++;
      } catch {
        failed++;
        await runs.updateOne({ _id, lease, status: "running" }, {
          $set: { status: "failed" }, $unset: { lease: "", leaseUntil: "" },
        });
      }
    }
    if (ready) {
      const nextDay = DateTime.fromISO(day, { zone }).plus({ days: 1 }).toISODate()!;
      await schedules.updateOne({ _id: config._id, version: config.version, enabled: true, nextDay: day }, { $set: { nextDay } });
    }
  }
  return { completed, failed };
}
