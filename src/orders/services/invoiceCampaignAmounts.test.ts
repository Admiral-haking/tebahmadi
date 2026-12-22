import { expect, it } from "vitest";
import { invoiceCampaignAmounts } from "./invoiceCampaignAmounts";

it("exposes server-allocated historical line amounts without inventing missing snapshots", () => {
  const invoice = { grandTotal: 120, shippingTotal: 0, lines: [
    { lineTotal: 100, sku: "a" }, { lineTotal: 100, sku: "b" }, { lineTotal: 0, sku: "gift", giftRule: "g" },
  ], campaignSnapshot: { pool: "p", items: [
    { original: 100, saving: 50, sku: "a" }, { original: 100, saving: 0, sku: "b" },
  ] } };
  expect(invoiceCampaignAmounts(invoice)).toEqual([40, 80, 0]);
  expect(invoiceCampaignAmounts({ ...invoice, campaignSnapshot: { pool: "p" } })).toBeNull();
  expect(invoiceCampaignAmounts({ ...invoice, grandTotal: 999 })).toBeNull();
  expect(invoiceCampaignAmounts({ ...invoice, campaignSnapshot: undefined })).toBeUndefined();
});
