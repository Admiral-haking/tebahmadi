'use client';

import { useEffect, useState } from 'react';
import { getShipmentSmsAction, retryShipmentSmsAction } from '@/app/admin/orders/[id]/shipment-sms-actions';

type Entry=Extract<Awaited<ReturnType<typeof getShipmentSmsAction>>,{ok:true}>['entries'][number];
const labels:Record<string,string>={pending:'در صف',sending:'در حال ارسال',sent:'ارسال شد',failed:'ناموفق',unknown:'نتیجه نامشخص'};
export default function ShipmentSmsStatus({invoiceId}:{invoiceId:string}) {
  const [entries,setEntries]=useState<Entry[]>([]),[message,setMessage]=useState('');
  const [reason,setReason]=useState(''),[reviewed,setReviewed]=useState(false),[busy,setBusy]=useState(false);
  useEffect(()=>{
    let active=true;
    getShipmentSmsAction(invoiceId).then(r=>{if(active&&r.ok)setEntries(r.entries);}).catch(()=>{});
    return ()=>{active=false;};
  },[invoiceId]);
  async function retry(id:string) {
    setBusy(true);
    try {
      const r=await retryShipmentSmsAction(invoiceId,id,reason,reviewed);
      setMessage(r.ok?'در صف ارسال قرار گرفت.':'درخواست انجام نشد. وضعیت و مجوز را بررسی کنید.');
      if(r.ok){const fresh=await getShipmentSmsAction(invoiceId);if(fresh.ok)setEntries(fresh.entries);setReason('');setReviewed(false);}
    } catch {setMessage('ارتباط برقرار نشد.');}
    finally {setBusy(false);}
  }
  if(!entries.length)return null;
  return <section dir="rtl" style={{border:'1px solid #d5dfd7',borderRadius:16,padding:16}}>
    <h3>پیامک رهگیری</h3>
    <p role="status">{message}</p>
    {entries.map(e=><div key={e.id} style={{padding:'8px 0',borderTop:'1px solid #ddd'}}>
      <span>{labels[e.state]??e.state} · </span><b dir="ltr">{e.trackingCode}</b>
      {e.state==='unknown'&&<p>ممکن است پیام ارسال شده باشد. پیش از تلاش مجدد، گزارش سامانه پیامک را بررسی کنید.</p>}
      {['failed','unknown'].includes(e.state)&&<button disabled={busy||reason.trim().length<10||(e.state==='unknown'&&!reviewed)} onClick={()=>void retry(e.id)}>تلاش مجدد</button>}
    </div>)}
    {entries.some(e=>['failed','unknown'].includes(e.state))&&<>
      <label>دلیل تلاش مجدد <input value={reason} onChange={e=>setReason(e.target.value)} maxLength={250}/></label>
      <label><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/> گزارش سامانه پیامک را بررسی کردم</label>
    </>}
  </section>;
}
