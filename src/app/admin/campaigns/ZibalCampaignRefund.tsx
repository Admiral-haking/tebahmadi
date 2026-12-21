'use client';

import { useRef, useState } from 'react';
import type { RefundPart } from '@/campaigns/refundAllocation';
import WeightedRefundSuggestion from '@/components/admin/WeightedRefundSuggestion';

type Line = { title: string; sku: string };
export default function ZibalCampaignRefund({ order, pool, remaining, lines, onChange }: {
  order: string; pool: string; remaining: number; lines: Line[]; onChange: () => void;
}) {
  const operation = useRef<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  return <details>
    <summary>درخواست مستقیم بازپرداخت زیبال</summary>
    <p>مبلغ به کارت پرداخت‌کننده برمی‌گردد. پس از تأیید زیبال، وضعیت دفتر مالی با استعلام ثبت می‌شود.</p>
    <form onSubmit={async event => {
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
      <label>سهم ارسال<input name="shipping" type="number" min="0" step="1" /></label>
      <label><input name="returnAll" type="checkbox" /> تمام کالاها و هدایا تحویل انبار شده‌اند</label>
      <button disabled={busy || remaining <= 0}>ثبت درخواست زیبال</button>
    </form>
    <p role="status">{message}</p>
  </details>;
}
