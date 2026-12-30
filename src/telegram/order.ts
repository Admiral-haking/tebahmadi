import { createHash } from "node:crypto";
import { tapinStatusAdvancesToShipment, tapinStatusLabel } from "@/services/tapin/statuses";
import { tapinOperationalStatus } from "@/services/tapin/operational-status";
import { normalizeIranPhone } from "@/lib/format";

export const eventKinds = ["created","pending","paid","payment_failed","payment_partial","confirmed","status_changed","edited","products_changed","preparing","packing","packed","shipped","tracking","delivered","canceled","return_requested","return_received","cancellation_requested","refunded","stock_issue","processing_error","shipment_exception"] as const;
export type EventKind = typeof eventKinds[number];
export const eventLabels: Record<EventKind,string> = {
  created:"سفارش جدید",pending:"در انتظار پرداخت",paid:"پرداخت موفق",payment_failed:"پرداخت ناموفق",payment_partial:"پرداخت ناقص",confirmed:"تأیید سفارش",status_changed:"تغییر وضعیت",edited:"ویرایش سفارش",products_changed:"تغییر محصولات",preparing:"شروع آماده‌سازی",packing:"شروع بسته‌بندی",packed:"تکمیل بسته‌بندی",shipped:"ارسال سفارش",tracking:"ثبت رهگیری",delivered:"تحویل سفارش",canceled:"لغو سفارش",return_requested:"درخواست مرجوعی",return_received:"دریافت کالای مرجوعی در انبار",cancellation_requested:"درخواست لغو",refunded:"بازگشت وجه",stock_issue:"مشکل موجودی",processing_error:"خطای پردازش",shipment_exception:"نیازمند پیگیری مرسوله تاپین"
};
export function orderUpdateLabel(kinds: EventKind[]) {
  const labels=[...new Set(kinds.filter(kind=>kind!=="created").map(kind=>eventLabels[kind]))];
  if(!labels.length)return "";
  const recent=labels.slice(-3);
  const omitted=labels.length-recent.length;
  const prefix=omitted>0?new Intl.NumberFormat("fa-IR").format(omitted)+" تغییر دیگر، ":"";
  return "🔔 آخرین تغییر · "+prefix+recent.join("، ");
}
export function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
}
function telegramMobile(value: unknown) {
  const raw=normalizeIranPhone(String(value??""));
  const normalized=raw.startsWith("0098")&&raw.length===14?"0"+raw.slice(4):raw;
  return /^09\d{9}$/.test(normalized)?normalized:"";
}
export function maskPhone(value: unknown) {
  const s=telegramMobile(value);
  return s.length>=10 ? s.slice(0,4)+"***"+s.slice(-4) : "***";
}
export type Order = {
  tapinShipment?: {orderId:number;barcode?:string|null;status:number; syncedAt?:Date|string|null;statusHistory?:Array<{status:number;changedAt?:Date|string}>} | null;
  _id: unknown; number?:string; status?:string; createdAt?:Date|string; updatedAt?:Date|string; paidAt?:Date|string; refundedAt?:Date|string;
  telegramEvents?:Array<{id:string;kind:EventKind;at:Date|string;amount?:number;reason?:string}>;
  addressSnapshot?:{fname?:string;lname?:string;phone?:string;state?:string;city?:string;address?:string;postalCode?:string};
  lines?: Array<{productId?:unknown;variantId?:unknown;mediaId?:unknown;productSlug?:string;categoryNames?:string[];description?:string;title?:string;sku?:string;qty?:number;requestedQty?:number;requestedUnit?:string;unitOfMeasure?:string;priceModel?:string;variantSummary?:string;attributesSnapshot?:unknown;unitPriceEffective?:number;unitPriceBase?:number;lineTotal?:number;weightGrams?:number;customGift?:boolean;giftRule?:string}>;
  progress?:{current?:string;history?:Array<{state:string;changedAt:Date|string;trackingNumber?:string}>;packagedPostedTrackingNumber?:string};
  campaignSnapshot?:{title?:string;pool?:string;productSavings?:number;shippingSavings?:number;coupon?:number;effects?:unknown[];selected?:string[];ledgerStatus?:string;gifts?:Array<{title?:string;sku?:string;productId?:unknown;variantId?:unknown;retail?:number;rule?:string}>};
  subtotal?:number;discountTotal?:number;appliedOfferDiscount?:number;shippingTotal?:number;shippingDeferred?:number;grandTotal?:number;transportName?:string;paymentMethod?:string;
  paymentMethodData?:{status?:string};
  transaction?:{status?:string;gateway?:string;refId?:string;paidAmount?:number};
  fulfillment?:{confirmedAt?:Date|string;packingAt?:Date|string;packedAt?:Date|string}; attribution?:{source?:string};
};
export type OrderEvent = { id:string; kind:EventKind; at:string; amount?:number; reason?:string };
export function orderEvents(o: Order): OrderEvent[] {
  const result:OrderEvent[]=[];
  const add=(kind:EventKind, at:unknown, key="", amount?:number, reason?:string)=>{
    const d=new Date(at as string);
    if(!at || !Number.isFinite(d.getTime()))return;
    const iso=d.toISOString();
    const id=createHash("sha256").update(JSON.stringify([String(o._id),kind,iso,key])).digest("hex");
    result.push({id,kind,at:iso,...(typeof amount==="number"&&Number.isSafeInteger(amount)&&amount>0?{amount}:{}),...(reason?{reason}:{})});
  };
  for(const event of o.telegramEvents??[]) {
    if(eventKinds.includes(event.kind))add(event.kind,event.at,event.id,event.amount,event.reason);
  }
  if(o.telegramEvents?.some(e=>e.kind==="created")) {
    if(o.status==="refunded"&&!o.telegramEvents.some(e=>e.kind==="refunded"))add("refunded",o.refundedAt??o.updatedAt);
    return result.sort((a,b)=>a.at.localeCompare(b.at));
  }
  const infer=(kind:EventKind,at:unknown,key="")=>{
    if(!result.some(event=>event.kind===kind))add(kind,at,key);
  };
  infer("created",o.createdAt);
  if(o.status==="pending")infer("pending",o.createdAt);
  if(o.paidAt)infer("paid",o.paidAt);
  else if(o.status==="paid")infer("paid",o.createdAt);
  if(o.status==="canceled")infer("canceled",o.updatedAt);
  if(o.status==="refunded")infer("refunded",o.refundedAt??o.updatedAt);
  const payment=o.paymentMethodData?.status;
  if(payment==="failed"||payment==="rejected"||payment==="expired")infer("payment_failed",o.updatedAt);
  if(payment==="partial")infer("payment_partial",o.updatedAt);
  for(const h of o.progress?.history??[]) {
    const kind=({"in-progress":"preparing","packaged-posted":"shipped","order-finished":"delivered"} as Record<string,EventKind>)[h.state];
    if(kind)infer(kind,h.changedAt);
    if(h.trackingNumber)infer("tracking",h.changedAt,h.trackingNumber);
  }
  return result.sort((a,b)=>a.at.localeCompare(b.at));
}
export type MessageOptions={messageTitle:string;fields:{customer:boolean;location:boolean;financial:boolean;campaign:boolean}};
export function formatTelegramVariant(value?:string) {
  if(!value)return "";
  const labels:Record<string,string>={weightGrams:"وزن خالص",volumeMl:"حجم",weight:"وزن",volume:"حجم",color:"رنگ",size:"اندازه",
    "وزن خالص":"وزن خالص","وزن":"وزن","حجم":"حجم","رنگ":"رنگ","اندازه":"اندازه"};
  return value.split(/\s*\/\s*/).map(part=>{
    const match=part.match(/^([^:]+)\s*:\s*(.+)$/);
    if(!match)return part;
    const [,key,raw]=match;
    if(!labels[key.trim()])return part;
    const numeric=/^[0-9۰-۹٠-٩]+(?:[.٫][0-9۰-۹٠-٩]+)?$/.test(raw);
    const normalized=raw.replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)-(c>="۰"?0x6f0:0x660))).replace("٫",".");
    const number=numeric?new Intl.NumberFormat("fa-IR").format(Number(normalized)):raw;
    const unit=numeric&&(key==="weightGrams"||key.trim()==="وزن خالص")?" گرم":numeric&&key==="volumeMl"?" میلی‌لیتر":"";
    return labels[key.trim()]+": "+number+unit;
  }).filter(Boolean).join("، ");
}
// Older invoices may have only the attribute snapshot, without a display
// summary. Use the same labels for both representations.
export function telegramLineVariant(line: {variantSummary?:string;attributesSnapshot?:unknown}) {
  const summary=formatTelegramVariant(line.variantSummary);
  if(summary&&!summary.includes("[object Object]"))return summary;
  const snapshot=line.attributesSnapshot;
  if(!snapshot||typeof snapshot!=="object"||Array.isArray(snapshot))return "";
  const parts=Object.entries(snapshot as Record<string,unknown>).flatMap(([key,value])=>{
    if(typeof value!=="string"&&typeof value!=="number")return [];
    const raw=String(value).trim();
    return raw?[formatTelegramVariant(key+": "+raw)]:[];
  });
  return parts.join("، ");
}
export function renderOrderSummary(o:Order, options?:MessageOptions, privateDetails=false, limitedGroup=false, recentEvents:EventKind[] = []) {
  const e=escapeHtml;
  const short=(value:unknown,max:number)=>{
    const text=String(value??'');
    return text.length>max?text.slice(0,max)+'…':text;
  };
  // Limit escaped output as well as input. A string of ampersands can grow
  // several times during HTML escaping and crowd out payment and tracking.
  const escapedShort=(value:unknown,max:number)=>{
    let output='';
    for(const char of String(value??'')) {
      const escaped=e(char);
      if(output.length+escaped.length>max-1)return output+'…';
      output+=escaped;
    }
    return output;
  };
  const money=(n?:number)=>typeof n==="number"?new Intl.NumberFormat("fa-IR").format(n)+" تومان":"ثبت نشده";
  const statuses:Record<string,string>={draft:"پیش‌نویس",pending:"در انتظار پرداخت",paid:"پرداخت‌شده",canceled:"لغوشده",refunded:"بازپرداخت‌شده"};
  const progress:Record<string,string>={"in-progress":"در حال آماده‌سازی","packaged-posted":"ارسال‌شده","order-finished":"تحویل‌شده"};
  const lines=["🛍 <b>"+e(options?.messageTitle??"سفارش")+" <code>"+e(o.number)+"</code></b>",
    "وضعیت · "+e(statuses[o.status??""]??"نامشخص")+(progress[o.progress?.current??""]?" | "+progress[o.progress?.current??""]:"")];
  const update=orderUpdateLabel(recentEvents);
  if(update)lines.push(update);
  if(options?.fields.customer!==false && !limitedGroup) {
    const a=o.addressSnapshot;
    const phone=telegramMobile(a?.phone);
    lines.push("👤 "+escapedShort([a?.fname,a?.lname].filter(Boolean).join(" ")||"ثبت نشده",200));
    lines.push("📱 همراه · "+(privateDetails?"<code>"+e(phone||"شماره معتبر ثبت نشده")+"</code>":maskPhone(a?.phone)));
    if(options?.fields.location!==false&&a) {
      lines.push("📍 "+escapedShort([a.state,a.city].filter(Boolean).join("، ")||"ثبت نشده",220));
      if(privateDetails) {
        lines.push("نشانی · "+escapedShort(a.address||"ثبت نشده",650));
        lines.push("کد پستی · <code>"+e(short(a.postalCode||"ثبت نشده",20))+"</code>");
      }
    }
  }
  lines.push("","📦 <b>اقلام</b>");
  const items=o.lines??[];
  let shown=0,itemLength=0;
  for(const l of items.slice(0,6)) {
    const variant=telegramLineVariant(l);
    const quantity=l.priceModel==="per_unit" ? (l.requestedQty??1) : (l.qty??l.requestedQty??1);
    const unit=l.priceModel==="per_unit" ? ({g:"گرم",kg:"کیلوگرم",ml:"میلی‌لیتر",l:"لیتر"} as Record<string,string>)[l.requestedUnit??l.unitOfMeasure??""] : undefined;
    const line="• "+escapedShort(short(l.title,160),210)+(variant&&variant!==l.title?" · "+escapedShort(short(variant,100),140):"")+" × "+e(new Intl.NumberFormat("fa-IR").format(quantity))+(unit?" "+unit:"");
    if(itemLength+line.length>1350)break;
    lines.push(line);itemLength+=line.length;shown++;
  }
  if(items.length>shown)lines.push("و "+new Intl.NumberFormat("fa-IR").format(items.length-shown)+" ردیف دیگر");
  if(options?.fields.campaign!==false&&o.campaignSnapshot) {
    if(o.campaignSnapshot.title)lines.push("🎁 جشنواره · "+e(o.campaignSnapshot.title.slice(0,120)));
    const gifts=o.campaignSnapshot.gifts??[];
    if(gifts.length)lines.push("هدایا · "+new Intl.NumberFormat("fa-IR").format(gifts.length));
  }
  if(privateDetails&&o.transportName)lines.push("📮 روش ارسال · "+e(o.transportName));
  if(options?.fields.financial!==false) {
    if(privateDetails) {
      const gateways:Record<string,string>={zibal:"زیبال",zarinpal:"زرین‌پال",torob:"ترب‌پی",torobpay:"ترب‌پی",azkivam:"ازکی‌وام",digipay:"دیجی‌پی",snapppay:"اسنپ‌پی"};
      if(o.paymentMethod)lines.push("درگاه · "+e(gateways[o.paymentMethod.toLowerCase()]??o.paymentMethod));
      if(typeof o.subtotal==="number")lines.push("جمع کالاها · "+money(o.subtotal));
      if(typeof o.discountTotal==="number")lines.push("تخفیف · "+money(o.discountTotal));
      if(typeof o.shippingTotal==="number")lines.push("هزینه ارسال · "+money(o.shippingTotal));
    }
    lines.push("","💳 مبلغ نهایی · <b>"+money(o.grandTotal)+"</b>");
  }
  if(o.tapinShipment) {
    const shipment=o.tapinShipment;
    const postal=tapinOperationalStatus(shipment.status,shipment.statusHistory??[]);
    lines.push("🚚 وضعیت پستی · "+(postal===null?"هنوز تأیید نشده":e(tapinStatusLabel(postal))));
    if([70,71,72].includes(shipment.status))lines.push("وضعیت مالی تاپین · "+e(tapinStatusLabel(shipment.status)));
    if((o.progress?.current==="packaged-posted"||o.progress?.current==="order-finished")&&
      (postal===null||!tapinStatusAdvancesToShipment(postal)))
      lines.push("⚠️ وضعیت سایت جلوتر از گزارش پستی تاپین است. برای تأیید پذیرش پست، استعلام را تازه کنید.");
  }
  if(o.tapinShipment?.barcode||o.progress?.packagedPostedTrackingNumber)
    lines.push("رهگیری · <code>"+e(o.tapinShipment?.barcode||o.progress?.packagedPostedTrackingNumber)+"</code>");
  return lines.join("\n");
}
export function renderOrder(o:Order, baseUrl="", previousOrders?:number, options?:MessageOptions) {
  const e=escapeHtml;
  const money=(n?:number)=>typeof n==="number"?new Intl.NumberFormat("fa-IR").format(n)+" تومان":"ثبت نشده";
  const date=o.createdAt?new Intl.DateTimeFormat("fa-IR-u-ca-persian",{timeZone:"Asia/Tehran",dateStyle:"short",timeStyle:"short"}).format(new Date(o.createdAt)):"";
  const a=o.addressSnapshot;
  const statuses:Record<string,string>={draft:"پیش‌نویس",pending:"در انتظار پرداخت",paid:"پرداخت‌شده",canceled:"لغوشده",refunded:"بازگشت وجه"};
  const lines=["━━━━━━━━━━━━━━","🛍 <b>"+e(options?.messageTitle??"سفارش طب احمدی")+"</b>","شماره: "+e(o.number),"شناسه: "+e(o._id),"تاریخ: "+e(date),"وضعیت: "+e(statuses[o.status??""]??o.status),"تعداد محصولات: "+(o.lines?.length??0),"تعداد اقلام: "+(o.lines??[]).reduce((n,l)=>n+(l.qty??l.requestedQty??1),0),"منبع: "+e(o.attribution?.source??"سایت"),"","👤 <b>مشتری</b>",e([a?.fname,a?.lname].filter(Boolean).join(" ")),"تماس: "+maskPhone(a?.phone),"شهر: "+e([a?.state,a?.city].filter(Boolean).join("، "))];
  if(options?.fields.customer===false)lines.splice(lines.indexOf("👤 <b>مشتری</b>"),3);
  if(options?.fields.location===false)lines.pop();
  if(previousOrders!==undefined&&options?.fields.customer!==false)lines.push("سفارش‌های قبلی: "+previousOrders,previousOrders?"مشتری قدیمی":"مشتری جدید");
  lines.push("","📦 <b>محصولات</b>");
  for(const [i,l] of (o.lines??[]).entries()) {
    lines.push((i+1)+". "+e(l.title)+" | "+e(l.sku),"تعداد: "+e(l.qty??l.requestedQty??1));
    if(options?.fields.financial!==false)lines.push("قیمت: "+money(l.unitPriceEffective),"مجموع: "+money(l.lineTotal));
    if(l.weightGrams!==undefined)lines.push("وزن: "+e(l.weightGrams)+" گرم");
    if(options?.fields.financial!==false&&l.unitPriceBase!==undefined)lines.push("قیمت پایه: "+money(l.unitPriceBase));
    if(l.description)lines.push("توضیحات: "+e(l.description));
    if(l.categoryNames?.length)lines.push("دسته: "+e(l.categoryNames.join("، ")));
    if(baseUrl&&l.productSlug)lines.push('<a href="'+e(baseUrl+"/product/"+encodeURIComponent(l.productSlug))+'">محصول</a>');
    if(baseUrl&&/^[a-f0-9]{24}$/i.test(String(l.productId)))lines.push('<a href="'+e(baseUrl+"/admin/catalog/products/save?id="+String(l.productId))+'">مدیریت محصول</a>');
    if(l.variantSummary)lines.push(e(l.variantSummary));

  }
  if(o.campaignSnapshot&&options?.fields.campaign!==false) {
    lines.push("","🎁 <b>جشنواره</b> "+e(o.campaignSnapshot.title??o.campaignSnapshot.pool));
    if(o.campaignSnapshot.pool)lines.push("شناسه کمپین: "+e(o.campaignSnapshot.pool));
    if(o.campaignSnapshot.ledgerStatus)lines.push("وضعیت رزرو: "+e(o.campaignSnapshot.ledgerStatus));
    for(const value of o.campaignSnapshot.effects??[]) {
      if(!value||typeof value!=="object")continue;
      const effect=value as {title?:unknown;action?:unknown;amount?:unknown};
      if(typeof effect.title!=="string")continue;
      lines.push("قانون: "+e(effect.title)+(options?.fields.financial!==false&&typeof effect.amount==="number"&&effect.amount>0?" | "+money(effect.amount):""));
    }
    for(const g of o.campaignSnapshot.gifts??[])lines.push("🎁 "+e(g.title)+" | "+e(g.sku)+" | "+(options?.fields.financial===false?"":money(g.retail)));
  }
  if(options?.fields.financial!==false)lines.push("","💳 <b>مالی</b>","جمع: "+money(o.subtotal),"تخفیف: "+money(o.discountTotal),"ارسال: "+money(o.shippingTotal),"نهایی: "+money(o.grandTotal), "روش پرداخت: "+e(o.paymentMethod),"وضعیت پرداخت: "+e(o.transaction?.status??o.paymentMethodData?.status??o.status),"درگاه: "+e(o.transaction?.gateway??o.paymentMethod));
  lines.push("","🚚 "+e(o.transportName),"رهگیری: "+e(o.progress?.packagedPostedTrackingNumber??"ثبت نشده"));
  if(options?.fields.financial!==false&&o.transaction?.paidAmount!==undefined) {
    lines.push("پرداخت‌شده: "+money(o.transaction.paidAmount));
    if(o.grandTotal!==undefined)lines.push("باقی‌مانده: "+money(Math.max(0,o.grandTotal+(o.shippingDeferred??0)-o.transaction.paidAmount)));
  }
  if(options?.fields.financial!==false&&o.shippingDeferred&&o.shippingDeferred>0)lines.push("هزینه ارسال هنگام تحویل: "+money(o.shippingDeferred));
  if(o.fulfillment?.confirmedAt)lines.push("✅ سفارش تأیید شده");
  if(o.fulfillment?.packingAt)lines.push("📦 بسته‌بندی آغاز شده");
  if(o.fulfillment?.packedAt)lines.push("📦 بسته‌بندی کامل");
  if(options?.fields.financial!==false&&o.appliedOfferDiscount!==undefined)lines.push("تخفیف کد: "+money(o.appliedOfferDiscount));
  if(options?.fields.financial!==false&&o.campaignSnapshot?.productSavings!==undefined)lines.push("تخفیف جشنواره: "+money(o.campaignSnapshot.productSavings));
  if(options?.fields.financial!==false&&o.transaction?.refId&&/^[a-zA-Z0-9_-]{1,40}$/.test(o.transaction.refId))lines.push("پیگیری پرداخت: "+e(o.transaction.refId));
  if(baseUrl)lines.push('<a href="'+e(baseUrl+"/admin/orders?q="+encodeURIComponent(o.number??""))+'">مشاهده در پنل</a>');
  return lines.join("\n");
}
