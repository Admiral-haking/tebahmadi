import { describe, expect, it } from "vitest";
import { maskPhone, escapeHtml, orderEvents, renderOrder, renderOrderSummary } from "./order";

describe("Telegram order projection", () => {
  it("projects a recorded warehouse return without inventing a refund",()=>{
    const at=new Date("2026-01-04");
    const events=orderEvents({_id:"abc",telegramEvents:[
      {id:"created",kind:"created",at:new Date("2026-01-01")},
      {id:"receipt",kind:"return_received",at},
    ]});
    expect(events.map(e=>e.kind)).toEqual(["created","return_received"]);
  });
  it("masks contact and escapes HTML", () => {
    expect(maskPhone("09151231234")).toBe("0915***1234");
    expect(maskPhone("123")).toBe("***");
    expect(escapeHtml('<a & "b">')).toBe('&lt;a &amp; &quot;b&quot;&gt;');
  });
  it("derives stable events from persisted history", () => {
    const invoice = { _id:"abc", status:"paid", paidAt:new Date("2026-01-02"), createdAt:new Date("2026-01-01"), progress:{history:[{state:"in-progress",changedAt:new Date("2026-01-03")}]} };
    expect(orderEvents(invoice)).toEqual(orderEvents(invoice));
    expect(orderEvents(invoice).map(e=>e.kind)).toEqual(["created","paid","preparing"]);
  });
  it("excludes private address and payment secrets", () => {
    const invoice={_id:"abc",number:"42",addressSnapshot:{fname:"<Ali>",phone:"09151231234",address:"secret",postalCode:"secret"},paymentMethodData:{token:"secret",status:"paid"},lines:[]};
    const text=renderOrder(invoice);
    expect(text).toContain("&lt;Ali&gt;");
    expect(text).not.toContain("secret");
    expect(text).not.toContain("09151231234");
  });
  it("keeps recent routine order changes inside the structured order card", () => {
    const text = renderOrderSummary({ _id: "abc", number: "INV-1", status: "paid" }, undefined, false, false, ["paid", "preparing"]);
    expect(text).toContain("آخرین تغییر");
    expect(text).toContain("پرداخت موفق");
    expect(text).toContain("شروع آماده‌سازی");
  });
});
