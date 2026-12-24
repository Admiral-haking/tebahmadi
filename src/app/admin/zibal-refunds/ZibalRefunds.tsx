'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import RefundPolicySettings from './RefundPolicySettings';
import WeightedRefundSuggestion from '@/components/admin/WeightedRefundSuggestion';
import type { ShippingRefundMode } from '@/payments/refundShipping';
import type { GiftReturnMode } from '@/payments/refundGift';
import { Alert, Box, Button, Checkbox, FormControlLabel, Stack, TextField, Typography } from '@mui/material';

type Config = { enabled: boolean; accountId: string; tokenConfigured: boolean; keyReady: boolean };
type Row = { _id: string; invoiceId: string; amount: number; status: string; meta: { zibal: { phase: string; pool?: string } } };
type Preview = { remaining: number; allocationAvailable: boolean; shipping: number; shippingRefund: ShippingRefundMode; giftReturn: GiftReturnMode; couponRestore: 'legacy' | 'full_refund' | 'retain'; lines: { title: string; sku: string; remaining: number }[] };
const url = '/api/admin/zibal-refunds';
const phases: Record<string, string> = { sending: 'در حال ارسال', accepted: 'در انتظار تأیید زیبال', review: 'نیازمند بررسی', completed: 'تأییدشده', failed: 'ناموفق' };

export default function ZibalRefunds({ invoiceId }: { invoiceId: string }) {
  const [config, setConfig] = useState<Config>();
  const [rows, setRows] = useState<Row[]>([]);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [selectedInvoice, setSelectedInvoice] = useState(invoiceId);
  const [preview, setPreview] = useState<Preview>();
  const operation = useRef<string | null>(null);
  const inspection = useRef(0);
  const load = useCallback(async () => {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error('دریافت اطلاعات ناموفق بود.');
    const result = await response.json();
    setConfig(result.config); setRows(result.rows);
  }, []);
  useEffect(() => { void load().catch(error => setMessage(error.message)); }, [load]);
  const inspectInvoice = useCallback(async (id: string) => {
    const request = ++inspection.current;
    setPreview(undefined);
    if (!/^[a-f0-9]{24}$/.test(id)) { setMessage('شناسه فاکتور معتبر نیست.'); return; }
    try {
      const response = await fetch(url + '?invoiceId=' + id, { cache: 'no-store' });
      if (!response.ok) throw new Error('فاکتور برای بازپرداخت در دسترس نیست.');
      const body = await response.json();
      if (request === inspection.current) { setPreview(body.preview); setMessage(''); }
    } catch (error) {
      if (request === inspection.current) setMessage(error instanceof Error ? error.message : 'بررسی فاکتور ناموفق بود.');
    }
  }, []);
  useEffect(() => { if (invoiceId) void inspectInvoice(invoiceId); }, [invoiceId, inspectInvoice]);
  async function send(method: 'PUT' | 'POST', body: unknown) {
    const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error((await response.json()).error ?? 'درخواست ناموفق بود.');
    return response.json();
  }
  async function run(action: () => Promise<void>) {
    setBusy(true); setMessage('');
    try { await action(); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'درخواست ناموفق بود.'); }
    finally { setBusy(false); }
  }
  return <Stack dir="rtl" spacing={3} sx={{ maxWidth: 850, mx: 'auto', p: { xs: 2, md: 4 } }}>
    <Typography variant="h4" fontWeight={800}>بازپرداخت زیبال</Typography>
    {message && <Alert severity="info" role="status">{message}</Alert>}
    {config && <Box component="form" onSubmit={event => {
      event.preventDefault();
      void run(async () => {
        await send('PUT', { enabled: config.enabled, accountId: config.accountId, ...(token ? { accessToken: token } : {}) });
        setToken(''); setMessage('تنظیمات ذخیره شد.');
      });
    }}>
      <Stack spacing={2}>
        <Typography>بانکداری شرکتی زیبال و توکن دسترسی را پس از فعال‌سازی در پنل زیبال وارد کنید.</Typography>
        {!config.keyReady && <Alert severity="warning">کلید رمزگذاری سرور تنظیم نشده است.</Alert>}
        <TextField label="شناسه حساب بانکداری شرکتی" value={config.accountId} onChange={event => setConfig({ ...config, accountId: event.target.value })} />
        <TextField label="توکن دسترسی جدید" type="password" autoComplete="new-password" value={token} onChange={event => setToken(event.target.value)} helperText={config.tokenConfigured ? 'توکن ذخیره شده است. برای حفظ آن این فیلد را خالی بگذارید.' : 'توکن هنوز تنظیم نشده است.'} />
        <FormControlLabel control={<Checkbox checked={config.enabled} onChange={event => setConfig({ ...config, enabled: event.target.checked })} />} label="اجازه ثبت درخواست بازپرداخت در زیبال" />
        <Button type="submit" variant="contained" disabled={busy || !config.keyReady}>ذخیره تنظیمات</Button>
      </Stack>
    </Box>}
    <RefundPolicySettings />
    <Box component="form" onSubmit={event => {
      event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
      if (!confirm('درخواست انتقال وجه به کارت پرداخت‌کننده در زیبال ثبت شود؟')) return;
      operation.current ??= crypto.randomUUID();
      void run(async () => {
        const parts = preview ? [
          ...preview.lines.map((_, line) => ({ line, amount: Number(data.get('line' + line)) })),
          { line: 'shipping', amount: Number(data.get('shipping')) },
        ].filter(part => part.amount > 0) : [];
        const result = await send('POST', { action: 'request', invoiceId: selectedInvoice,
          amount: Number(data.get('amount')), operation: operation.current, ...(parts.length ? { parts } : {}) });
        operation.current = null; form.reset(); setPreview(undefined); setMessage(phases[result.result.phase] ?? result.result.phase);
      });
    }}>
      <Stack spacing={2}>
        <Typography variant="h6">درخواست سفارش بدون جشنواره</Typography>
        <TextField name="invoiceId" label="شناسه فاکتور" required value={selectedInvoice}
          onChange={event => { inspection.current++; setSelectedInvoice(event.target.value.trim()); setPreview(undefined); }}
          inputProps={{ dir: 'ltr', pattern: '[a-f0-9]{24}' }} />
        <Button type="button" onClick={() => void inspectInvoice(selectedInvoice)}>بررسی فاکتور</Button>
        {preview && <>
          <Typography>مانده قابل بازپرداخت {preview.remaining.toLocaleString('fa-IR')} تومان</Typography>
          {preview.allocationAvailable && <WeightedRefundSuggestion key={selectedInvoice} invoiceId={selectedInvoice} disabled={busy || !preview.remaining} />}
          {!preview.allocationAvailable && <Alert severity="warning">تفکیک مبلغ با سابقه یا فاکتور سازگار نیست. بازپرداخت کل مانده نیازمند بررسی مدیر است.</Alert>}
          {preview.shippingRefund !== 'manual' && <Alert severity="info">{preview.shippingRefund === 'never'
            ? 'هزینه ارسال این سفارش قابل بازپرداخت نیست.'
            : 'هزینه ارسال فقط همراه بازپرداخت کامل مبلغ سفارش قابل بازپرداخت است.'}</Alert>}
          {preview.giftReturn === 'require_received' && <Alert severity="info">پیش از بازپرداخت کامل، همه هدایا باید در انبار تحویل شوند.</Alert>}
          {preview.giftReturn === 'require_received_before_any_refund' && <Alert severity="info">پیش از هر بازپرداخت جزئی یا کامل، همه هدایا باید در انبار تحویل شوند.</Alert>}
          {preview.couponRestore !== 'legacy' && <Typography variant="body2">{preview.couponRestore === 'full_refund'
            ? 'سهم کد پس از تأیید بازپرداخت کامل بازگردانده می‌شود.' : 'سهم کد تخفیف بازگردانده نمی‌شود.'}</Typography>}
          {preview.allocationAvailable && preview.lines.map((line, index) => <TextField key={index}
            name={'line' + index} label={line.title + ' · ' + line.sku} type="number"
            helperText={'سقف قلم ' + line.remaining.toLocaleString('fa-IR')}
            inputProps={{ min: 0, max: line.remaining, step: 1 }} />)}
          {preview.allocationAvailable && preview.shippingRefund !== 'never' && <TextField name="shipping" label="سهم ارسال" type="number"
            inputProps={{ min: 0, max: preview.shipping, step: 1 }} />}
          <TextField name="amount" label="مبلغ کل به تومان" type="number" required inputProps={{ min: 1, max: preview.remaining, step: 1 }} />
        </>}
        <Button type="submit" variant="outlined" disabled={busy || !config?.enabled || !preview || !preview.remaining}>ثبت درخواست بازپرداخت</Button>
      </Stack>
    </Box>
    <Typography variant="h6">درخواست‌های اخیر</Typography>
    {rows.map(row => <Stack key={row._id} spacing={1} sx={{ borderBottom: 1, borderColor: 'divider', pb: 1 }}>
      <Typography>{row.invoiceId} · {row.amount.toLocaleString('fa-IR')} تومان · {phases[row.meta.zibal.phase]}</Typography>
      {row.status === 'requested' && <Button disabled={busy} onClick={() => void run(async () => {
        const result = await send('POST', { action: 'reconcile', id: row._id });
        setMessage(phases[result.result.phase] ?? result.result.phase);
      })}>استعلام وضعیت</Button>}
      {row.status === 'requested' && ['sending', 'review'].includes(row.meta.zibal.phase) && <Box component="form" onSubmit={event => {
        event.preventDefault(); const data = new FormData(event.currentTarget);
        if (!confirm('نبود انتقال یا درخواست در انتظار را در پنل زیبال بررسی کرده‌اید؟')) return;
        void run(async () => {
          await send('POST', { action: 'resolve-unsent', id: row._id, confirmedNoTransfer: true, evidence: data.get('evidence') });
          setMessage('قفل پس از ثبت بررسی آزاد شد.');
        });
      }}>
        <Stack spacing={1}>
          <Typography variant="body2">پس از بررسی پنل زیبال و گذشت حداقل ۱۰ دقیقه، شناسه پیگیری بررسی را وارد کنید.</Typography>
          <TextField name="evidence" label="مرجع بررسی در زیبال" required inputProps={{ minLength: 10, maxLength: 250 }} />
          <FormControlLabel required control={<Checkbox />} label="نبود انتقال و درخواست در انتظار را تأیید می‌کنم" />
          <Button type="submit" disabled={busy}>ثبت بررسی و آزادسازی قفل</Button>
        </Stack>
      </Box>}
    </Stack>)}
  </Stack>;
}
