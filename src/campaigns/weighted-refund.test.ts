import { ObjectId, MongoClient } from "mongodb";
import { describe, expect, it } from "vitest";
import { assertReceivedRefund, readWeightedRefundQuote, weightedRefundQuote } from "./weighted-refund";

const invoice = () => ({
  _id: new ObjectId(), grandTotal: 270, shippingTotal: 20,
  lines: [
    { lineTotal: 100, priceModel: "per_unit", requestedQty: 0.5, receivedQty: 0.125, requestedUnit: "kg" },
    { lineTotal: 200, priceModel: "fixed", qty: 2, receivedQty: 1 },
    { lineTotal: 0, priceModel: "fixed", qty: 1, receivedQty: 1, giftRule: "gift" },
  ],
});
describe("weighted refund suggestions", () => {
  it("limits opted-in refunds to the cumulative received value of each line", () => {
    const order = invoice();
    expect(() => assertReceivedRefund(order, {}, 0, [{ line: 0, amount: 20 }], 20)).not.toThrow();
    expect(() => assertReceivedRefund(order, {}, 0, [{ line: 0, amount: 21 }], 21))
      .toThrow("REFUND_RECEIPT_REQUIRED");
    expect(() => assertReceivedRefund(order, { 0: 10 }, 10, [{ line: 0, amount: 11 }], 11))
      .toThrow("REFUND_RECEIPT_REQUIRED");
    expect(() => assertReceivedRefund(order, {}, 0, undefined, order.grandTotal))
      .toThrow("REFUND_RECEIPT_REQUIRED");
    order.lines[0].receivedQty = 0.5;
    order.lines[1].receivedQty = 2;
    expect(() => assertReceivedRefund(order, {}, 0, undefined, order.grandTotal)).not.toThrow();
  });
  it("preserves the original product-specific campaign discount when allocating a return", () => {
    const order = {
      _id: new ObjectId(), grandTotal: 150, shippingTotal: 0,
      lines: [
        { lineTotal: 100, priceModel: "fixed", qty: 1, receivedQty: 1 },
        { lineTotal: 100, priceModel: "fixed", qty: 1, receivedQty: 1 },
      ],
      campaignSnapshot: { pool: "campaign", items: [
        { original: 100, saving: 50 }, { original: 100, saving: 0 },
      ] },
    };
    expect(weightedRefundQuote(order, {}, 0).lines.map(line => line.amount)).toEqual([50, 100]);
  });

  it("allocates order discounts after product-specific savings", () => {
    const order = {
      _id: new ObjectId(), grandTotal: 120, shippingTotal: 0,
      lines: [
        { lineTotal: 100, priceModel: "fixed", qty: 1, receivedQty: 1 },
        { lineTotal: 100, priceModel: "fixed", qty: 1, receivedQty: 1 },
      ],
      campaignSnapshot: { pool: "campaign", items: [
        { original: 100, saving: 50 }, { original: 100, saving: 0 },
      ] },
    };
    expect(weightedRefundQuote(order, {}, 0).lines.map(line => line.amount)).toEqual([40, 80]);
    expect(() => weightedRefundQuote({ ...order, campaignSnapshot: {
      ...order.campaignSnapshot, items: [{ original: 100, saving: 101 }, { original: 100, saving: 0 }],
    } }, {}, 0)).toThrow("REFUND_REVIEW");
  });

  it("rejects mismatched historical lines and leaves gift value at zero", () => {
    const order = {
      _id: new ObjectId(), grandTotal: 50, shippingTotal: 0,
      lines: [
        { lineTotal: 100, priceModel: "fixed", qty: 2, receivedQty: 1, sku: "paid" },
        { lineTotal: 0, priceModel: "fixed", qty: 1, receivedQty: 1, giftRule: "gift", sku: "gift" },
      ],
      campaignSnapshot: { pool: "campaign", items: [{ original: 100, saving: 50, sku: "paid" }] },
    };
    expect(weightedRefundQuote(order, {}, 0).lines.map(line => line.amount)).toEqual([25, 0]);
    expect(() => weightedRefundQuote({ ...order, campaignSnapshot: {
      ...order.campaignSnapshot, items: [{ original: 100, saving: 50, sku: "other" }],
    } }, {}, 0)).toThrow("REFUND_REVIEW");
    expect(() => weightedRefundQuote({ ...order, campaignSnapshot: { pool: "campaign" } }, {}, 0))
      .toThrow("REFUND_REVIEW");
  });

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
      const campaign = {
        _id: new ObjectId(), status: "paid", grandTotal: 150, shippingTotal: 0,
        refundPolicySnapshot: { version: 1, method: "paid_value" },
        lines: [
          { lineTotal: 100, priceModel: "fixed", qty: 1, receivedQty: 1, sku: "a" },
          { lineTotal: 100, priceModel: "fixed", qty: 1, receivedQty: 1, sku: "b" },
        ],
        campaignSnapshot: { pool: "campaign", items: [
          { original: 100, saving: 50, sku: "a" }, { original: 100, saving: 0, sku: "b" },
        ] },
      };
      await db.collection("invoices").insertOne(campaign);
      await db.collection("campaign_ledger").insertOne({
        pool: "campaign", order: String(campaign._id), status: "redeemed", allocated: { 0: 20 }, refunded: 20,
      });
      const quote = await readWeightedRefundQuote(db, String(campaign._id), "campaign");
      expect(quote.lines.map(line => line.amount)).toEqual([30, 100]);
    } finally { await client.close(); }
  });
});
