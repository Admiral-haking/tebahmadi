import { ObjectId, MongoClient } from "mongodb";
import { describe, expect, it } from "vitest";
import { readWeightedRefundQuote, weightedRefundQuote } from "./weighted-refund";

const invoice = () => ({
  _id: new ObjectId(), grandTotal: 270, shippingTotal: 20,
  lines: [
    { lineTotal: 100, priceModel: "per_unit", requestedQty: 0.5, receivedQty: 0.125, requestedUnit: "kg" },
    { lineTotal: 200, priceModel: "fixed", qty: 2, receivedQty: 1 },
    { lineTotal: 0, priceModel: "fixed", qty: 1, receivedQty: 1, giftRule: "gift" },
  ],
});
describe("weighted refund suggestions", () => {
  it("allocates discounts and cumulative measured quantities without paying for gifts or shipping", () => {
    expect(weightedRefundQuote(invoice(), { 0: 10, 1: 50, shipping: 5 }, 65)).toMatchObject({
      amount: 43, lines: [{ amount: 10, received: 0.125 }, { amount: 33 }, { amount: 0, gift: true }],
    });
    const full = invoice();
    full.lines[0].receivedQty = 0.5; full.lines[1].receivedQty = 2;
    expect(weightedRefundQuote(full, { 0: 83, 1: 167 }, 250).amount).toBe(0);
    expect(weightedRefundQuote(full, {}, 0).amount).toBe(250);
  });
  it("requires review for unattributed refunds, invalid quantities and overallocated lines", () => {
    expect(() => weightedRefundQuote(invoice(), {}, 10)).toThrow("REFUND_REVIEW");
    expect(() => weightedRefundQuote(invoice(), { 0: 84 }, 84)).toThrow("REFUND_REVIEW");
    const invalid = invoice(); invalid.lines[0].receivedQty = 0.501;
    expect(() => weightedRefundQuote(invalid, {}, 0)).toThrow("REFUND_REVIEW");
  });
  it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("checks invoice scope and recorded refund history", async () => {
    const client = await MongoClient.connect("mongodb://127.0.0.1:27862/weighted_" + new ObjectId() + "?replicaSet=campaignDev");
    try {
      const db = client.db(), row = invoice();
      await db.collection("invoices").insertOne({ ...row, status: "paid", refundPolicySnapshot: { version: 1, method: "paid_value" } });
      expect((await readWeightedRefundQuote(db, String(row._id))).amount).toBe(103);
      await expect(readWeightedRefundQuote(db, String(row._id), "other")).rejects.toThrow("REFUND_REVIEW");
      await db.collection("refunds").insertOne({ invoiceId: row._id, amount: 5, status: "completed" });
      await expect(readWeightedRefundQuote(db, String(row._id))).rejects.toThrow("REFUND_REVIEW");
    } finally { await client.close(); }
  });
});
