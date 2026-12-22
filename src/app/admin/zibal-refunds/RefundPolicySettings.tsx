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
    <Typography variant="h6">سیاست بازپرداخت مرجوعی</Typography>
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
        <TextField select label="روش محاسبه و کنترل مبلغ" value={policy.method} onChange={event => setPolicy({ ...policy, method: event.target.value as RefundPolicy['method'] })}>
          <MenuItem value="manual">بررسی دستی</MenuItem>
          <MenuItem value="paid_value">پیشنهاد بر اساس ارزش پرداخت‌شده و مقدار تحویل انبار</MenuItem>
          <MenuItem value="received_value">محدود کردن بازپرداخت هر قلم به مقدار تحویل‌شده</MenuItem>
        </TextField>
        <TextField select label="بازگشت هدایای فیزیکی" value={policy.giftReturn ?? 'manual'}
          onChange={event => setPolicy({ ...policy, giftReturn: event.target.value as RefundPolicy['giftReturn'] })}>
          <MenuItem value="manual">بررسی دستی</MenuItem>
          <MenuItem value="require_received">تحویل همه هدایا به انبار پیش از بازپرداخت کامل</MenuItem>
          <MenuItem value="require_received_before_any_refund">تحویل همه هدایا به انبار پیش از هر بازپرداخت</MenuItem>
        </TextField>
        <TextField select label="بازگرداندن سهم استفاده از کد تخفیف" value={policy.couponRestore ?? 'legacy'}
          onChange={event => setPolicy({ ...policy, couponRestore: event.target.value as RefundPolicy['couponRestore'] })}>
          <MenuItem value="legacy">رفتار فعلی هنگام مرجوعی کامل</MenuItem>
          <MenuItem value="full_refund">پس از تأیید بازپرداخت کامل وجه</MenuItem>
          <MenuItem value="retain">بدون بازگرداندن سهم</MenuItem>
        </TextField>
        <TextField select label="سیاست بازپرداخت هزینه ارسال" value={policy.shippingRefund ?? 'manual'}
          onChange={event => setPolicy({ ...policy, shippingRefund: event.target.value as RefundPolicy['shippingRefund'] })}>
          <MenuItem value="manual">بررسی دستی</MenuItem>
          <MenuItem value="full_order_only">فقط همراه بازپرداخت کامل مبلغ سفارش</MenuItem>
          <MenuItem value="never">بدون بازپرداخت هزینه ارسال</MenuItem>
        </TextField>
        <FormControlLabel control={<Checkbox checked={policy.legacyPreview} onChange={event => setPolicy({ ...policy, legacyPreview: event.target.checked })} />}
          label="اجازه پیشنهاد برای سفارش‌های قدیمی فاقد نسخه سیاست" />
        <Typography variant="body2">سیاست ارسال، تحویل هدایا و محدودیت انتخاب‌شده هنگام ثبت درخواست زیبال کنترل می‌شوند. هیچ مبلغی خودکار پرداخت نمی‌شود. سیاست سفارش‌های جدید هنگام ثبت نگهداری خواهد شد.</Typography>
        <Button type="submit" variant="contained" disabled={busy}>ذخیره سیاست</Button>
        <Button type="button" disabled={busy} onClick={() => void load().catch(error => setMessage(error.message))}>دریافت نسخه جاری</Button>
      </Stack>}
  </Stack>;
}
