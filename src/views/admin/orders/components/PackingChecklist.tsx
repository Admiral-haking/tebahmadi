'use client';

import { useEffect, useState, useTransition } from 'react';
import { Alert, Checkbox, CircularProgress, FormControlLabel, Stack, Typography } from '@mui/material';
import { getPackingChecklistAction, setPackingChecklistItemAction } from '@/app/admin/orders/[id]/actions';

type Checklist = Extract<Awaited<ReturnType<typeof getPackingChecklistAction>>, { ok: true }>;

export default function PackingChecklist({
  invoiceId,
  onReadyChange,
}: { invoiceId: string; onReadyChange: (ready: boolean) => void }) {
  const [data, setData] = useState<Checklist | null>(null);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;
    getPackingChecklistAction(invoiceId).then(result => {
      if (!active) return;
      if (result.ok) setData(result);
      else setError('دریافت چک‌لیست ممکن نشد.');
    }).catch(() => { if (active) setError('دریافت چک‌لیست ممکن نشد.'); });
    return () => { active = false; };
  }, [invoiceId]);

  useEffect(() => {
    onReadyChange(Boolean(data && (!data.required || data.overridden || data.items.every(item => item.done))));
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
      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  );
}
