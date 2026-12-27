'use client';

import { useEffect, useRef, useState } from 'react';
import { useCart, type CartLine } from '@/hooks/cart/useCart';
import type { CartAttribution } from '@/features/cart/cart-domain';

type LinkedLine = { line: CartLine; qty: number };
type Result = { lines?: LinkedLine[]; error?: string; priceChanged?: boolean; attribution?:CartAttribution;
  selection?:{context:string;ids:string[]} };

/** Import a server-validated Telegram basket without replacing the existing cart. */
export default function TelegramOrderLink() {
  const { addFixedLine, addPerUnitLine, setAttribution, setCampaignSelection, lines } = useCart();
  const actions = useRef({ addFixedLine, addPerUnitLine, setAttribution, setCampaignSelection, lines });
  actions.current = { addFixedLine, addPerUnitLine, setAttribution, setCampaignSelection, lines };
  const request = useRef<{ token: string; promise: Promise<Result> } | null>(null);
  const applied = useRef(false);
  const [notice, setNotice] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const url = new URL(window.location.href);
    const token = url.searchParams.get('tg_order');
    if (!token || applied.current) return;
    let active = true;
    const clean = () => {
      url.searchParams.delete('tg_order');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    };
    const storageKey = 'app:telegram-order:' + token;
    try {
      if (sessionStorage.getItem(storageKey)) {
        applied.current = true;
        clean();
        setNotice('این سبد قبلاً به سبد خرید شما افزوده شده است.');
        return;
      }
    } catch { /* Storage may be disabled. */ }
    if (!request.current || request.current.token !== token) {
      request.current = {
        token,
        promise: fetch('/api/store/telegram-order/' + encodeURIComponent(token), {
          cache: 'no-store', referrerPolicy: 'no-referrer',
        }).then(response => response.json() as Promise<Result>),
      };
    }
    setNotice('در حال دریافت سبد سفارش…');
    setFailed(false);
    void request.current.promise.then(body => {
      if (!active || applied.current) return;
      if (!Array.isArray(body.lines) || !body.lines.length) throw new Error(body.error || 'دریافت سبد ممکن نشد.');
      if (body.lines.some(item => !item.line?.variantId || !Number.isFinite(item.qty) || item.qty <= 0))
        throw new Error('اطلاعات سبد معتبر نیست.');
      applied.current = true;
      const emptyCart=actions.current.lines.length===0;
      for (const { line, qty } of body.lines) {
        if (line.priceModel === 'per_unit') actions.current.addPerUnitLine(line, qty, line.unitOfMeasure);
        else actions.current.addFixedLine(line, qty);
      }
      if(body.attribution)actions.current.setAttribution(body.attribution);
      if(emptyCart&&body.selection)actions.current.setCampaignSelection(body.selection);
      try { sessionStorage.setItem(storageKey, '1'); } catch { /* Storage may be disabled. */ }
      clean();
      setNotice(body.priceChanged
        ? 'قیمت بعضی کالاها از زمان ساخت لینک تغییر کرده است. قیمت‌های فعلی را پیش از پرداخت بررسی کنید.'
        : 'کالاهای لینک سفارش به سبد شما اضافه شدند. پیش از پرداخت سبد را بررسی کنید.');
    }).catch(error => {
      if (!active) return;
      request.current = null;
      setFailed(true);
      setNotice(error instanceof Error ? error.message : 'دریافت سبد ممکن نشد.');
    });
    return () => { active = false; };
  }, [attempt]);

  if (!notice) return null;
  return <div role={failed ? 'alert' : 'status'} style={{ marginBlock: 12, padding: 14, borderRadius: 12, border: '1px solid currentColor' }}>
    {notice}
    {failed && <> <button type="button" onClick={() => setAttempt(n => n + 1)}>تلاش دوباره</button></>}
  </div>;
}
