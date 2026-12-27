'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Chip, Stack, TextField, Typography } from '@mui/material';
import { operationFilters, operationLabels } from '@/orders/constants/operation-filters';
import { parseJalaliInput } from '@/lib/jalali';

export default function OperationFilters({ query, counts }: { query: string; counts?: Record<string, number> }) {
  const router = useRouter();
  const initial = new URLSearchParams(query);
  const [from,setFrom]=useState(initial.get('from')??'');
  const [to,setTo]=useState(initial.get('to')??'');
  const [assignee,setAssignee]=useState(initial.get('assignee')??'');
  const [payment,setPayment]=useState(initial.get('payment')??'');
  const [shipping,setShipping]=useState(initial.get('shipping')??'');
  const [error,setError]=useState('');
  const [presets,setPresets]=useState<Array<{id:string;name:string;query:string}>>([]);
  const [presetName,setPresetName]=useState('');
  async function loadPresets() {
    try {
      const r=await fetch('/api/admin/orders/filter-presets',{cache:'no-store'});
      if(r.ok)setPresets((await r.json()).presets??[]);
    } catch {setError('دریافت فیلترهای ذخیره‌شده ممکن نشد.');}
  }
  useEffect(()=>{void loadPresets();},[]);
  async function changePreset(action:'save'|'delete',id?:string) {
    const allowed=['operation','assignee','payment','shipping','from','to','status','q'];
    const p=new URLSearchParams(query);
    for(const key of [...p.keys()])if(!allowed.includes(key))p.delete(key);
    try {
      const r=await fetch('/api/admin/orders/filter-presets',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(action==='save'?{action,name:presetName,query:p.toString()}:{action,id})});
      if(!r.ok)throw Error();
      setPresetName('');setError('');await loadPresets();
    } catch {setError('ذخیره یا حذف فیلتر انجام نشد. نام و شرایط فیلتر را بررسی کنید.');}
  }
  const navigate=(patch:Record<string,string>)=>{
    const params=new URLSearchParams(query);
    for(const [key,value] of Object.entries(patch)) {
      if(value)params.set(key,value); else params.delete(key);
    }
    params.set('page','1');
    router.push('/admin/orders?'+params.toString());
  };
  function apply() {
    if ((from && !parseJalaliInput(from)) || (to && !parseJalaliInput(to)) || (assignee && !/^\d{1,20}$/.test(assignee))) {
      setError('تاریخ شمسی و شناسه مسئول را بررسی کنید.'); return;
    }
    if(from&&to&&String(parseJalaliInput(from))>String(parseJalaliInput(to))) {setError('پایان بازه باید پس از شروع باشد.');return;}
    setError(''); navigate({from,to,assignee,payment,shipping});
  }
  const exportParams=new URLSearchParams(query);exportParams.set('export','csv');
  return <Stack spacing={1.5} sx={{p:1.5,border:1,borderColor:'divider',borderRadius:2}}>
    <Typography fontWeight={800}>فیلترهای عملیاتی</Typography>
    <Stack direction="row" flexWrap="wrap" useFlexGap gap={1}>
      <Chip clickable label="همه مراحل" color={!initial.has('operation')?'primary':'default'} onClick={()=>navigate({operation:''})}/>
      {operationFilters.map(key=><Chip key={key} clickable color={initial.get('operation')===key?'primary':'default'}
        label={operationLabels[key]+' · '+(counts?.[key]??0).toLocaleString('fa-IR')} onClick={()=>navigate({operation:key})}/>)}
    </Stack>
    <Stack direction={{xs:'column',md:'row'}} gap={1}>
      <TextField size="small" label="از تاریخ شمسی" placeholder="۱۴۰۵/۰۱/۰۱" value={from} onChange={e=>setFrom(e.target.value)}/>
      <TextField size="small" label="تا تاریخ شمسی" placeholder="۱۴۰۵/۱۲/۲۹" value={to} onChange={e=>setTo(e.target.value)}/>
      <TextField size="small" label="شناسه مسئول" value={assignee} onChange={e=>setAssignee(e.target.value)}/>
      <TextField size="small" label="روش پرداخت" value={payment} onChange={e=>setPayment(e.target.value)}/>
      <TextField size="small" label="روش ارسال" value={shipping} onChange={e=>setShipping(e.target.value)}/>
    </Stack>
    {error&&<Typography color="error" variant="caption">{error}</Typography>}
    <Stack direction="row" gap={1}>
      <Button variant="contained" onClick={apply}>اعمال فیلترها</Button>
      <Button component="a" href={'/api/admin/orders?'+exportParams.toString()}>خروجی CSV</Button>
    </Stack>
    <Stack gap={1}>
      <Typography fontWeight={700}>فیلترهای شخصی</Typography>
      <Stack direction="row" gap={1} flexWrap="wrap">
        <TextField size="small" label="نام فیلتر" value={presetName} onChange={e=>setPresetName(e.target.value)} inputProps={{maxLength:50}}/>
        <Button disabled={!presetName.trim()} onClick={()=>void changePreset('save')}>ذخیره فیلتر فعلی</Button>
      </Stack>
      {presets.map(p=><Stack key={p.id} direction="row" gap={1}>
        <Button onClick={()=>router.push('/admin/orders?'+p.query)}>{p.name}</Button>
        <Button onClick={()=>void changePreset('delete',p.id)}>حذف</Button>
      </Stack>)}
    </Stack>
  </Stack>;
}
