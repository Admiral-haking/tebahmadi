import { DateTime } from "luxon";
import type { ClientSession, Db } from "mongodb";

// Reservations and completed redemptions share the same Tehran-day budget.
export async function dailyBudgetUsage(db: Db, pools: string[], now: Date, session?: ClientSession) {
  const usage = new Map<string, number>();
  if (!pools.length) return usage;
  const from = DateTime.fromJSDate(now, { zone: "Asia/Tehran" }).startOf("day");
  const rows = await db.collection("campaign_ledger").aggregate<{ _id: string; used: number }>([
    { $match: { pool: { $in: pools }, status: { $in: ["reserved", "redeemed"] },
      created: { $gte: from.toJSDate(), $lt: from.plus({ days: 1 }).toJSDate() } } },
    { $group: { _id: "$pool", used: { $sum: { $subtract: ["$quote.cost", { $ifNull: ["$restored", 0] }] } } } },
  ], { session }).toArray();
  for (const row of rows) usage.set(row._id, row.used);
  return usage;
}
