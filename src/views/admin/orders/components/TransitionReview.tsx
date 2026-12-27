'use client';
import { useEffect,useState } from 'react';
import { getTransitionReviewAction,releaseTransitionLockAction } from '@/app/admin/orders/[id]/transition-review';
export default function TransitionReview({invoiceId}:{invoiceId:string}) {
  const [lock,setLock]=useState<Awaited<ReturnType<typeof getTransitionReviewAction>>>(null);
  const [reason,setReason]=useState(''),[reviewed,setReviewed]=useState(false),[message,setMessage]=useState('');
  useEffect(()=>{void getTransitionReviewAction(invoiceId).then(setLock).catch(()=>{});},[invoiceId]);
  if(!lock?.owner)return message?<p role="status">{message}</p>:null;
  return <section dir="rtl" style={{border:'1px solid #c29448',padding:16,borderRadius:12}}>
    <h3>تغییر وضعیت ناتمام</h3>
    <p>پیش از آزاد کردن، موجودی کالا و وضعیت پرداخت را بررسی و مغایرت را اصلاح کنید. آزادسازی، موجودی را تغییر نمی‌دهد.</p>
    <p>وضعیت درخواستی: {lock.target}</p>
    <label>شرح بررسی <input value={reason} onChange={e=>setReason(e.target.value)}/></label>
    <label><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/> موجودی و پرداخت را بررسی کردم</label>
    <button disabled={!reviewed||reason.trim().length<20} onClick={async()=>{
      const ok=await releaseTransitionLockAction(invoiceId,lock.owner!,reason,reviewed);
      setMessage(ok?'قفل آزاد شد.':'آزادسازی ممکن نشد. قفل باید حداقل ۱۵ دقیقه عمر داشته باشد.');
      if(ok)setLock(null);
    }}>آزادسازی پس از بررسی</button>
    <p role="status">{message}</p>
  </section>;
}
