import { createHash, randomInt } from "node:crypto";
import { z } from "zod";
import type { Db, ClientSession, MongoClient } from "mongodb";
import {
  definition,
  scenario,
  type Definition,
  type Scenario,
} from "./definition";
import { evaluate } from "./evaluate";
import { provisionFortuneGateIndexes } from "./fortune-gate";

// Internal boundary. No HTTP body may be forwarded here. A pool pins its own
// immutable definition and receives only stock allocated to that campaign.
const key = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
const units = z.int().nonnegative();
export const poolSchema = z.strictObject({
  _id: key,
  version: z.int().positive(),
  data: definition,
  enabled: z.boolean(),
  allocations: z.int().nonnegative().optional(),
  budget: units.optional(),
  checkout: z
    .strictObject({
      refund: z.enum(["retain", "full", "proportional"]).optional(),
      stacking: z.enum(["exclusive", "stack"]).optional(),
      dailyBudget: z.int().positive().optional(),
      catalog: z.boolean().optional(),
      guestPricing: z.boolean().optional(),
      guestRewards: z.boolean().optional(),
      giftFreightCap: units.optional(),
      mappings: z
        .array(z.object({ sku: z.string(), variant: z.string() }))
        .optional(),
      priority: z.int(),
      coupons: z.enum(["exclude", "after"]),
      limit: z.int().positive().nullable(),
      actor: z.string(),
      updated: z.date(),
    })
    .optional(),
  remaining: units,
  held: units,
  consumed: units,
  stock: z.record(key, units),
  timeoutMs: z.int().positive(),
});
type Pool = z.infer<typeof poolSchema>;
export type Entry = {
  _id: string;
  pool: string;
  primaryPool?: string;
  paymentReceipt?: string;
  version: number;
  order: string;
  account: string;
  created: Date;
  expires: Date;
  draw: number;
  status: "reserved" | "redeemed" | "released";
  units: Record<string, number>;
  quote: ReturnType<typeof evaluate>;
  cancellationPending?: Date;
  refunded?: number;
  restored?: number;
  receipt?: string;
  closed?: Date;
};
const reservation = z.strictObject({
  pool: key,
  account: key,
  entitlement: key,
  order: key,
});
type Request = z.infer<typeof reservation>;
type Facts = Pick<Scenario, "values" | "selected" | "confirmed">;
export async function provisionIndexes(db: Db) {
  await provisionFortuneGateIndexes(db);
  const events=db.collection("campaign_events");
  await events.createIndex({pool:1,created:1},{name:"campaign_event_period"});
  await events.createIndex({expiresAt:1},{expireAfterSeconds:0,name:"campaign_event_expiry"});
  const entries = db.collection<Entry>("campaign_ledger");
  await entries.createIndex({ pool: 1, order: 1 }, { unique: true });
  await entries.createIndex({ status: 1, expires: 1 });
  await entries.createIndex({ order: 1, primaryPool: 1 }, { name: "campaign_stack_order" });
  await entries.createIndex(
    { receipt: 1 },
    { unique: true, partialFilterExpression: { receipt: { $type: "string" } } },
  );
}
async function atomic<T>(
  client: MongoClient,
  fn: (session: ClientSession) => Promise<T>,
) {
  const hello = await client.db().admin().command({ hello: 1 });
  if (
    !hello.logicalSessionTimeoutMinutes ||
    (!hello.setName && hello.msg !== "isdbgrid")
  )
    throw Error("TRANSACTIONS_REQUIRED");
  return client.withSession((session) =>
    session.withTransaction(() => fn(session), {
      readConcern: { level: "snapshot" },
      writeConcern: { w: "majority" },
    }),
  );
}
function snapshot(pool: Pool, facts: Facts, at: Date, draw: number) {
  const stock: Record<string, number> = {};
  for (const r of pool.data.groups.flatMap((g) => g.rules))
    if (r.action === "gift") stock[r.id] = pool.stock[r.sku] ?? 0;
  return scenario.parse({
    ...facts,
    values: { ...facts.values, budget: pool.remaining },
    stock,
    draw,
    at: at.toISOString(),
  });
}
function quantities(d: Definition, quote: Entry["quote"]) {
  const units: Record<string, number> = {};
  for (const r of d.groups.flatMap((g) => g.rules)) {
    if (r.action !== "gift" || !quote.effects.some((e) => e.id === r.id))
      continue;
    const sku = key.parse(r.sku);
    if (Object.hasOwn(Object.prototype, sku)) throw Error("INVALID_SKU");
    units[sku] = (units[sku] ?? 0) + (r.giftQuantity ?? 1);
  }
  return units;
}
export async function reserve(
  client: MongoClient,
  request: Request,
  facts: Facts,
) {
  const db = client.db();
  const { pool, entitlement, account, order } = reservation.parse(request);
  const _id = [pool, account, entitlement].join(":");
  const draw = randomInt(1000000);
  const entries = db.collection<Entry>("campaign_ledger");
  const pools = db.collection<Pool>("campaign_pools");
  const retry = (prior: Entry) => {
    if (prior.order !== order) throw Error("ENTITLEMENT_USED");
    return prior;
  };
  try {
    return await atomic(client, async (session) => {
      const prior = await entries.findOne({ _id }, { session });
      if (prior) return retry(prior);
      const p = poolSchema.parse(
        await pools.findOne({ _id: pool, enabled: true }, { session }),
      );
      if (p.data.freight !== null || p.data.prices.length)
        throw Error("PRICING_INTEGRATION_REQUIRED");
      const created = new Date();
      const quote = evaluate(p.data, snapshot(p, facts, created, draw));
      if (!quote.active || !quote.effects.length) throw Error("UNAVAILABLE");
      const units = quantities(p.data, quote);
      for (const [sku, n] of Object.entries(units)) {
        if (!(p.stock[sku] >= n)) throw Error("STOCK");
        p.stock[sku] -= n;
      }
      const expires = new Date(
        Math.min(Date.parse(p.data.end!), created.getTime() + p.timeoutMs),
      );
      const row: Entry = {
        _id,
        pool,
        account,
        order,
        version: p.version,
        draw,
        quote,
        status: "reserved",
        created,
        expires,
        units,
      };
      p.remaining -= quote.cost;
      p.held += quote.cost;
      await pools.replaceOne({ _id: pool }, poolSchema.parse(p), { session });
      await entries.insertOne(row, { session });
      return row;
    });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) {
      const prior = await entries.findOne({ _id });
      if (prior) return retry(prior);
    }
    throw e;
  }
}
// Only call after provider reconciliation. Expiration alone cannot prove a
// payment failed. A verified late success may consume a still-held reservation.
export async function settle(
  client: MongoClient,
  pool: string,
  order: string,
  outcome: { receipt: string } | { release: true },
) {
  key.parse(pool);
  key.parse(order);
  const db = client.db();
  const receipt = "receipt" in outcome ? key.parse(outcome.receipt) : undefined;
  if (!receipt && (!("release" in outcome) || outcome.release !== true))
    throw Error("INVALID_OUTCOME");
  return atomic(client, async (session) => {
    const entries = db.collection<Entry>("campaign_ledger");
    const pools = db.collection<Pool>("campaign_pools");
    const requested = await entries.findOne({ pool, order }, { session });
    if (!requested) throw Error("MISSING_RESERVATION");
    const primary = requested.primaryPool;
    const rows = primary
      ? await entries.find({ order, primaryPool: primary }, { session }).toArray()
      : [requested];
    if (!rows.length || (primary && !rows.some(row => row.pool === primary)) ||
        rows.some(row => row.account !== requested.account || row.quote.payable !== requested.quote.payable))
      throw Error("RECONCILIATION_REQUIRED");
    for (const row of rows) {
      if (row.status !== "reserved") {
        const previousReceipt = row.paymentReceipt ?? row.receipt;
        if (row.status !== (receipt ? "redeemed" : "released") || previousReceipt !== receipt)
          throw Error("RECONCILIATION_REQUIRED");
      }
    }
    if (rows.every(row => row.status !== "reserved")) return requested;
    if (rows.some(row => row.status !== "reserved")) throw Error("RECONCILIATION_REQUIRED");
    for (const row of rows) {
      const p = poolSchema.parse(await pools.findOne({ _id: row.pool }, { session }));
      if (row.version !== p.version || p.held < row.quote.cost) throw Error("VERSION_MISMATCH");
      p.held -= row.quote.cost;
      if (receipt) {
        row.receipt = primary && row.pool !== primary
          ? createHash("sha256").update(receipt + ":" + row.pool).digest("hex") : receipt;
        if (primary) row.paymentReceipt = receipt;
        row.status = "redeemed";
        p.consumed += row.quote.cost;
      } else {
        row.status = "released";
        p.remaining += row.quote.cost;
        for (const [sku, n] of Object.entries(row.units)) p.stock[sku] += n;
      }
      row.closed = new Date();
      await pools.replaceOne({ _id: row.pool }, poolSchema.parse(p), { session });
      await entries.replaceOne({ _id: row._id }, row, { session });
    }
    return rows.find(row => row.pool === pool)!;
  });
}
