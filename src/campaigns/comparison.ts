import type { DayReport } from "./report";

export function summarizeCampaignDays(days: DayReport[]) {
  const sum = (field: "uniqueVisitors" | "paid" | "payable" | "refunded" |
    "grossMerchandise" | "netMerchandise" | "campaignDiscount" | "shippingSubsidy" | "giftRetail") =>
    days.reduce((total, day) => total + day[field], 0);
  const orders = sum("paid"), payable = sum("payable");
  return {
    visitorDays: sum("uniqueVisitors"), orders, payable, refunded: sum("refunded"),
    gross: sum("grossMerchandise"), net: sum("netMerchandise"), discount: sum("campaignDiscount"),
    shipping: sum("shippingSubsidy"), giftRetail: sum("giftRetail"),
    giftCost: days.some(day => day.giftCost === null) ? null : days.reduce((n, day) => n + (day.giftCost ?? 0), 0),
    averageOrder: orders ? Math.round(payable / orders) : 0,
  };
}
export type CampaignComparison = ReturnType<typeof summarizeCampaignDays> & { slug: string; versions: number; truncated: boolean };
