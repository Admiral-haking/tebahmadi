import { MongoClient, ObjectId } from "mongodb";
import { expect, it } from "vitest";
import { reportPeriod } from "./report";
import { customerCohortReport } from "./customer-cohorts";

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("classifies distinct paid campaign customers against all store invoices", async () => {
  const client = await MongoClient.connect("mongodb://127.0.0.1:27862/cohorts_" + new ObjectId() + "?replicaSet=campaignDev");
  try {
    const db = client.db();
    const fresh = new ObjectId(), returning = new ObjectId(), unknown = new ObjectId();
    const at = new Date("2026-12-21T12:00:00Z"), earlier = new Date("2026-12-20T12:00:00Z");
    const orders = Array.from({ length: 6 }, () => new ObjectId());
    await db.collection("invoices").insertMany([
      { _id: orders[0], userId: fresh, status: "paid", paymentMethodData: { paidAt: at } },
      { _id: orders[1], userId: fresh, status: "refunded", paidAt: new Date(+at + 1000) },
      { _id: orders[2], userId: returning, status: "paid", paidAt: at },
      { _id: orders[3], userId: returning, status: "refunded", paidAt: earlier },
      { _id: orders[4], userId: unknown, status: "paid", paidAt: at },
      { _id: orders[5], userId: unknown, status: "paid" },
    ]);
    const ledger = db.collection("campaign_ledger");
    await ledger.insertMany([
      ...[0, 1, 2, 4].map(i => ({ pool: "pool", order: String(orders[i]), account: String(i < 2 ? fresh : i === 2 ? returning : unknown), status: "redeemed", created: at })),
      { pool: "other", order: String(orders[0]), account: String(fresh), status: "redeemed", created: at },
      { pool: "pool", order: String(orders[3]), account: String(returning), status: "released", created: at },
      { pool: "pool", order: String(orders[5]), account: String(fresh), status: "redeemed", created: at },
    ]);
    const period = reportPeriod.parse({ start: "2026-12-21", end: "2026-12-21" });
    expect(await customerCohortReport(db, ["pool", "other"], period)).toEqual({
      new: { customers: 1, orders: 2 }, returning: { customers: 1, orders: 1 },
      unknown: { customers: 1, orders: 1 }, unmatchedOrders: 1,
    });
    expect(await customerCohortReport(db, [], period)).toEqual({
      new: { customers: 0, orders: 0 }, returning: { customers: 0, orders: 0 },
      unknown: { customers: 0, orders: 0 }, unmatchedOrders: 0,
    });
  } finally { await client.close(); }
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("does not infer payment dates from invoice creation", async () => {
  const client = await MongoClient.connect("mongodb://127.0.0.1:27862/cohorts_" + new ObjectId() + "?replicaSet=campaignDev");
  try {
    const db = client.db(), customer = new ObjectId(), order = new ObjectId();
    const at = new Date("2026-12-21T12:00:00Z");
    await db.collection("invoices").insertOne({ _id: order, userId: customer, status: "paid", createdAt: at });
    await db.collection("campaign_ledger").insertOne({ pool: "pool", order: String(order), account: String(customer), status: "redeemed", created: at });
    const period = reportPeriod.parse({ start: "2026-12-21", end: "2026-12-21" });
    expect(await customerCohortReport(db, ["pool"], period)).toMatchObject({
      new: { customers: 0, orders: 0 }, unknown: { customers: 1, orders: 1 },
    });
    const outside = reportPeriod.parse({ start: "2026-12-22", end: "2026-12-22" });
    expect((await customerCohortReport(db, ["pool"], outside)).unknown.customers).toBe(0);
  } finally { await client.close(); }
});
