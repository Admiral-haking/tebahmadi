'use client';

import { useRef, useState } from 'react';
import type { RefundPart } from '@/campaigns/refundAllocation';
import WeightedRefundSuggestion from '@/components/admin/WeightedRefundSuggestion';
import type { ShippingRefundMode } from '@/payments/refundShipping';
import type { GiftReturnMode } from '@/payments/refundGift';

type Line = { title: string; sku: string };
export default function ZibalCampaignRefund({ order, pool, remaining, lines, onChange }: {
  order: string; pool: string; remaining: number; lines: Line[]; onChange: () => void;
}) {
  const operation = useRef<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [shippingPolicy, setShippingPolicy] = useState<ShippingRefundMode>();
  const [giftPolicy, setGiftPolicy] = useState<GiftReturnMode>();
  const [couponPolicy, setCouponPolicy] = useState<'legacy' | 'full_refund' | 'retain'>();
  const [loading, setLoading] = useState(false);
  async function loadPolicy() {
    setLoading(true); setMessage('');
    try {
      const response = await fetch('/api/admin/zibal-refunds?' + new URLSearchParams({ invoiceId: order, pool }), { cache: 'no-store' });
      if (!response.ok) throw Error('دریافت سیاست بازپرداخت ناموفق بود.');
      const preview = (await response.json()).preview;
      setShippingPolicy(preview.shippingRefund); setGiftPolicy(preview.giftReturn); setCouponPolicy(preview.couponRestore);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'دریافت سیاست ناموفق بود.'); }
    finally { setLoading(false); }
  }
  return <details onToggle={event => {
    if (event.currentTarget.open && !shippingPolicy && !loading) void loadPolicy();
  }}>
    <summary>درخواست مستقیم بازپرداخت زیبال</summary>
    <p>مبلغ به کارت پرداخت‌کننده برمی‌گردد. پس از تأیید زیبال، وضعیت دفتر مالی با استعلام ثبت می‌شود.</p>
    {!shippingPolicy && <button type="button" disabled={loading} onClick={() => void loadPolicy()}>دریافت سیاست بازپرداخت</button>}
    {shippingPolicy && <form onSubmit={async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      if (!confirm('درخواست انتقال وجه به کارت پرداخت‌کننده ثبت شود؟')) return;
      operation.current ??= crypto.randomUUID();
      const parts: RefundPart[] = lines.map((_, line) => ({ line, amount: Number(data.get('line' + line)) }));
      parts.push({ line: 'shipping', amount: Number(data.get('shipping')) });
      const selected = parts.filter(part => part.amount > 0);
      if (!selected.length && Number(data.get('amount')) < remaining) {
        setMessage('سهم اقلام یا ارسال را برای بازپرداخت جزئی وارد کنید.'); return;
      }
      setBusy(true); setMessage('');
      try {
        const response = await fetch('/api/admin/zibal-refunds', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'request', invoiceId: order, pool, operation: operation.current,
            amount: Number(data.get('amount')), parts: selected.length ? selected : undefined, returnAll: data.has('returnAll') }) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? 'درخواست ناموفق بود.');
        operation.current = null;
        form.reset();
        setMessage(result.result.phase === 'review' ? 'وضعیت درخواست نیازمند بررسی است. در صفحه بازپرداخت زیبال استعلام بگیرید.' : 'درخواست ثبت شد. در صفحه بازپرداخت زیبال استعلام بگیرید.');
        onChange();
      } catch (error) { setMessage(error instanceof Error ? error.message : 'درخواست ناموفق بود.'); }
      finally { setBusy(false); }
    }}>
      <WeightedRefundSuggestion invoiceId={order} pool={pool} disabled={busy || remaining <= 0} />
      <label>مبلغ به تومان<input name="amount" type="number" min="1" max={remaining} step="1" required /></label>
      {lines.map((line, index) => <label key={index}>{line.title} · {line.sku}<input name={'line' + index} type="number" min="0" step="1" /></label>)}
      {shippingPolicy === 'never' ? <p>هزینه ارسال این سفارش قابل بازپرداخت نیست.</p> :
        <label>سهم ارسال<input name="shipping" type="number" min="0" step="1" /></label>}
      {shippingPolicy === 'full_order_only' && <p>ارسال فقط همراه بازپرداخت کامل مبلغ سفارش قابل بازپرداخت است.</p>}
      {giftPolicy === 'require_received' && <p>پیش از بازپرداخت کامل، تحویل همه هدایا به انبار الزامی است.</p>}
      {giftPolicy === 'require_received_before_any_refund' && <p>پیش از هر بازپرداخت جزئی یا کامل، تحویل همه هدایا به انبار الزامی است.</p>}
      {couponPolicy === 'full_refund' && <p>سهم کد پس از تأیید بازپرداخت کامل بازگردانده می‌شود.</p>}
      {couponPolicy === 'retain' && <p>سهم کد تخفیف بازگردانده نمی‌شود.</p>}
      <label><input name="returnAll" type="checkbox" /> تمام کالاها و هدایا تحویل انبار شده‌اند</label>
      <button disabled={busy || remaining <= 0}>ثبت درخواست زیبال</button>
    </form>}
    <p role="status">{message}</p>
  </details>;
}
