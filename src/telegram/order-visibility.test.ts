import { describe, expect, it } from "vitest";
import { formatTelegramVariant, renderOrderSummary } from "./order";

describe("Telegram order visibility",()=>{
  const order={_id:"x",number:"INV-1",status:"paid",progress:{current:"packaged-posted"},
    addressSnapshot:{fname:"فاطمه",lname:"مظفری",phone:"+989123456789",state:"اصفهان",city:"شاهین شهر",address:"نشانی نمونه",postalCode:"1234567890"},
    tapinShipment:{orderId:42,status:2,barcode:"0451234567"},
    lines:[{title:"روغن",qty:2,variantSummary:"weightGrams: 73 / volumeMl: 60"}]};
  it("shows a normalized full mobile and delivery address only in private details",()=>{
    const privateText=renderOrderSummary(order,undefined,true);
    expect(privateText).toContain("09123456789");
    expect(privateText).toContain("نشانی نمونه");
    expect(privateText).toContain("1234567890");
    const shared=renderOrderSummary(order);
    expect(shared).not.toContain("09123456789");
    expect(shared).not.toContain("نشانی نمونه");
    expect(shared).not.toContain("1234567890");
  });
  it("shows the site/carrier discrepancy without claiming postal acceptance",()=>{
    const text=renderOrderSummary(order);
    expect(text).toContain("آمادهٔ تحویل به پست");
    expect(text).toContain("وضعیت سایت جلوتر");
    expect(text).toContain("وزن خالص: ۷۳ گرم");
    expect(text).toContain("حجم: ۶۰ میلی‌لیتر");
  });
  it("normalizes international and Persian mobile numbers without exposing malformed values",()=>{
    for(const phone of ["۰۹۱۲۳۴۵۶۷۸۹","+989123456789","00989123456789","٩٨٩١٢٣٤٥٦٧٨٩"]) {
      expect(renderOrderSummary({...order,addressSnapshot:{phone}},undefined,true)).toContain("09123456789");
    }
    const invalid=renderOrderSummary({...order,addressSnapshot:{phone:"9891***6425"}},undefined,true);
    expect(invalid).toContain("شماره معتبر ثبت نشده");
    expect(invalid).not.toContain("98916425");
  });
  it("includes the private financial and delivery breakdown when enabled",()=>{
    const text=renderOrderSummary({...order,subtotal:500000,discountTotal:10000,shippingTotal:179000,grandTotal:669000,paymentMethod:"zibal",transportName:"پست پیشتاز"},undefined,true);
    expect(text).toContain("زیبال");
    expect(text).toContain("پست پیشتاز");
    expect(text).toContain("۶۶۹٬۰۰۰ تومان");
    expect(text).toContain("هزینه ارسال");
  });
  it("keeps financial details after an unusually long legacy address",()=>{
    const text=renderOrderSummary({...order,addressSnapshot:{...order.addressSnapshot,fname:'&'.repeat(1000),address:'<'.repeat(10000)},
      lines:Array.from({length:10},()=>({title:'&'.repeat(1000),variantSummary:'<'.repeat(1000)})),grandTotal:669000},undefined,true);
    expect(text).toContain('۶۶۹٬۰۰۰ تومان');
    expect(text).toContain('کد پستی');
    expect(text).toContain('0451234567');
    expect(text).toContain('ردیف دیگر');
    expect(text.length).toBeLessThan(3800);
  });
  it("does not override visibility preferences",()=>{
    const text=renderOrderSummary(order,{messageTitle:"سفارش",fields:{customer:false,location:false,financial:false,campaign:false}},true);
    expect(text).not.toContain("09123456789");
    expect(text).not.toContain("نشانی نمونه");
    expect(formatTelegramVariant("color: سبز")).toBe("رنگ: سبز");
  });
  it("uses saved variant attributes for older orders and shows measured quantities",()=>{
    const text=renderOrderSummary({...order,lines:[{title:"روغن",priceModel:"per_unit",requestedQty:250,requestedUnit:"g",
      attributesSnapshot:{volumeMl:60,weightGrams:73}}],campaignSnapshot:{title:"یلدا",gifts:[{title:"تینت"}]}},undefined,true);
    expect(text).toContain("حجم: ۶۰ میلی‌لیتر");
    expect(text).toContain("وزن خالص: ۷۳ گرم");
    expect(text).toContain("۲۵۰ گرم");
    expect(text).toContain("جشنواره · یلدا");
    expect(text).toContain("هدایا · ۱");
  });
});
