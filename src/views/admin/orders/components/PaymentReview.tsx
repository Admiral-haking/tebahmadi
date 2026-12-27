'use client';
import { useState } from 'react';
import { Alert, Button, Checkbox, FormControlLabel, Stack, TextField } from '@mui/material';
import { reconcilePaymentReviewAction, releaseUnknownPaymentAction } from '@/app/admin/orders/[id]/payment-review';

export default function PaymentReview({ invoiceId, transactionId, reason, onChanged }: {
  invoiceId: string; transactionId: string; reason?: string; onChanged: () => void;
}) {
  const [note,setNote]=useState(''), [reviewed,setReviewed]=useState(false);
  const [busy,setBusy]=useState(false), [error,setError]=useState('');
  return <Alert severity="warning"><Stack gap={1}>
    پرداخت نیازمند بررسی است. شناسه تراکنش <bdi>{transactionId}</bdi>
    {(reason==='payment_order_review' || reason==='payment_request_unknown') && <>
      ثبت مجدد فقط برای پرداخت تأییدشده با مبلغ و صاحب سفارش یکسان انجام می‌شود.
      <TextField size="small" label="دلیل بررسی" value={note} onChange={e=>setNote(e.target.value)} />
      <FormControlLabel control={<Checkbox checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/>}
        label={reason==='payment_request_unknown'?'درگاه را بررسی کردم و پرداختی انجام نشده است':'پرداخت و موجودی را بررسی کردم'} />
      <Button disabled={busy||!reviewed||note.trim().length<20} onClick={async()=>{
        setBusy(true);setError('');
        try {
          const ok=reason==='payment_request_unknown'
            ? await releaseUnknownPaymentAction(invoiceId,transactionId,note,reviewed)
            : await reconcilePaymentReviewAction(invoiceId,transactionId,note,reviewed);
          if(ok)onChanged();
          else setError('ثبت ممکن نشد. مبلغ، وضعیت سفارش و موجودی را بررسی کنید.');
        } catch {setError('ارتباط برقرار نشد. وضعیت سفارش را تازه‌سازی کنید.');}
        finally {setBusy(false);}
      }}>{reason==='payment_request_unknown'?'آزادسازی پس از بررسی درگاه':'تکمیل ثبت پرداخت تأییدشده'}</Button>
      {error&&<span role="alert">{error}</span>}
    </>}
  </Stack></Alert>;
}
