'use client';

import { useState } from 'react';
import { Alert, Button, Card, CardContent, Stack, TextField, Typography } from '@mui/material';
import { publishOrderMessage } from '@/app/admin/orders/[id]/customer-message';
import { tapinStatusLabel } from '@/services/tapin/statuses';

type Entry = { id?:string; at:string; actor?:string; kind?:string; reason?:string; before?:unknown; after?:unknown };
const labels:Record<string,string> = { status:'تغییر وضعیت پرداخت', progress:'تغییر مرحله', financial:'تغییر مبلغ', lines:'تغییر اقلام', shipment_edit:'ویرایش مرسوله تاپین', shipment_status:'تغییر وضعیت تاپین' };
const values:Record<string,string> = { paid:'پرداخت‌شده', pending:'در انتظار پرداخت', canceled:'لغوشده',
  refunded:'بازپرداخت‌شده', 'in-progress':'آماده‌سازی', 'packaged-posted':'ارسال‌شده', 'order-finished':'تحویل‌شده' };
function display(value:unknown):string {
  if(typeof value==='number')return value.toLocaleString('fa-IR');
  if(typeof value==='string')return values[value]??value;
  if(value===null||value===undefined)return 'ثبت نشده';
  if(Array.isArray(value))return value.map(row=>Array.isArray(row)?row.map(display).join(' · '):display(row)).join(' | ');
  if(typeof value==='object') {
    const names:Record<string,string>={subtotal:'کالاها',discount:'تخفیف',shipping:'ارسال',total:'مبلغ نهایی'};
    return Object.entries(value).map(([key,v])=>(names[key]??key)+' '+display(v)).join(' · ');
  }
  return 'جزئیات ثبت شده';
}
const date = new Intl.DateTimeFormat('fa-IR',{timeZone:'Asia/Tehran',dateStyle:'medium',timeStyle:'short'});
export default function OrderOperationHistory({entries=[], recipientEntries=[], progressEntries=[], shipmentEntries=[]}:{
  entries?:Entry[];recipientEntries?:Entry[];
  progressEntries?:Array<{state:string;changedAt:string}>;
  shipmentEntries?:Array<{status:number;changedAt:string}>;
}) {
  const all: Array<Entry & {label:string}>=[...entries.map(e=>({...e,label:labels[e.kind??'']??'عملیات'})),
    ...recipientEntries.map(e=>({...e,label:'اصلاح گیرنده'})),
    ...progressEntries.map(e=>({at:e.changedAt,label:'مرحله سفارش · '+(values[e.state]??e.state)})),
    ...shipmentEntries.map(e=>({at:e.changedAt,label:'تاپین · '+tapinStatusLabel(e.status)}))]
    .filter(e=>Number.isFinite(new Date(e.at).getTime())).sort((a,b)=>new Date(b.at).getTime()-new Date(a.at).getTime());
  return <Card variant="outlined" sx={{borderRadius:4}}><CardContent><Stack spacing={1.5}>
    <Typography variant="h6">تاریخچه عملیات سفارش</Typography>
    {!all.length&&<Typography color="text.secondary">هنوز عملیاتی ثبت نشده است.</Typography>}
    {all.map((entry,i)=><Stack key={entry.id??i} sx={{borderTop:1,borderColor:'divider',pt:1}}>
      <Typography fontWeight={700}>{entry.label} · {date.format(new Date(entry.at))}</Typography>
      <Typography variant="body2">انجام‌دهنده · {entry.actor??'سیستم'}</Typography>
      {entry.reason&&<Typography variant="body2">دلیل · {entry.reason}</Typography>}
      {entry.kind&&<Typography variant="body2">از {display(entry.before)} به {display(entry.after)}</Typography>}
    </Stack>)}
  </Stack></CardContent></Card>;
}

export function CustomerOrderMessages({ id, messages=[], onChanged }: {
  id:string; messages?:Array<{id:string;at:string;text:string}>; onChanged:()=>void;
}) {
  const [text,setText]=useState(''), [error,setError]=useState(''), [busy,setBusy]=useState(false);
  async function submit() {
    setBusy(true);setError('');
    try {
      const result=await publishOrderMessage(id,text);
      if(!result.ok){setError('پیام ثبت نشد. متن و دسترسی را بررسی کنید.');return;}
      setText('');onChanged();
    } catch {setError('ارتباط برقرار نشد. متن حفظ شده است.');}
    finally {setBusy(false);}
  }
  return <Card variant="outlined" sx={{borderRadius:4}}><CardContent><Stack spacing={1.5}>
    <Typography variant="h6">پیام به مشتری</Typography>
    <Typography variant="body2" color="text.secondary">این پیام در حساب مشتری نمایش داده می‌شود. یادداشت‌های داخلی در این بخش منتشر نمی‌شوند.</Typography>
    {messages.map(m=><Typography key={m.id} variant="body2" sx={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{m.text}</Typography>)}
    {error&&<Alert severity="error">{error}</Alert>}
    <TextField multiline minRows={2} label="متن پیام" value={text} onChange={e=>setText(e.target.value)} />
    <Button disabled={busy||text.trim().length<5||text.length>1000} onClick={()=>void submit()}>انتشار پیام برای مشتری</Button>
  </Stack></CardContent></Card>;
}
