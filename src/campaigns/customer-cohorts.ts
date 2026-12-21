import type { Db } from "mongodb";
import type { z } from "zod";
import type { reportPeriod } from "./report";

export type CustomerCohorts = {
  new: { customers: number; orders: number };
  returning: { customers: number; orders: number };
  unknown: { customers: number; orders: number };
  unmatchedOrders: number;
};

// Count customers once across the whole period and across campaign versions.
// Refunded invoices still represent a historical purchase. Legacy invoices
// without a payment timestamp cannot safely establish a first purchase.
export async function customerCohortReport(db: Db, pools: string[], period: z.infer<typeof reportPeriod>): Promise<CustomerCohorts> {
  const result: CustomerCohorts = {
    new: { customers: 0, orders: 0 }, returning: { customers: 0, orders: 0 },
    unknown: { customers: 0, orders: 0 }, unmatchedOrders: 0,
  };
  if (!pools.length) return result;
  const rows = await db.collection("campaign_ledger").aggregate<{
    _id: "new" | "returning" | "unknown" | "unmatched"; customers: number; orders: number; groups: number;
  }>([
    { $match: { pool: { $in: pools }, status: "redeemed", created: { $gte: period.from, $lt: period.until } } },
    { $group: { _id: "$order", accounts: { $addToSet: "$account" } } },
    { $set: { invoiceId: { $convert: { input: "$_id", to: "objectId", onError: null, onNull: null } } } },
    { $lookup: { from: "invoices", localField: "invoiceId", foreignField: "_id", as: "invoice",
      pipeline: [{ $project: { userId: 1, status: 1, paidAt: 1, "paymentMethodData.paidAt": 1 } }] } },
    { $unwind: "$invoice" },
    { $match: { "invoice.status": { $in: ["paid", "refunded"] } } },
    { $set: {
      account: { $cond: [{ $and: [
        { $eq: [{ $type: "$invoice.userId" }, "objectId"] },
        { $in: [{ $convert: { input: "$invoice.userId", to: "string", onError: "", onNull: "" } }, "$accounts"] },
      ] }, "$invoice.userId", null] },
      time: { $ifNull: ["$invoice.paidAt", "$invoice.paymentMethodData.paidAt"] },
    } },
    { $set: { hasTime: { $eq: [{ $type: "$time" }, "date"] } } },
    { $sort: { account: 1, hasTime: -1, time: 1, invoiceId: 1 } },
    { $group: { _id: "$account", firstTime: { $first: "$time" }, firstId: { $first: "$invoiceId" },
      missingTime: { $max: { $cond: ["$hasTime", 0, 1] } }, orders: { $sum: 1 } } },
    // Bound the number of per-customer lookups. Reject oversized reports.
    { $limit: 10001 },
    { $set: { lookupAccount: { $ifNull: ["$_id", ""] } } },
    { $lookup: { from: "invoices", localField: "lookupAccount", foreignField: "userId", as: "history",
      let: { at: "$firstTime", id: "$firstId" }, pipeline: [
        { $match: { status: { $in: ["paid", "refunded"] } } },
        { $set: { time: { $ifNull: ["$paidAt", "$paymentMethodData.paidAt"] } } },
        { $group: { _id: null,
          prior: { $max: { $cond: [{ $and: [
            { $eq: [{ $type: "$time" }, "date"] },
            { $or: [{ $lt: ["$time", "$$at"] }, { $and: [{ $eq: ["$time", "$$at"] }, { $lt: ["$_id", "$$id"] }] }] },
          ] }, 1, 0] } },
          missing: { $max: { $cond: [{ $eq: [{ $type: "$time" }, "date"] }, 0, 1] } },
        } },
      ] } },
    { $set: { cohort: { $switch: { branches: [
      { case: { $eq: ["$_id", null] }, then: "unmatched" },
      { case: { $eq: ["$missingTime", 1] }, then: "unknown" },
      { case: { $eq: [{ $first: "$history.prior" }, 1] }, then: "returning" },
      { case: { $eq: [{ $first: "$history.missing" }, 1] }, then: "unknown" },
      { case: { $eq: [{ $size: "$history" }, 0] }, then: "unknown" },
    ], default: "new" } } } },
    { $group: { _id: "$cohort", customers: { $sum: { $cond: [{ $eq: ["$cohort", "unmatched"] }, 0, 1] } },
      orders: { $sum: "$orders" }, groups: { $sum: 1 } } },
  ], { maxTimeMS: 4000, allowDiskUse: true }).toArray();
  if (rows.reduce((n, row) => n + row.groups, 0) > 10000) throw Error("COHORT_REPORT_TOO_LARGE");
  for (const row of rows) {
    if (row._id === "unmatched") result.unmatchedOrders = row.orders;
    else result[row._id] = { customers: row.customers, orders: row.orders };
  }
  return result;
}
