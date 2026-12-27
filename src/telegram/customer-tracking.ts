import { tapinOperationalStatus } from '@/services/tapin/operational-status';
import { tapinStatusLabel, tapinStatusPresentation } from '@/services/tapin/statuses';
import { escapeHtml, type Order } from './order';
import { boundedTelegramLines } from './order-presentation';

const stages:Record<string,string> = {
  'in-progress':'در حال آماده‌سازی', 'packaged-posted':'ارسال‌شده', 'order-finished':'تحویل‌شده',
};

// Customer history contains only public operational events. Financial and
// internal operator notes must never be copied into this view.
export function customerTrackingPage(order:Order,page=0) {
  const rows:Array<{at:number;label:string;description?:string}>=[];
  const add=(date:Date|string|undefined,label:string,description?:string)=>{
    const at=date?new Date(date).getTime():NaN;
    if(Number.isFinite(at))rows.push({at,label,description});
  };
  for(const entry of order.tapinShipment?.statusHistory??[]) {
    const operational=tapinOperationalStatus(entry.status);
    if(operational===null||[70,71,72].includes(entry.status))continue;
    add(entry.changedAt,tapinStatusLabel(operational),tapinStatusPresentation(operational).customerMessage);
  }
  if(!rows.length)for(const entry of order.progress?.history??[]) {
    if(stages[entry.state])add(entry.changedAt,stages[entry.state]);
  }
  const unique=[...new Map(rows.map(row=>[row.at+':'+row.label,row])).values()].sort((a,b)=>a.at-b.at);
  const size=5, index=Math.max(0,Math.min(page,Math.max(0,Math.ceil(unique.length/size)-1)));
  const fmt=new Intl.DateTimeFormat('fa-IR',{timeZone:'Asia/Tehran',dateStyle:'short',timeStyle:'short'});
  const lines=['🕘 <b>مراحل ارسال '+escapeHtml(order.number)+'</b>'];
  for(const row of unique.slice(index*size,(index+1)*size))
    lines.push('',escapeHtml(row.label)+' · '+fmt.format(new Date(row.at)),...(row.description?[escapeHtml(row.description)]:[]));
  if(!unique.length)lines.push('هنوز تاریخچه ارسال ثبت نشده است.');
  return {text:boundedTelegramLines(lines),page:index,hasNext:(index+1)*size<unique.length};
}
