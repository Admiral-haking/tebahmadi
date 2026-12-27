'use client';
import { useState } from 'react';

export default function ConnectTelegram({ token }: { token?: string }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(method: 'POST' | 'DELETE') {
    setBusy(true);
    try {
      const response = await fetch('/api/telegram/customer-link', {
        method, headers: { 'Content-Type': 'application/json' },
        ...(method === 'POST' ? { body: JSON.stringify({ token }) } : {}),
      });
      const result = await response.json();
      setMessage(response.ok ? (method === 'POST' ? 'در گفت‌وگوی خصوصی ربات این فرمان را بفرستید: /connectconfirm ' + result.confirmation : 'اتصال تلگرام قطع شد.') : result.error ?? 'درخواست انجام نشد.');
    } catch { setMessage('اتصال شبکه برقرار نشد. دوباره تلاش کنید.'); }
    finally { setBusy(false); }
  }
  return <main dir="rtl" style={{ maxWidth: 560, margin: '3rem auto', padding: '1.5rem' }}>
    <h1>اتصال حساب تلگرام</h1>
    <p>با اتصال، فقط سفارش‌های همین حساب را در گفت‌وگوی خصوصی ربات می‌بینید. پیش از تأیید مطمئن شوید پیوند را از ربات خودتان گرفته‌اید.</p>
    {token && <button disabled={busy} onClick={() => void submit('POST')}>تأیید اتصال حساب</button>}
    <button disabled={busy} onClick={() => void submit('DELETE')}>قطع اتصال تلگرام</button>
    <p role="status">{message}</p>
  </main>;
}
