'use client';
import { useState } from 'react';
import { Alert, Button, Checkbox, FormControlLabel, Stack, TextField } from '@mui/material';
import { requestTapin } from './tapin-shipment-api';

export default function TapinRegistrationReview({ invoiceId, manualId, onChanged }: {
  invoiceId: string; manualId: string; onChanged: () => void;
}) {
  const [orderId,setOrderId]=useState(''),[reason,setReason]=useState(''),[reviewed,setReviewed]=useState(false);
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const [absent,setAbsent]=useState(false);
  async function recover() {
    setBusy(true);
    try {
      await requestTapin('/api/admin/tapin/shipments',{method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({invoiceId,manualId,orderId:Number(orderId),reason,reviewed})});
      setMessage('مرسوله تأیید و به سفارش متصل شد.'); onChanged();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'بازیابی انجام نشد.'); }
    finally { setBusy(false); }
  }
  async function release() {
    setBusy(true);
    try {
      await requestTapin('/api/admin/tapin/shipments',{method:'PATCH',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({invoiceId,manualId,reason,confirmedAbsent:absent})});
      setMessage('تلاش قبلی آزاد شد. اکنون ثبت دوباره ممکن است.'); onChanged();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'آزادسازی انجام نشد.'); }
    finally { setBusy(false); }
  }
  return <Alert severity="warning"><Stack gap={1.5}>
    <strong>نتیجه ثبت تاپین نیازمند بررسی است</strong>
    <span>در پنل تاپین شناسه دستی <b dir="ltr">{manualId}</b> را پیدا کنید. اگر تاپین شناسه دستی را برنگرداند، اتصال خودکار ممکن نیست و باید از پشتیبانی تاپین کمک بگیرید.</span>
    <TextField size="small" label="شناسه عددی مرسوله تاپین" value={orderId} onChange={e=>setOrderId(e.target.value.replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-0x6f0)).replace(/\D/g,''))}/>
    <TextField size="small" label="شرح بررسی" value={reason} onChange={e=>setReason(e.target.value)} inputProps={{maxLength:250}}/>
    <FormControlLabel control={<Checkbox checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/>} label="مشخصات مرسوله را در تاپین بررسی کردم"/>
    <Button disabled={busy||!orderId||reason.trim().length<20||!reviewed} onClick={()=>void recover()}>اتصال مرسوله تأییدشده</Button>
    <FormControlLabel control={<Checkbox checked={absent} onChange={e=>setAbsent(e.target.checked)}/>} label="در تاپین بررسی کردم و هیچ مرسوله‌ای ثبت نشده است"/>
    <Button color="warning" disabled={busy||!absent||reason.trim().length<20} onClick={()=>void release()}>آزادسازی تلاش قبلی</Button>
    <span role="status">{message}</span>
  </Stack></Alert>;
}
