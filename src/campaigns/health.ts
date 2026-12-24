import { createHash } from "node:crypto";
import type { MongoClient } from "mongodb";
import { z } from "zod";
import { DateTime } from "luxon";
import { poolSchema } from "./ledger";
import { giftRules } from "./gifts";

export const healthSlug = z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/);
type Balances = { held: number; consumed: number; remaining: number; budget?: number };
type LedgerTotals = { held: number; consumed: number; invalid: number };
export function budgetIssues(pool: Balances, ledger: LedgerTotals) {
  const issues: string[] = [];
  if (ledger.invalid) issues.push("invalid");
  if (![pool.remaining, pool.held, pool.consumed].every(n => Number.isSafeInteger(n) && n >= 0))
    issues.push("remaining");
  if (pool.held !== ledger.held) issues.push("held");
  if (pool.consumed !== ledger.consumed) issues.push("consumed");
  if (pool.budget === undefined) issues.push("baseline");
  else if (!Number.isSafeInteger(pool.held + pool.consumed + pool.remaining) ||
      pool.held + pool.consumed + pool.remaining !== pool.budget) issues.push("total");
  return issues;
}
type Issue = { id: string; pool: string; kind: string; reference?: string };
type Group = { _id: { pool: string; status: string }; cost: number; restored: number; count: number; valid: number };
type Variant = { sku: string; variant: string; active: boolean; fixed: boolean; stock: number; frozen: boolean };
function issue(pool: string, kind: string, reference = ""): Issue {
  return { id: createHash("sha256").update(JSON.stringify([pool, kind, reference])).digest("hex"),
    pool, kind, ...(reference && { reference }) };
}

// Read a consistent snapshot. Never repair balances or stock from diagnostics.
export async function scanCampaignHealth(client: MongoClient, slug: string, now = new Date()) {
  healthSlug.parse(slug);
  const db = client.db();
  return client.withSession(session => session.withTransaction(async () => {
    const options = { session, maxTimeMS: 4000 };
    const raw = await db.collection("campaign_pools").find({ "data.slug": slug }, options)
      .sort({ version: -1 }).limit(21).toArray();
    const ids = raw.slice(0, 20).map(p => String(p._id));
    const issues: Issue[] = [];
    const pools = raw.slice(0, 20).flatMap(p => {
      const parsed = poolSchema.safeParse(p);
      if (!parsed.success) { issues.push(issue(String(p._id), "configuration")); return []; }
      if (!parsed.data.checkout) issues.push(issue(parsed.data._id, "configuration"));
      if (parsed.data.enabled && parsed.data.data.end && Date.parse(parsed.data.data.end) <= +now)
        issues.push(issue(parsed.data._id, "ended"));
      return [parsed.data];
    });
    const groups = ids.length ? await db.collection("campaign_ledger").aggregate<Group>([
      { $match: { pool: { $in: ids } } },
      { $group: { _id: { pool: "$pool", status: "$status" }, cost: { $sum: "$quote.cost" },
        restored: { $sum: "$restored" }, count: { $sum: 1 },
        valid: { $sum: { $cond: [
          { $and: [{ $isNumber: "$quote.cost" }, { $gte: ["$quote.cost", 0] },
            { $isNumber: { $ifNull: ["$restored", 0] } },
            { $gte: [{ $ifNull: ["$restored", 0] }, 0] },
            { $lte: [{ $ifNull: ["$restored", 0] }, "$quote.cost"] }] }, 1, 0,
      ] } } } },
      { $limit: 61 },
    ], options).toArray() : [];
    if (groups.length > 60) throw Error("HEALTH_INCOMPLETE");
    for (const pool of pools) {
      const totals: LedgerTotals = { held: 0, consumed: 0, invalid: 0 };
      for (const g of groups.filter(g => g._id.pool === pool._id)) {
        if (g.valid !== g.count || g.cost < 0 || g.restored < 0 || g.restored > g.cost ||
            !["reserved", "redeemed", "released"].includes(g._id.status)) totals.invalid++;
        if (g._id.status === "reserved") totals.held += g.cost;
        if (g._id.status === "redeemed") totals.consumed += g.cost - g.restored;
      }
      for (const kind of budgetIssues(pool, totals)) issues.push(issue(pool._id, "budget_" + kind));
    }
    const daily = pools.filter(p => p.checkout?.dailyBudget);
    if (daily.length) {
      const start = DateTime.fromJSDate(now, { zone: "Asia/Tehran" }).startOf("day");
      const totals = await db.collection("campaign_ledger").aggregate<{ _id: string; cost: number; restored: number }>([
        { $match: { pool: { $in: daily.map(p => p._id) }, status: { $in: ["reserved", "redeemed"] },
          created: { $gte: start.toJSDate(), $lt: start.plus({ days: 1 }).toJSDate() } } },
        { $group: { _id: "$pool", cost: { $sum: "$quote.cost" }, restored: { $sum: "$restored" } } },
      ], options).toArray();
      for (const row of totals) {
        const limit = daily.find(p => p._id === row._id)?.checkout?.dailyBudget;
        if (limit !== undefined && row.cost - row.restored > limit)
          issues.push(issue(row._id, "daily_budget"));
      }
    }
    const pending = ids.length ? await db.collection("campaign_ledger").find({
      pool: { $in: ids }, $or: [{ paymentReview: true }, { cancellationPending: { $exists: true } },
        { status: "reserved", expires: { $lte: now } }],
    }, { ...options, projection: { pool: 1, order: 1, paymentReview: 1, cancellationPending: 1,
      status: 1, expires: 1 } }).sort({ created: -1 }).limit(51).toArray() : [];
    for (const row of pending.slice(0, 50)) {
      if (row.paymentReview) issues.push(issue(row.pool, "payment_review", row.order));
      if (row.cancellationPending) issues.push(issue(row.pool, "refund_pending", row.order));
      if (row.status === "reserved" && +row.expires <= +now) issues.push(issue(row.pool, "expired_reservation", row.order));
    }
    const skus = [...new Set(pools.flatMap(p => giftRules(p.data)
      .filter(r => r.giftSource !== "custom").map(r => r.sku)))];
    const variants = skus.length ? await db.collection("products").aggregate<Variant>([
      { $match: { "variants.sku": { $in: skus } } }, { $unwind: "$variants" },
      { $match: { "variants.sku": { $in: skus } } },
      { $project: { _id: 0, sku: "$variants.sku", variant: { $toString: "$variants._id" },
        active: { $and: [{ $eq: ["$status", "active"] }, { $eq: ["$variants.active", true] }] },
        fixed: { $eq: ["$variants.price.model", "fixed"] }, stock: "$variants.inventory.quantity",
        frozen: { $ifNull: ["$variants.inventory.frozen", false] } } }, { $limit: 1281 },
    ], options).toArray() : [];
    for (const pool of pools) for (const sku of new Set(giftRules(pool.data)
      .filter(r => r.giftSource !== "custom").map(r => r.sku))) {
      if (variants.length >= 1281) break;
      const mapping = pool.checkout?.mappings?.find(m => m.sku === sku);
      const matches = variants.filter(v => v.sku === sku);
      const v = matches[0];
      if (!mapping || matches.length !== 1 || !v?.active || !v.fixed || v.variant !== mapping.variant)
        issues.push(issue(pool._id, "gift_mapping", sku));
      else if (!Number.isSafeInteger(v.stock) || v.stock < 0 || v.frozen)
        issues.push(issue(pool._id, "gift_inventory", sku));
      else if (v.stock === 0) issues.push(issue(pool._id, "gift_out_of_stock", sku));
    }
    const visible = issues.slice(0, 100);
    const reviews = visible.length ? await db.collection("campaign_health_reviews").find({
      slug, issue: { $in: visible.map(i => i.id) },
    }, options).project({ _id: 0, issue: 1, note: 1, at: 1 }).toArray() : [];
    return { at: now, scanned: ids.length, versions: Object.fromEntries(pools.map(p => [p._id, p.version])),
      truncated: raw.length > 20 || pending.length > 50 ||
      variants.length >= 1281 || issues.length > 100, issues: visible, reviews };
  }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } }));
}

export async function reviewCampaignHealth(client: MongoClient, slug: string, id: string, note: string, actor: string, now = new Date()) {
  const report = await scanCampaignHealth(client, slug, now);
  if (!report?.issues.some(i => i.id === id)) return false;
  await client.db().collection<{ _id: string; slug: string; issue: string; note: string; actor: string; at: Date }>("campaign_health_reviews").updateOne({ _id: slug + ":" + id },
    { $setOnInsert: { slug, issue: id, note, actor, at: now } }, { upsert: true });
  return true;
}
