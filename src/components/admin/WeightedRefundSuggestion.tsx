"use client";
import { useState } from "react";

type Quote = { amount: number; lines: { index: number; received: number; unit?: string; amount: number; gift: boolean }[] };
function fill(form: HTMLFormElement, name: string, value: string) {
  const input = form.elements.namedItem(name);
  if (!(input instanceof HTMLInputElement)) return;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}
export default function WeightedRefundSuggestion({ invoiceId, pool, disabled }: {
  invoiceId: string; pool?: string; disabled?: boolean;
}) {
  const [quote, setQuote] = useState<Quote>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  return <section aria-label="محاسبه مرجوعی وزنی">
    <button type="button" disabled={disabled || busy} onClick={async () => {
      setBusy(true); setMessage(""); setQuote(undefined);
      try {
        const params = new URLSearchParams({ invoiceId, ...(pool ? { pool } : {}) });
        const response = await fetch("/api/admin/weighted-refund?" + params, { cache: "no-store" });
        const body = await response.json();
        if (!response.ok) throw Error(body.error ?? "محاسبه ممکن نشد.");
        setQuote(body.quote);
      } catch (error) { setMessage(error instanceof Error ? error.message : "وضعیت مرجوعی و سوابق مالی را بررسی کنید."); }
      finally { setBusy(false); }
    }}>محاسبه از اقلام تحویل‌شده</button>
    {quote && <>
      <p>پیشنهاد بر اساس سهم مبلغ پرداخت‌شده هر قلم و مقدار تجمعی تحویل انبار. ارسال جداگانه بررسی می‌شود.</p>
      <ul>{quote.lines.filter(line => line.received > 0).map(line => <li key={line.index}>
        ردیف {(line.index + 1).toLocaleString("fa-IR")} · {line.received.toLocaleString("fa-IR")} {line.unit ?? ""} · {line.amount.toLocaleString("fa-IR")} تومان
        {line.gift && " · هدیه"}
      </li>)}</ul>
      <button type="button" disabled={disabled || !quote.amount} onClick={event => {
        const form = event.currentTarget.form;
        if (!form) return;
        for (const line of quote.lines) fill(form, "line" + line.index, line.amount ? String(line.amount) : "");
        fill(form, "shipping", "");
        fill(form, "amount", String(quote.amount));
        setQuote(undefined);
        setMessage("مبالغ به فرم منتقل شد. پیش از ثبت، آن‌ها را بررسی کنید.");
      }}>انتقال مبالغ به فرم</button>
    </>}
    <p role="status">{message}</p>
  </section>;
}
