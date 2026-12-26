import { describe, expect, it } from "vitest";
import { normalizeTelegramQuery, shipmentSearchFilter, shipmentView } from "./shipment-view";
import { renderOrderSummary } from "./order";
import { menuKeyboard, parseMenuCallback } from "./menu";

describe("Telegram shipment navigation and search",()=>{
  it("normalizes Persian and Arabic digits and treats search as literal text",()=>{
    expect(normalizeTelegramQuery("  ۰۹۱۲ ٣٤٥ ")).toBe("0912 345");
    const filter=shipmentSearchFilter("روغن .*");
    expect(JSON.stringify(filter)).toContain("\\\\.");
    expect(shipmentSearchFilter(" ")).toBeNull();
    expect(JSON.stringify(shipmentSearchFilter("۱۷۵۷۷۳۶۰"))).toContain('"tapinShipment.orderId":17577360');
  });
  it("shows operational status separately from financial status",()=>{
    const view=shipmentView({_id:"x",number:"INV-1",tapinShipment:{orderId:42,status:70,barcode:"0451234567",statusHistory:[{status:7,changedAt:"2026-12-01T10:00:00Z"}]}});
    expect(view.text).toContain("تأییدشدهٔ مدیر مالی");
    expect(view.text).toContain("تحویل گیرنده");
    expect(view.text).toContain("0451234567");
    expect(view.next).toBeNull();
  });
  it("offers only the next allowed preparation step",()=>{
    expect(shipmentView({_id:"x",tapinShipment:{orderId:42,status:1}}).next?.status).toBe(2);
    expect(shipmentView({_id:"x",tapinShipment:{orderId:42,status:0,statusHistory:[{status:7}]}}).next).toBeNull();
    expect(shipmentView({_id:"x"}).next).toBeNull();
  });
  it("does not print raw variant objects or customer phone in summaries",()=>{
    const text=renderOrderSummary({_id:"x",number:"INV-1",status:"paid",addressSnapshot:{phone:"09151231234"},lines:[{title:"روغن",qty:2,attributesSnapshot:{volumeMl:60}}]});
    expect(text).toContain("روغن");
    expect(text).not.toContain("volumeMl");
    expect(text).not.toContain("09151231234");
  });
  it("accepts only known navigation callbacks",()=>{
    expect(parseMenuCallback("menu:page:shipments")).toEqual({page:"shipments"});
    expect(parseMenuCallback("menu:action:shipment")).toEqual({action:"shipment"});
    expect(menuKeyboard("viewer","find",false).inline_keyboard.flat().some(b=>b.callback_data==="menu:action:find")).toBe(true);
    expect(parseMenuCallback("menu:action:delete_shipment")).toBeNull();
  });
});
