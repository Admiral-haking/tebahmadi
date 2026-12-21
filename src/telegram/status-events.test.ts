import { describe, expect, it } from "vitest";
import { statusTelegramEvents } from "./status-events";
import { renderOrder } from "./order";

describe("payment on delivery notifications",()=>{
  it("reports the outstanding delivery charge after online payment",()=>{
    const now=new Date();
    expect(statusTelegramEvents("paid",120,now).map(e=>e.kind)).toEqual(["paid","payment_partial","status_changed"]);
    expect(statusTelegramEvents("paid",0,now).map(e=>e.kind)).toEqual(["paid","status_changed"]);
    expect(statusTelegramEvents("canceled",120,now).map(e=>e.kind)).toEqual(["canceled","status_changed"]);
    const text=renderOrder({_id:"a",grandTotal:1000,shippingDeferred:120,transaction:{paidAmount:1000}});
    expect(text).toContain("هنگام تحویل");
    expect(text).toContain(new Intl.NumberFormat("fa-IR").format(120));
  });
});
