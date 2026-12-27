import { escapeHtml, type Order } from "./order";
import { tapinNextAdminStatus, tapinOperationalStatus } from "@/services/tapin/operational-status";
import { tapinStatusAdvancesToShipment, tapinStatusLabel, tapinStatusPresentation } from "@/services/tapin/statuses";

export type Shipment = {
  orderId: number;
  shopId?: string;
  barcode?: string | null;
  status: number;
  syncedAt?: Date | string | null;
  statusChangedAt?: Date | string | null;
  statusHistory?: Array<{status:number;changedAt?:Date|string}>;
};

export function normalizeTelegramQuery(value:string) {
  return value.trim().replace(/[۰-۹٠-٩]/g, c => String(c.charCodeAt(0) - (c >= "۰" ? 0x6f0 : 0x660))).replace(/\s+/g," ").slice(0,100);
}

export function shipmentSearchFilter(value:string):Record<string,unknown> | null {
  const q=normalizeTelegramQuery(value);
  if(q.length<2)return null;
  const escaped=q.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  const pattern={$regex:escaped,$options:"i"};
  const phone=q.replace(/^\+98/,"0").replace(/^0098/,"0");
  const clauses:Record<string,unknown>[]=[
    {number:pattern},{"tapinShipment.barcode":pattern},{"progress.packagedPostedTrackingNumber":pattern},
    {"addressSnapshot.fname":pattern},{"addressSnapshot.lname":pattern},
    {"lines.title":pattern},{"lines.sku":pattern},
  ];
  const names=q.split(" ");
  if(names.length===2) {
    const parts=names.map(part=>({$regex:part.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),$options:"i"}));
    clauses.push({"addressSnapshot.fname":parts[0],"addressSnapshot.lname":parts[1]},
      {"addressSnapshot.fname":parts[1],"addressSnapshot.lname":parts[0]});
  }
  if(/^\d{2,20}$/.test(q)) {
    if(Number.isSafeInteger(Number(q)))clauses.push({"tapinShipment.orderId":Number(q)});
    clauses.push({"addressSnapshot.phone":{$in:[q,phone]}});
  }
  if(/^\+?\d{10,15}$/.test(q))clauses.push({"addressSnapshot.phone":{$in:[q,phone,"+98"+phone.replace(/^0/,"")]}});
  return {$or:clauses};
}

function dateLabel(value?:Date|string|null) {
  if(!value)return "ثبت نشده";
  const date=new Date(value);
  return Number.isNaN(date.getTime())?"ثبت نشده":new Intl.DateTimeFormat("fa-IR-u-ca-persian",{timeZone:"Asia/Tehran",dateStyle:"short",timeStyle:"short"}).format(date);
}

export function shipmentView(order:Order & {tapinShipment?:Shipment|null}) {
  const s=order.tapinShipment;
  if(!s)return {text:"🚚 <b>مرسوله تاپین</b>\nبرای این سفارش هنوز مرسوله‌ای در تاپین ثبت نشده است.",next:null};
  const history=s.statusHistory??[];
  const operational=tapinOperationalStatus(s.status,history);
  const next=tapinNextAdminStatus(s.status,history);
  const siteSent=order.progress?.current==="packaged-posted"||order.progress?.current==="order-finished";
  const lines=[
    "🚚 <b>مرسوله تاپین</b>",
    "سفارش <code>"+escapeHtml(order.number)+"</code>",
    "شناسه تاپین <code>"+escapeHtml(s.orderId)+"</code>",
    "بارکد <code>"+escapeHtml(s.barcode||"ثبت نشده")+"</code>",
    "",
    "📍 <b>وضعیت پستی</b> · "+(operational===null?"هنوز تأیید نشده":escapeHtml(tapinStatusLabel(operational))),
  ];
  if(siteSent)lines.push("وضعیت سایت · "+(order.progress?.current==="order-finished"?"تحویل‌شده":"ارسال‌شده"));
  if(siteSent&&(operational===null||!tapinStatusAdvancesToShipment(operational)))
    lines.push("⚠️ پذیرش پستی هنوز در گزارش تاپین تأیید نشده است. بارکد را بررسی و دوباره استعلام کنید.");
  if([70,71,72].includes(s.status))lines.push("وضعیت مالی تاپین · "+escapeHtml(tapinStatusLabel(s.status)));
  if(operational!==null&&!siteSent)lines.push(escapeHtml(tapinStatusPresentation(operational).nextStep));
  lines.push("آخرین همگام‌سازی · "+dateLabel(s.syncedAt));
  if(history.length) {
    lines.push("","🕘 <b>رویدادهای اخیر</b>");
    for(const entry of history.slice(-4).reverse())lines.push("• "+escapeHtml(tapinStatusLabel(entry.status))+" · "+dateLabel(entry.changedAt));
  }
  return {text:lines.join("\n"),next:siteSent?null:next};
}
