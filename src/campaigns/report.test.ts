import {it,expect} from "vitest";
import {reportPeriod,refundBreakdown} from "./report";
it("includes the full last Tehran business day",()=>{
 const range=reportPeriod.parse({start:"2026-12-21",end:"2026-12-21"});
 expect(range.from.toISOString()).toBe("2026-12-20T20:30:00.000Z");
 expect(range.until.toISOString()).toBe("2026-12-21T20:30:00.000Z");
});
it("blocks reversed and excessive ranges",()=>{
 for(const end of ["2025-12-31","2026-12-31"])expect(reportPeriod.safeParse({start:"2026-01-01",end}).success).toBe(false);
});

it("keeps historical unsplit receipts and separates shipping from merchandise",()=>{
 expect(refundBreakdown(100,75,15)).toEqual({productRefund:60,shippingRefund:15,unallocatedRefund:25});
 expect(refundBreakdown(30,0,0).unallocatedRefund).toBe(30);
});

it("fills quiet Tehran business days in a requested range",async()=>{
 const {fillReportDays}=await import("./report");
 const row={_id:"2026-12-20",reserved:1,released:0,paid:0,customers:0,payable:0,refunded:0,cost:0,restored:0,grossMerchandise:0,netMerchandise:0,campaignDiscount:0,shippingSubsidy:0,giftRetail:0,giftCost:0,averageOrderValue:0,uniqueVisitors:0,landingViews:0,fortuneReadings:0,campaignViews:0,rewardImpressions:0,rewardSelections:0,rewardRemovals:0,checkoutStarts:0,productRefund:0,shippingRefund:0,unallocatedRefund:0};
 const days=fillReportDays("2026-12-20","2026-12-22",[row]);
 expect(days.map(day=>day._id)).toEqual(["2026-12-20","2026-12-21","2026-12-22"]);
 expect(days[2].reserved).toBe(0);
});
