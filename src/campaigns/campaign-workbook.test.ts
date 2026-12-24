import { expect, it } from "vitest";
import { inflateRawSync } from "node:zlib";
import { writeCampaignWorkbook } from "./campaign-workbook";
import { fillReportDays } from "./report";

function zipEntries(buffer: Buffer) {
  const entries = new Map<string, string>();
  const end = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) throw Error("not a ZIP");
  let offset = buffer.readUInt32LE(end + 16);
  while (buffer.readUInt32LE(offset) === 0x02014b50) {
    const method = buffer.readUInt16LE(offset + 10), size = buffer.readUInt32LE(offset + 20);
    const nameSize = buffer.readUInt16LE(offset + 28), extra = buffer.readUInt16LE(offset + 30);
    const comment = buffer.readUInt16LE(offset + 32), local = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString("utf8", offset + 46, offset + 46 + nameSize);
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const compressed = buffer.subarray(start, start + size);
    entries.set(name, (method === 8 ? inflateRawSync(compressed) : compressed).toString("utf8"));
    offset += 46 + nameSize + extra + comment;
  }
  return entries;
}

it("exports RTL sheets with numeric amounts and untrusted names as text", async () => {
  const file = await writeCampaignWorkbook({
    slug: "test", start: "2026-12-21", end: "2026-12-21", truncated: false,
    days: fillReportDays("2026-12-21", "2026-12-21", []),
    paymentDays: [{ _id: "2026-12-21", orders: 1, customers: 1, payable: 90,
      grossMerchandise: 100, netMerchandise: 90, discount: 10, shipping: 0,
      averageOrderValue: 90, reviewOrders: 0 }],
    products: [{ _id: "a", productSlug: "a", sku: "=1+1", title: "کالا", giftRule: null, gift: false,
      units: 2, lineAmount: 100, lineCount: 1, allocatedRefund: 25, afterAllocatedRefund: 75,
      paidAmount: 80, netAfterRefund: 55, pricingReviewOrders: 0, unallocatedOrders: 0, allocationReviewOrders: 0 }],
    rewards: [], cohorts: { new: { customers: 0, orders: 0 }, returning: { customers: 0, orders: 0 },
      unknown: { customers: 0, orders: 0 }, unmatchedOrders: 0 },
    orders: { totals: { orders: 0, customers: 0, gross: 0, payable: 0, refunded: 0,
      productDiscount: 0, campaignDiscount: 0, coupon: 0, shippingSubsidy: 0 }, days: [] },
  });
  const entries = zipEntries(file);
  expect(entries.get("xl/workbook.xml")).toContain("محصولات");
  expect(entries.get("xl/workbook.xml")).toContain("روز پرداخت");
  const sheets = [...entries].filter(([name]) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)).map(([, xml]) => xml).join("");
  expect(sheets).toContain('rightToLeft="1"');
  expect(sheets).not.toMatch(/<f[ >]/);
  expect(sheets).toContain(">55<");
  expect([...entries.values()].join("")).toContain("=1+1");
});
