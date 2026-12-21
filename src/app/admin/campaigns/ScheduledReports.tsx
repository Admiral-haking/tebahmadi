"use client";
import { useEffect, useState } from "react";
import { DateTime } from "luxon";
import { csvRows } from "@/campaigns/csv";
import type { CampaignComparison } from "@/campaigns/comparison";

type Config = { enabled: boolean; time: string; retentionDays: number; version: number };
type Row = { day: string; created: string; summary: Omit<CampaignComparison, "slug"> };
export default function ScheduledReports({ slug }: { slug: string }) {
  const [config, setConfig] = useState<Config>();
  const [rows, setRows] = useState<Row[]>([]);
  const [failures, setFailures] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const endpoint = "/api/admin/campaigns/report-schedule";
  async function load() {
    const response = await fetch(endpoint + "?" + new URLSearchParams({ slug }), { cache: "no-store" });
    if (!response.ok) throw Error();
    const body = await response.json();
    const saved = body.config;
    setConfig(saved ? { enabled: saved.enabled, time: saved.time, retentionDays: saved.retentionDays, version: saved.version }
      : { enabled: false, time: "09:00", retentionDays: 90, version: 0 });
    setRows(body.rows);
    setFailures((body.failures ?? []).map((row: { day: string }) => row.day));
  }
  useEffect(() => { void load().catch(() => setMessage("دریافت زمان‌بندی ممکن نشد.")); }, [slug]);
  const headers = ["روز", "نسخه", "سفارش", "پرداختی", "بازپرداخت", "تخفیف کمپین", "یارانه ارسال", "ارزش هدیه", "بهای هدیه"];
  const values = rows.map(r => [r.day, r.summary.versions, r.summary.orders, r.summary.payable, r.summary.refunded,
    r.summary.discount, r.summary.shipping, r.summary.giftRetail, r.summary.giftCost ?? "نامشخص"]);
  return <details>
    <summary>گزارش روزانه زمان‌بندی‌شده</summary>
    <p>گزارش روز قبل پس از ساعت انتخابی تهران ذخیره می‌شود. اجرای دوره‌ای تطبیق باید روی سرور برقرار باشد. گزارش‌ها تصویر زمان تولید هستند.</p>
    {config && <form onSubmit={async event => {
      event.preventDefault();
      if (!confirm("تنظیمات زمان‌بندی گزارش ذخیره شود؟")) return;
      setBusy(true); setMessage("");
      try {
        const response = await fetch(endpoint, { method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug, ...config }) });
        if (!response.ok) throw Error();
        await load(); setMessage("زمان‌بندی ذخیره شد.");
      } catch { setMessage("ثبت ممکن نشد. صفحه را تازه و تنظیمات را بررسی کنید."); }
      finally { setBusy(false); }
    }}>
      <fieldset disabled={busy}>
        <label><input type="checkbox" checked={config.enabled}
          onChange={event => setConfig({ ...config, enabled: event.target.checked })} /> تولید خودکار گزارش</label>
        <label>ساعت تهران<input type="time" required value={config.time}
          onChange={event => setConfig({ ...config, time: event.target.value })} /></label>
        <label>نگهداری به روز<input type="number" min={7} max={365} step={1} required value={config.retentionDays}
          onChange={event => setConfig({ ...config, retentionDays: Number(event.target.value) })} /></label>
        <button type="submit">ذخیره زمان‌بندی</button>
      </fieldset>
    </form>}
    <p role="status">{message}</p>
    {failures.length > 0 && <p role="alert">گزارش ناموفق برای {failures.join("، ")}. اجرای دوره‌ای دوباره تلاش می‌کند.</p>}
    {rows.length > 0 && <>
      <div style={{ overflowX: "auto" }}><table><thead><tr>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{values.map((row, i) => <tr key={rows[i].day}>{row.map((v, j) => <td key={j}>{v.toLocaleString("fa-IR")}</td>)}</tr>)}</tbody>
      </table></div>
      <button type="button" onClick={() => {
        const url = URL.createObjectURL(new Blob(["\uFEFF" + csvRows([headers, ...values])], { type: "text/csv;charset=utf-8" }));
        const a = document.createElement("a"); a.href = url; a.download = slug + "-scheduled.csv"; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}>خروجی CSV گزارش‌های ذخیره‌شده</button>
    </>}
  </details>;
}
