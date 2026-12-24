import { describe, expect, it } from "vitest";
import { selectPublicCampaignEntries } from "./public-entries";

describe("public campaign entries", () => {
  it("selects the highest-priority configured banner and floating gift entry independently", () => {
    expect(selectPublicCampaignEntries([
      { _id: "1", checkout: { priority: 8 }, data: { slug: "gift", title: "هدیه", headline: "هدیه رویداد", homeBanner: false, floatingButton: true } },
      { _id: "2", checkout: { priority: 3 }, data: { slug: "sale", title: "فروش", headline: "فروش رویداد", bannerLabel: "مشاهده", homeBanner: true, floatingButton: true } },
      { _id: "3", checkout: { priority: 9 }, data: { slug: "new", title: "جدید", headline: "جدیدترین", bannerLabel: "شروع", homeBanner: true, floatingButton: false } },
    ])).toEqual({
      banner: { slug: "new", title: "جدید", headline: "جدیدترین", bannerLabel: "شروع" },
      floating: { slug: "gift", title: "هدیه" },
    });
  });

  it("does not expose incomplete or disabled entries", () => {
    expect(selectPublicCampaignEntries([
      { _id: "4", checkout: { priority: 10 }, data: { slug: "missing-label", title: "بدون برچسب", headline: "", homeBanner: true } },
      { _id: "5", checkout: { priority: 9 }, data: { slug: "disabled", title: "خاموش", headline: "", homeBanner: false, floatingButton: false } },
    ])).toEqual({ banner: null, floating: null });
  });
});
