'use client';

import { useEffect, useState, useTransition } from 'react';
import { Alert, Button, Checkbox, CircularProgress, FormControlLabel, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { getPackingChecklistAction, setPackingChecklistItemAction, savePackingEvidenceAction, scanPackingItemAction } from '@/app/admin/orders/[id]/actions';
import { packingEvidenceSummary, type PackingEvidence } from '@/telegram/packing-evidence';

type Checklist = Extract<Awaited<ReturnType<typeof getPackingChecklistAction>>, { ok: true }>;

export default function PackingChecklist({
  invoiceId,
  onReadyChange,
}: { invoiceId: string; onReadyChange: (ready: boolean) => void }) {
  const [data, setData] = useState<Checklist | null>(null);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const [evidence,setEvidence]=useState<Record<string,PackingEvidence>>({});
  const [weight,setWeight]=useState('');
  const [scan,setScan]=useState('');

  useEffect(() => {
    let active = true;
    getPackingChecklistAction(invoiceId).then(result => {
      if (!active) return;
      if (result.ok) {
        setData(result);
        if(result.required){setEvidence(result.evidence??{});setWeight(String(result.packageWeightGrams||''));}
      }
      else setError('دریافت چک‌لیست ممکن نشد.');
    }).catch(() => { if (active) setError('دریافت چک‌لیست ممکن نشد.'); });
    return () => { active = false; };
  }, [invoiceId]);

  useEffect(() => {
    onReadyChange(Boolean(data && (!data.required || data.overridden ||
      data.items.every(item => item.done)&&packingEvidenceSummary({_id:invoiceId,lines:data.lines?.map(l=>({title:l.title,qty:l.quantity}))},data.evidence).complete&&Number(data.packageWeightGrams)>0)));
  }, [data, onReadyChange]);

  function change(index: number, done: boolean) {
    if (!data?.required) return;
    startTransition(async () => {
      setError('');
      try {
        const result = await setPackingChecklistItemAction(invoiceId, data.hash, index, done);
        const fresh = await getPackingChecklistAction(invoiceId);
        if (fresh.ok) setData(fresh);
        if (!result.ok) setError('ثبت مورد انجام نشد. ممکن است سفارش تغییر کرده باشد.');
      } catch {
        setError('ثبت چک‌لیست انجام نشد. دوباره تلاش کنید.');
      }
    });
  }
  function updateEvidence(index:number,patch:Partial<PackingEvidence>) {
    setEvidence(old=>({...old,[index]:{...(old[index]??{quantity:0,variantConfirmed:false,unitWeightGrams:null,issue:'none' as const,note:''}),...patch}}));
  }
  function saveEvidence(index:number,packageWeight=false) {
    if(!data?.required)return;
    startTransition(async()=>{
      setError('');
      try {
        const result=await savePackingEvidenceAction(invoiceId,data.hash,index,packageWeight?Number(weight):evidence[index],packageWeight);
        if(!result.ok){setError('اطلاعات معتبر نیست یا سفارش تغییر کرده است.');return;}
        const fresh=await getPackingChecklistAction(invoiceId);
        if(fresh.ok&&fresh.required)setData(fresh);
      } catch {setError('ثبت اطلاعات بسته‌بندی انجام نشد.');}
    });
  }
  function scanItem() {
    startTransition(async()=>{
      try {
        const result=await scanPackingItemAction(invoiceId,scan);
        if(!result.ok){setError('بارکد یا شناسه با یک قلم مشخص از سفارش تطبیق ندارد.');return;}
        updateEvidence(result.index,{variantConfirmed:true});
        setScan('');setError('');
      } catch {setError('بررسی بارکد انجام نشد.');}
    });
  }

  if (error && !data) return <Alert severity="warning">{error}</Alert>;
  if (!data) return <CircularProgress size={18} />;
  if (!data.required) return null;
  const completed = data.items.filter(item => item.done).length;
  return (
    <Stack spacing={0.75} sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 1.5 }}>
      <Typography fontWeight={700}>چک‌لیست بسته‌بندی</Typography>
      <Typography variant="caption" color="text.secondary">
        {data.overridden ? 'مجوز استثنا ثبت شده است.' : `تأییدشده: ${completed.toLocaleString('fa-IR')} از ${data.items.length.toLocaleString('fa-IR')}`}
      </Typography>
      {data.items.map((item, index) => (
        <FormControlLabel key={index} label={item.label} control={
          <Checkbox checked={item.done} disabled={pending} onChange={(_, checked) => change(index, checked)} />
        } />
      ))}
      <Typography fontWeight={700}>بررسی واقعی اقلام</Typography>
      <Stack direction="row" spacing={1}>
        <TextField size="small" label="اسکن بارکد یا شناسه کالا" value={scan} onChange={e=>setScan(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();scanItem();}}}/>
        <Button disabled={pending||!scan.trim()} onClick={scanItem}>تطبیق</Button>
      </Stack>
      {(data.lines??[]).map((line,index)=>{
        const entry=evidence[index]??{quantity:0,variantConfirmed:false,unitWeightGrams:null,issue:'none' as const,note:''};
        return <Stack key={index} spacing={1} sx={{p:1,border:1,borderColor:'divider',borderRadius:1}}>
          <Typography>{line.title} · تعداد سفارش {line.quantity.toLocaleString('fa-IR')}</Typography>
          <TextField size="small" type="number" label="تعداد بررسی‌شده" value={entry.quantity} onChange={e=>updateEvidence(index,{quantity:Number(e.target.value)})}/>
          <TextField size="small" type="number" label="وزن واقعی هر واحد (گرم)" value={entry.unitWeightGrams??''} onChange={e=>updateEvidence(index,{unitWeightGrams:e.target.value?Number(e.target.value):null})}/>
          <FormControlLabel label="واریانت صحیح است" control={<Checkbox checked={entry.variantConfirmed} onChange={e=>updateEvidence(index,{variantConfirmed:e.target.checked})}/>}/>
          <TextField select size="small" label="مشکل قلم" value={entry.issue} onChange={e=>updateEvidence(index,{issue:e.target.value as PackingEvidence['issue']})}>
            {[['none','بدون مشکل'],['damaged','آسیب‌دیده'],['shortage','کسری'],['wrong_variant','واریانت اشتباه']].map(([value,label])=><MenuItem key={value} value={value}>{label}</MenuItem>)}
          </TextField>
          <TextField size="small" label="توضیح" value={entry.note} onChange={e=>updateEvidence(index,{note:e.target.value})}/>
          <Button disabled={pending} onClick={()=>saveEvidence(index)}>ثبت بررسی قلم</Button>
        </Stack>;
      })}
      <TextField size="small" type="number" label="وزن واقعی بسته نهایی (گرم)" value={weight} onChange={e=>setWeight(e.target.value)}/>
      <Button disabled={pending} onClick={()=>saveEvidence(0,true)}>ثبت وزن بسته</Button>
      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  );
}
