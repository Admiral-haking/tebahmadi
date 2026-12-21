import { describe, expect, it, vi } from "vitest";
vi.mock("@/orders/models/Invoice",()=>({InvoiceModel:{}}));
vi.mock("./checklist",()=>({packingReady:vi.fn()}));
import { canRecordFulfillment } from "./fulfillment";
describe("fulfillment transitions",()=>{
  it("requires packing to start before completion and rejects repeats",()=>{
    expect(canRecordFulfillment("packed",{})).toBe(false);
    expect(canRecordFulfillment("packing",{})).toBe(true);
    expect(canRecordFulfillment("packed",{packingAt:new Date()})).toBe(true);
    expect(canRecordFulfillment("packing",{packingAt:new Date()})).toBe(false);
    expect(canRecordFulfillment("confirmed",{confirmedAt:new Date()})).toBe(false);
  });
});
