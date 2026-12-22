'use client';

import { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, FormControlLabel, MenuItem, Stack, TextField, Typography } from '@mui/material';
import type { RefundPolicy } from '@/payments/refundPolicy';

const url = '/api/admin/refund-policy';
export default function RefundPolicySettings() {
  const [policy, setPolicy] = useState<RefundPolicy>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function load() {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw Error('دریافت سیاست مرجوعی ناموفق بود.');
    setPolicy((await response.json()).policy);
  }
  useEffect(() => { void load().catch(error => setMessage(error.message)); }, []);
  return <Stack dir="rtl" spacing={2} component="section">
    <Typography variant="h6">سیاست پیشنهاد بازپرداخت مرجوعی</Typography>
    {message && <Alert severity="info" role="status">{message}</Alert>}
    {!policy ? <Button onClick={() => void load().catch(error => setMessage(error.message))}>دریافت تنظیمات</Button> :
      <Stack spacing={2} component="form" onSubmit={async event => {
        event.preventDefault(); setBusy(true); setMessage('');
        try {
          const response = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(policy) });
          const body = await response.json();
          if (!response.ok) throw Error(body.error ?? 'ذخیره تنظیمات ناموفق بود.');
          setPolicy(body.policy); setMessage('سیاست برای سفارش‌های جدید ذخیره شد.');
        } catch (error) { setMessage(error instanceof Error ? error.message : 'ذخیره تنظیمات ناموفق بود.'); }
        finally { setBusy(false); }
      }}>
        <TextField select label="روش پیشنهاد مبلغ" value={policy.method} onChange={event => setPolicy({ ...policy, method: event.target.value as RefundPolicy['method'] })}>
          <MenuItem value="manual">بررسی دستی</MenuItem>
          <MenuItem value="paid_value">تناسب با ارزش پرداخت‌شده و مقدار تحویل انبار</MenuItem>
        </TextField>
        <FormControlLabel control={<Checkbox checked={policy.legacyPreview} onChange={event => setPolicy({ ...policy, legacyPreview: event.target.checked })} />}
          label="اجازه پیشنهاد برای سفارش‌های قدیمی فاقد نسخه سیاست" />
        <Typography variant="body2">ارسال جداگانه بررسی می‌شود. هیچ مبلغی خودکار پرداخت نمی‌شود. سیاست سفارش‌های جدید هنگام ثبت نگهداری خواهد شد.</Typography>
        <Button type="submit" variant="contained" disabled={busy}>ذخیره سیاست</Button>
        <Button type="button" disabled={busy} onClick={() => void load().catch(error => setMessage(error.message))}>دریافت نسخه جاری</Button>
      </Stack>}
  </Stack>;
}
