import { escapeHtml } from './order';
import { boundedTelegramLines } from './order-presentation';
import { tapinStatusLabel } from '@/services/tapin/statuses';

type HistoryEntry = { at?: Date | string; actor?: string; actorName?: string; user?: string;
  kind?: string; action?: string; reason?: string; note?: string };
type OrderHistory = {
  operationHistory?: HistoryEntry[];
  recipientHistory?: HistoryEntry[];
  progress?: { history?: Array<{ state: string; changedAt: Date | string }> };
  tapinShipment?: { statusHistory?: Array<{ status: number; changedAt?: Date | string }> };
};
const labels: Record<string,string> = {
  status:'تغییر وضعیت پرداخت', progress:'تغییر مرحله', financial:'تغییر مبلغ', lines:'تغییر اقلام',
  shipment_edit:'ویرایش مرسوله', shipment_status:'تغییر وضعیت تاپین', payment_review:'بررسی پرداخت',
  note:'یادداشت', assign:'واگذاری', issue:'گزارش مشکل', packing:'شروع بسته‌بندی',
  packed:'پایان بسته‌بندی', confirm:'تأیید سفارش', confirmed:'تأیید سفارش',
};
const stages:Record<string,string> = {
  'in-progress':'آماده‌سازی', 'packaged-posted':'ارسال‌شده', 'order-finished':'تحویل‌شده',
};

// This history is intended for authorized private operator chats only.
export function renderTelegramOrderHistory(number:string, order:OrderHistory, audit:HistoryEntry[], assignment?:string, page=0) {
  const rows:Array<{at:number; label:string; actor?:string; detail?:string}>=[];
  const add=(at:Date|string|undefined,label:string,actor?:string,detail?:string)=>{
    const time=at?new Date(at).getTime():NaN;
    if(Number.isFinite(time))rows.push({at:time,label,actor,detail});
  };
  for(const entry of [...(order.operationHistory??[]),...audit])
    add(entry.at,labels[entry.kind??entry.action??'']??entry.kind??entry.action??'عملیات',
      entry.actorName??entry.actor??entry.user,entry.reason??entry.note);
  for(const entry of order.recipientHistory??[])add(entry.at,'اصلاح گیرنده',entry.actor);
  for(const entry of order.progress?.history??[])add(entry.changedAt,'مرحله · '+(stages[entry.state]??entry.state));
  for(const entry of order.tapinShipment?.statusHistory??[])add(entry.changedAt,'تاپین · '+tapinStatusLabel(entry.status));
  const fmt=new Intl.DateTimeFormat('fa-IR',{timeZone:'Asia/Tehran',dateStyle:'short',timeStyle:'short'});
  const size=6;
  const lines=['🕘 <b>تاریخچه سفارش '+escapeHtml(number)+'</b> · صفحه '+(page+1).toLocaleString('fa-IR'),
    'مسئول · '+escapeHtml(assignment??'تعیین نشده')];
  for(const row of rows.sort((a,b)=>b.at-a.at).slice(page*size,(page+1)*size)) {
    lines.push('',escapeHtml(row.label)+' · '+fmt.format(new Date(row.at))+
      (row.actor?' · '+escapeHtml(row.actor):'')+(row.detail?'\n'+escapeHtml(row.detail.slice(0,200)):''));
  }
  if(!rows.length)lines.push('تاریخچه‌ای ثبت نشده است.');
  return {text:boundedTelegramLines(lines),hasNext:(page+1)*size<rows.length};
}
