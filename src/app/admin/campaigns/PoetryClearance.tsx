'use client';
import { useEffect, useState } from 'react';

type Clearance = { approved: boolean; edition: string; reference: string; version: number };
const url = '/api/admin/campaigns/poetry-publication';
export default function PoetryClearance() {
  const [config, setConfig] = useState<Clearance>();
  const [fingerprint, setFingerprint] = useState('');
  const [count, setCount] = useState(0);
  const [source, setSource] = useState<{ attribution: string; sourceUrl: string }>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function load() {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error('دریافت وضعیت حقوق استفاده ممکن نشد.');
    const data = await response.json();
    setConfig(data.config); setFingerprint(data.fingerprint); setCount(data.count); setSource(data);
  }
  useEffect(() => {
    const refresh = () => { void load().catch(error => setMessage(error.message)); };
    refresh();
    window.addEventListener('poetry-clearance-changed', refresh);
    return () => window.removeEventListener('poetry-clearance-changed', refresh);
  }, []);
  return <details>
    <summary>تأیید حقوق انتشار اشعار</summary>
    <p>پیش از نمایش عمومی، مجوز استفاده تجاری از همین مجموعه و مشخصات نسخه را بررسی و ثبت کنید. تغییر مجموعه نیازمند تأیید تازه است.</p>
    <p>منبع {source && <a href={source.sourceUrl} rel="noopener noreferrer">{source.attribution}</a>} · {count.toLocaleString('fa-IR')} غزل</p>
    <p dir="ltr" style={{ overflowWrap: 'anywhere' }}>{fingerprint}</p>
    {config && <form onSubmit={async event => {
      event.preventDefault();
      if (config.approved && !confirm('حقوق استفاده تجاری از این نسخه بررسی و تأیید شده است؟')) return;
      setBusy(true); setMessage('');
      try {
        const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ approved: config.approved, edition: config.edition, reference: config.reference, version: config.version }) });
        if (!response.ok) throw new Error(response.status === 409 ? 'نسخه تغییر کرده است. صفحه را تازه کنید.' : 'ثبت تأیید ممکن نشد.');
        const data = await response.json();
        setConfig(data.config); setMessage('وضعیت ثبت شد.');
      } catch (error) { setMessage(error instanceof Error ? error.message : 'ثبت انجام نشد.'); }
      finally { setBusy(false); }
    }}>
      <fieldset disabled={busy}>
        <label>نسخه و مشخصات مجموعه<input value={config.edition} maxLength={200} required={config.approved}
          onChange={event => setConfig({ ...config, edition: event.target.value })} /></label>
        <label>مرجع مجوز یا بررسی حقوقی<input value={config.reference} maxLength={500} required={config.approved}
          onChange={event => setConfig({ ...config, reference: event.target.value })} /></label>
        <label><input type="checkbox" checked={config.approved}
          onChange={event => setConfig({ ...config, approved: event.target.checked })} /> استفاده تجاری از این مجموعه تأیید شده است</label>
        <button type="submit">ذخیره وضعیت حقوق انتشار</button>
      </fieldset>
    </form>}
    <p role="status">{message}</p>
  </details>;
}
