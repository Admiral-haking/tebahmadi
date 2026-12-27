'use client';

import { useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField } from '@mui/material';
import { updateOrderRecipientAction } from '@/app/admin/orders/[id]/actions';

const fields = [
  ['fname', 'نام'], ['lname', 'نام خانوادگی'], ['phone', 'شماره همراه'],
  ['state', 'استان'], ['city', 'شهر'], ['address', 'نشانی کامل، پلاک و واحد'], ['postalCode', 'کدپستی'],
] as const;
type Field = typeof fields[number][0];

export default function RecipientEditDialog({ id, snapshot, version, registered, onChanged }: {
  id: string; snapshot: Record<string, unknown> | null; version: string; registered: boolean; onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<Field, string>>({ fname:'', lname:'', phone:'', state:'', city:'', address:'', postalCode:'' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  function show() {
    setValues(Object.fromEntries(fields.map(([key]) => [key, String(snapshot?.[key] ?? '')])) as Record<Field, string>);
    setError(''); setOpen(true);
  }
  async function save() {
    setBusy(true); setError('');
    try {
      const result = await updateOrderRecipientAction(id, values, version);
      if (!result.ok) {
        setError(({ invalid_recipient:'همه فیلدها، شماره همراه و کدپستی را بررسی کنید.',
          edit_via_tapin:'مرسوله ثبت شده است. ویرایش را از بخش تاپین انجام دهید.',
          conflict:'سفارش تغییر کرده است. صفحه را تازه‌سازی کنید.',
          order_closed:'این سفارش بسته شده است.' } as Record<string,string>)[result.reason] ?? 'ویرایش انجام نشد.');
        return;
      }
      setOpen(false); onChanged();
    } catch { setError('ارتباط برقرار نشد. اطلاعات فرم حفظ شده است.'); }
    finally { setBusy(false); }
  }
  return <>
    {registered ? <Alert severity="info">برای اصلاح گیرنده، از ویرایش مرسوله تاپین استفاده کنید.</Alert>
      : <Button onClick={show}>ویرایش مشخصات گیرنده</Button>}
    <Dialog open={open} onClose={() => !busy && setOpen(false)} fullWidth maxWidth="sm">
      <DialogTitle>ویرایش مشخصات گیرنده</DialogTitle>
      <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
        {error && <Alert severity="error">{error}</Alert>}
        {fields.map(([key, label]) => <TextField key={key} label={label} value={values[key]} required
          multiline={key === 'address'} onChange={event => setValues(old => ({ ...old, [key]:event.target.value }))} />)}
      </Stack></DialogContent>
      <DialogActions><Button disabled={busy} onClick={() => setOpen(false)}>انصراف</Button>
        <Button disabled={busy} variant="contained" onClick={() => void save()}>ذخیره</Button></DialogActions>
    </Dialog>
  </>;
}
