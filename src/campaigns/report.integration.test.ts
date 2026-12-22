import { MongoClient, ObjectId } from "mongodb";
import { expect, it } from "vitest";
import { dailyReport, paymentDayReport, productReport, reportPeriod, rewardReport } from "./report";
import { summarizeCampaignDays } from "./comparison";
import { paidMerchandiseLineAmounts } from "./weighted-refund";

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("matches integer refund allocation including rounding and large amounts", async () => {
  const client = await MongoClient.connect("mongodb://127.0.0.1:27862/roundreport_" + new ObjectId() + "?replicaSet=campaignDev");
  try {
    const db = client.db(), created = new Date("2026-12-21T12:00:00Z");
    const cases = [
      { gross: [100, 101, 102], savings: [7, 0, 3], net: 191 },
      { gross: [1, 1, 1], savings: [0, 0, 0], net: 2 },
      { gross: [4000000000000001, 4000000000000001], savings: [0, 0], net: 7999999999999999 },
    ];
    const expected = new Map<string, number>();
    for (const [n, c] of cases.entries()) {
      const order = new ObjectId(), lines = c.gross.map((lineTotal, i) => ({ sku: "s" + n + "_" + i, lineTotal }));
      const campaignSnapshot = { pool: "pool", items: lines.map((line, i) => ({
        original: line.lineTotal, saving: c.savings[i], sku: line.sku,
      })) };
      const invoice = { lines, campaignSnapshot, grandTotal: c.net, shippingTotal: 0 };
      paidMerchandiseLineAmounts(invoice).forEach((amount, i) => expected.set(lines[i].sku, amount));
      await db.collection("invoices").insertOne({ _id: order, status: "paid", ...invoice });
      await db.collection("campaign_ledger").insertOne({ pool: "pool", order: String(order), status: "redeemed", created });
    }
    const rows = await productReport(db, ["pool"], reportPeriod.parse({ start: "2026-12-21", end: "2026-12-21" }));
    for (const row of rows) expect(row.paidAmount).toBe(expected.get(row.sku));
    expect(rows).toHaveLength(expected.size);
  } finally { await client.close(); }
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("reports paid product values after discounts and allocated refunds", async () => {
  const client = await MongoClient.connect("mongodb://127.0.0.1:27862/paidreport_" + new ObjectId() + "?replicaSet=campaignDev");
  try {
    const db = client.db(), order = new ObjectId(), created = new Date("2026-12-21T12:00:00Z");
    await db.collection("invoices").insertOne({
      _id: order, status: "paid", grandTotal: 140, shippingTotal: 20,
      campaignSnapshot: { items: [{ original: 100, saving: 50, sku: "a" }, { original: 100, saving: 0, sku: "b" }] },
      lines: [
        { sku: "a", title: "کالا", lineTotal: 100 },
        { sku: "gift", title: "هدیه", lineTotal: 0, giftRule: "gift" },
        { sku: "b", title: "کالای دوم", lineTotal: 100 },
      ],
    });
    await db.collection("campaign_ledger").insertOne({
      pool: "pool", order: String(order), status: "redeemed", created,
      refunded: 30, allocated: { "0": 10, "2": 20 },
    });
    const rows = await productReport(db, ["pool"], reportPeriod.parse({ start: "2026-12-21", end: "2026-12-21" }));
    expect(rows.find(row => row.sku === "a")).toMatchObject({ lineAmount: 100, paidAmount: 40, netAfterRefund: 30 });
    expect(rows.find(row => row.sku === "b")).toMatchObject({ lineAmount: 100, paidAmount: 80, netAfterRefund: 60 });
    expect(rows.find(row => row.sku === "gift")).toMatchObject({ paidAmount: 0, netAfterRefund: 0 });
  } finally { await client.close(); }
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("marks incomplete historical pricing and unallocated refunds as unknown", async () => {
  const client = await MongoClient.connect("mongodb://127.0.0.1:27862/unknownreport_" + new ObjectId() + "?replicaSet=campaignDev");
  try {
    const db = client.db(), first = new ObjectId(), second = new ObjectId(), created = new Date("2026-12-21T12:00:00Z");
    await db.collection("invoices").insertMany([
      { _id: first, status: "paid", grandTotal: 80, shippingTotal: 0, campaignSnapshot: {}, lines: [{ sku: "a", lineTotal: 100 }] },
      { _id: second, status: "paid", grandTotal: 90, shippingTotal: 0,
        campaignSnapshot: { items: [{ original: 100, saving: 10 }] }, lines: [{ sku: "b", lineTotal: 100 }] },
    ]);
    await db.collection("campaign_ledger").insertMany([
      { pool: "pool", order: String(first), status: "redeemed", created, refunded: 0 },
      { pool: "pool", order: String(second), status: "redeemed", created, refunded: 5 },
    ]);
    const rows = await productReport(db, ["pool"], reportPeriod.parse({ start: "2026-12-21", end: "2026-12-21" }));
    expect(rows.find(row => row.sku === "a")).toMatchObject({ paidAmount: null, netAfterRefund: null, pricingReviewOrders: 1 });
    expect(rows.find(row => row.sku === "b")).toMatchObject({ paidAmount: 90, netAfterRefund: null, unallocatedOrders: 1 });
  } finally { await client.close(); }
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("flags the whole order when a refund exceeds a paid line", async () => {
  const client = await MongoClient.connect("mongodb://127.0.0.1:27862/overpaidreport_" + new ObjectId() + "?replicaSet=campaignDev");
  try {
    const db = client.db(), order = new ObjectId(), created = new Date("2026-12-21T12:00:00Z");
    await db.collection("invoices").insertOne({ _id: order, status: "paid", grandTotal: 150, shippingTotal: 0,
      campaignSnapshot: { items: [{ original: 100, saving: 50 }, { original: 100, saving: 0 }] },
      lines: [{ sku: "a", lineTotal: 100 }, { sku: "b", lineTotal: 100 }] });
    await db.collection("campaign_ledger").insertOne({ pool: "pool", order: String(order),
      status: "redeemed", created, refunded: 51, allocated: { "0": 51 } });
    const rows = await productReport(db, ["pool"], reportPeriod.parse({ start: "2026-12-21", end: "2026-12-21" }));
    for (const row of rows) expect(row).toMatchObject({ allocationReviewOrders: 1, netAfterRefund: null });
  } finally { await client.close(); }
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("reports real invoice, gift and visitor snapshots", async () => {
  const client = await MongoClient.connect("mongodb://127.0.0.1:27862/report_" + new ObjectId() + "?replicaSet=campaignDev");
  try {
    const db = client.db(), order = new ObjectId(), created = new Date("2026-12-21T12:00:00Z");
    await db.collection("invoices").insertOne({
      _id: order, status: "paid", subtotal: 100, discountTotal: 10, grandTotal: 110,
      campaignSnapshot: { productSavings: 6, savings: 10, shippingSavings: 2, gifts: [{ retail: 20 }] },
      lines: [
        { productSlug: "item", sku: "item", title: "کالا", qty: 1, lineTotal: 100 },
        { productSlug: "gift", sku: "gift", title: "هدیه", qty: 2, lineTotal: 0, giftRule: "gift", unitCostSnapshot: 7 },
      ],
    });
    await db.collection("campaign_ledger").insertOne({ pool: "pool", order: String(order), account: "account",
      status: "redeemed", created, quote: { payable: 110, cost: 5, effects: [{ id: "gift", title: "هدیه", action: "gift", amount: 0 }] } });
    await db.collection("campaign_events").insertOne({ pool: "pool", visitor: "visitor", event: "landing_view", created });
    const period = reportPeriod.parse({ start: "2026-12-21", end: "2026-12-21" });
    const [days, products, rewards] = await Promise.all([
      dailyReport(db, ["pool"], period), productReport(db, ["pool"], period), rewardReport(db, ["pool"], period),
    ]);
    expect(days[0]).toMatchObject({ paid: 1, uniqueVisitors: 1, grossMerchandise: 100, netMerchandise: 90, giftCost: 14, campaignDiscount: 10 });
    expect(products).toHaveLength(2); expect(rewards).toHaveLength(1);
    expect(summarizeCampaignDays(days)).toMatchObject({ orders: 1, payable: 110, giftCost: 14 });
  } finally { await client.close(); }
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("attributes only recorded line refunds once for stacked orders", async () => {
  const client = await MongoClient.connect("mongodb://127.0.0.1:27862/refundreport_" + new ObjectId() + "?replicaSet=campaignDev");
  try {
    const db = client.db(), order = new ObjectId(), created = new Date("2026-12-21T12:00:00Z");
    await db.collection("invoices").insertOne({ _id: order, status: "paid", lines: [
      { productSlug: "a", sku: "a", title: "کالا", lineTotal: 100 },
      { productSlug: "gift", sku: "gift", title: "هدیه", lineTotal: 0, giftRule: "second~gift" },
      { productSlug: "b", sku: "b", title: "کالای دوم", lineTotal: 80 },
    ] });
    await db.collection("campaign_ledger").insertMany(["first", "second"].map(pool => ({
      pool, order: String(order), status: "redeemed", created, refunded: 60,
      allocated: { "0": 25, "2": 15, shipping: 10 },
    })));
    const period = reportPeriod.parse({ start: "2026-12-21", end: "2026-12-21" });
    const rows = await productReport(db, ["first", "second"], period);
    expect(rows.find(r => r.sku === "a")).toMatchObject({ lineAmount: 100, allocatedRefund: 25, afterAllocatedRefund: 75, unallocatedOrders: 1 });
    expect(rows.find(r => r.sku === "b")).toMatchObject({ lineAmount: 80, allocatedRefund: 15, afterAllocatedRefund: 65, unallocatedOrders: 1 });
    expect(rows.find(r => r.sku === "gift")).toMatchObject({ allocatedRefund: 0, unallocatedOrders: 0 });
    expect((await productReport(db, ["first"], period)).some(r => r.sku === "gift")).toBe(false);
  } finally { await client.close(); }
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("flags inconsistent allocations instead of reporting invented refunds", async () => {
  const client = await MongoClient.connect("mongodb://127.0.0.1:27862/refundreview_" + new ObjectId() + "?replicaSet=campaignDev");
  try {
    const db = client.db(), order = new ObjectId(), created = new Date("2026-12-21T12:00:00Z");
    await db.collection("invoices").insertOne({ _id: order, status: "paid",
      lines: [{ productSlug: "a", sku: "a", title: "کالا", lineTotal: 100 }] });
    await db.collection("campaign_ledger").insertOne({ pool: "first", order: String(order),
      status: "redeemed", created, refunded: 40, allocated: { "0": 101 } });
    const rows = await productReport(db, ["first"], reportPeriod.parse({ start: "2026-12-21", end: "2026-12-21" }));
    expect(rows[0]).toMatchObject({ allocatedRefund: 0, afterAllocatedRefund: 100, allocationReviewOrders: 1 });
  } finally { await client.close(); }
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("groups settled sales by verified Tehran payment date, independent of reservation date", async () => {
  const client = await MongoClient.connect("mongodb://127.0.0.1:27862/paiddayreport_" + new ObjectId() + "?replicaSet=campaignDev");
  try {
    const db = client.db(), customer = new ObjectId();
    await db.collection("invoices").insertMany([
      { _id: new ObjectId(), userId: customer, status: "paid", paidAt: new Date("2026-12-20T20:30:00Z"),
        subtotal: 100, discountTotal: 10, grandTotal: 110, shippingTotal: 20,
        campaignSnapshot: { pool: "pool", components: [{ pool: "pool", version: 1 }] } },
      { _id: new ObjectId(), userId: customer, status: "refunded", paidAt: new Date("2026-12-21T20:31:00Z"),
        subtotal: 200, discountTotal: 0, grandTotal: 200, shippingTotal: 0,
        campaignSnapshot: { pool: "primary", components: [{ pool: "pool", version: 1 }] } },
      { _id: new ObjectId(), userId: new ObjectId(), status: "paid", paidAt: new Date("2026-12-21T20:31:00Z"),
        subtotal: 500, discountTotal: 0, grandTotal: 500, shippingTotal: 0 },
      { _id: new ObjectId(), userId: new ObjectId(), status: "paid", paidAt: new Date("2026-12-20T20:30:00Z"),
        subtotal: "unknown", discountTotal: 0, grandTotal: 100, shippingTotal: 0,
        campaignSnapshot: { pool: "pool" } },
    ]);
    const rows = await paymentDayReport(db, ["pool"], reportPeriod.parse({ start: "2026-12-21", end: "2026-12-22" }));
    expect(rows).toEqual([
      { _id: "2026-12-21", orders: 2, customers: 2, payable: null, grossMerchandise: null,
        netMerchandise: null, discount: null, shipping: null, averageOrderValue: null, reviewOrders: 1 },
      { _id: "2026-12-22", orders: 1, customers: 1, payable: 200, grossMerchandise: 200,
        netMerchandise: 200, discount: 0, shipping: 0, averageOrderValue: 200, reviewOrders: 0 },
    ]);
  } finally { await client.close(); }
});
