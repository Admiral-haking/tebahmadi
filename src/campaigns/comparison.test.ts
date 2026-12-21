import { describe, expect, it } from "vitest";
import { fillReportDays } from "./report";
import { summarizeCampaignDays } from "./comparison";

describe("campaign comparison", () => {
  it("sums visitor days and paid amounts without inventing unknown gift costs", () => {
    const days = fillReportDays("2026-12-20", "2026-12-21", []);
    Object.assign(days[0], { uniqueVisitors: 4, paid: 2, payable: 90, refunded: 10, giftCost: 20 });
    Object.assign(days[1], { uniqueVisitors: 3, paid: 1, payable: 60, giftCost: null });
    expect(summarizeCampaignDays(days)).toMatchObject({
      visitorDays: 7, orders: 3, payable: 150, refunded: 10, averageOrder: 50, giftCost: null,
    });
    expect(summarizeCampaignDays([])).toMatchObject({ orders: 0, averageOrder: 0, giftCost: 0 });
  });
});
