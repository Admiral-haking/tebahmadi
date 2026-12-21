import type { Db } from "mongodb";
import { z } from "zod";
import type { reportPeriod } from "./report";
import { reportCampaignPart } from "./report-parts";

export const orderReportFilters = z.strictObject({
  product: z.string().trim().min(1).max(100).optional(),
  customer: z.string().regex(/^[0-9a-f]{24}$/).optional(),
  reward: z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/).optional(),
  status: z.enum(["paid", "refunded"]).optional(),
});
export type OrderReportFilters = z.infer<typeof orderReportFilters>;
export type OrderReportAmounts = {
  orders: number; gross: number; payable: number; refunded: number;
  productDiscount: number; campaignDiscount: number; coupon: number; shippingSubsidy: number;
};
export type OrderReport = {
  totals: OrderReportAmounts & { customers: number };
  days: (OrderReportAmounts & { day: string })[];
};

// Filters describe whole orders containing the matching item or reward.
// Financial totals are order totals, including any other lines in those orders.
export async function campaignOrderReport(db: Db, pools: string[], period: z.infer<typeof reportPeriod>, raw: OrderReportFilters): Promise<OrderReport> {
  const filters = orderReportFilters.parse(raw);
  const empty: OrderReport = { totals: { orders: 0, customers: 0, gross: 0, payable: 0, refunded: 0,
    productDiscount: 0, campaignDiscount: 0, coupon: 0, shippingSubsidy: 0 }, days: [] };
  if (!pools.length) return empty;
  const amounts = {
    orders: { $sum: 1 }, gross: { $sum: "$gross" }, payable: { $sum: "$payable" }, refunded: { $sum: "$refunded" },
    productDiscount: { $sum: "$productDiscount" }, campaignDiscount: { $sum: "$campaignDiscount" },
    coupon: { $sum: "$coupon" }, shippingSubsidy: { $sum: "$shippingSubsidy" },
  };
  const [result] = await db.collection("campaign_ledger").aggregate<{
    totals: OrderReportAmounts[]; customers: { count: number }[]; days: (OrderReportAmounts & { day: string })[];
  }>([
    { $match: { pool: { $in: pools }, status: "redeemed", created: { $gte: period.from, $lt: period.until },
      ...(filters.customer ? { account: filters.customer } : {}), ...(filters.reward ? { "quote.effects.id": filters.reward } : {}) } },
    { $set: { invoiceId: { $convert: { input: "$order", to: "objectId", onError: null, onNull: null } } } },
    { $lookup: { from: "invoices", localField: "invoiceId", foreignField: "_id", as: "invoice", pipeline: [
      { $project: { userId: 1, status: 1, subtotal: 1, grandTotal: 1, lines: 1, campaignSnapshot: 1 } },
    ] } },
    { $unwind: "$invoice" },
    { $set: { part: reportCampaignPart() } },
    { $match: { "invoice.status": filters.status ?? { $in: ["paid", "refunded"] },
      ...(filters.product ? { "invoice.lines.sku": filters.product } : {}),
      $expr: { $and: [
        { $eq: [{ $convert: { input: "$invoice.userId", to: "string", onError: "", onNull: "" } }, "$account"] },
        { $eq: ["$part.pool", "$pool"] },
        { $eq: ["$part.version", "$version"] },
      ] },
    } },
    { $group: { _id: { invoice: "$invoiceId", pool: "$pool" }, row: { $first: "$$ROOT" } } },
    { $replaceRoot: { newRoot: "$row" } },
    { $group: { _id: "$invoiceId", account: { $first: "$account" }, created: { $first: "$created" },
      gross: { $first: { $ifNull: ["$invoice.subtotal", 0] } }, payable: { $first: { $ifNull: ["$invoice.grandTotal", 0] } },
      refunded: { $first: { $ifNull: ["$refunded", 0] } },
      productDiscount: { $sum: { $ifNull: ["$part.productSavings", 0] } },
      campaignDiscount: { $sum: { $max: [0, { $subtract: [
        { $ifNull: ["$part.savings", 0] }, { $ifNull: ["$part.productSavings", 0] },
      ] }] } },
      coupon: { $first: { $ifNull: ["$invoice.campaignSnapshot.coupon", 0] } },
      shippingSubsidy: { $sum: { $ifNull: ["$part.shippingSavings", 0] } },
    } },
    { $facet: {
      totals: [{ $group: { _id: null, ...amounts } }, { $project: { _id: 0 } }],
      customers: [{ $group: { _id: "$account" } }, { $count: "count" }],
      days: [{ $group: { _id: { $dateToString: { date: "$created", format: "%Y-%m-%d", timezone: "Asia/Tehran" } }, ...amounts } },
        { $sort: { _id: 1 } }, { $project: { _id: 0, day: "$_id", orders: 1, gross: 1, payable: 1, refunded: 1,
          productDiscount: 1, campaignDiscount: 1, coupon: 1, shippingSubsidy: 1 } }],
    } },
  ], { maxTimeMS: 4000, allowDiskUse: true }).toArray();
  if (!result?.totals.length) return empty;
  return { totals: { ...result.totals[0], customers: result.customers[0]?.count ?? 0 }, days: result.days };
}
