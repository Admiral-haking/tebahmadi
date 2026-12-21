"use client";
import { useState } from "react";

type Issue = { id: string; pool: string; kind: string; reference?: string };
type Report = { at: string; scanned: number; truncated: boolean; versions: Record<string, number>;
  issues: Issue[]; reviews: { issue: string; note: string; at: string }[] };
type Config = { version: number; enabled: boolean; intervalMinutes: number; lastChecked?: string; lastError?: boolean;
  lastIssueCount?: number; truncated?: boolean };
const labels: Record<string, string> = {
  configuration: "پیکربندی ناقص", ended: "جشنواره فعال با زمان پایان گذشته",
  budget_invalid: "ردیف مالی نامعتبر", budget_remaining: "مانده بودجه نامعتبر",
  budget_held: "مغایرت مبلغ رزروشده", budget_consumed: "مغایرت مبلغ مصرف‌شده",
  budget_baseline: "بودجه اولیه ثبت نشده است", budget_total: "مغایرت با بودجه اولیه",
  daily_budget: "عبور از سقف بودجه روزانه",
  payment_review: "نیازمند بررسی پرداخت", refund_pending: "بازپرداخت در انتظار تطبیق",
  expired_reservation: "رزرو سررسیدگذشته", gift_mapping: "نگاشت هدیه نامعتبر",
  gift_inventory: "موجودی هدیه نیازمند بررسی", gift_out_of_stock: "هدیه ناموجود",
};
export default function HealthPanel({ slug }: { slug: string }) {
  const [report, setReport] = useState<Report | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [minutes, setMinutes] = useState(60);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const endpoint = "/api/admin/campaigns/health";
  async function load() {
    setBusy(true); setMessage("");
    try {
      const res = await fetch(endpoint + "?slug=" + encodeURIComponent(slug) + "&scan=1", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw Error(data.error ?? "بررسی ممکن نشد.");
      setReport(data.report); setConfig(data.config); setLoaded(true);
      setEnabled(data.config?.enabled ?? false); setMinutes(data.config?.intervalMinutes ?? 60);
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }
  async function send(method: string, url: string, body: unknown) {
    setBusy(true); setMessage("");
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) throw Error(data.error ?? "ثبت ممکن نشد.");
      if (data.result === "review") throw Error("پرداخت نیازمند بررسی دستی است.");
      setMessage("ثبت شد.");
      if (method === "PUT") setConfig(data.config);
      if (method === "POST") { await load(); setMessage("عملیات ثبت شد."); }
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }
  return <section>
    <h3>پایش مغایرت‌های جشنواره</h3>
    <p>بررسی فقط‌خواندنی دفتر مالی، رزروها و نگاشت موجودی. ثبت بررسی هیچ مبلغ یا موجودی را تغییر نمی‌دهد.</p>
    <button disabled={busy} onClick={() => void load()}>بررسی مغایرت‌ها</button>
    <p role="status">{message}</p>
    {loaded && <>
      <form onSubmit={e => { e.preventDefault(); void send("PUT", endpoint, {
        slug, version: config?.version ?? 0, enabled, intervalMinutes: minutes,
      }); }}>
        <label><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} /> پایش زمان‌بندی‌شده</label>
        <label>فاصله بررسی به دقیقه <input type="number" min={5} max={10080} required value={minutes}
          onChange={e => setMinutes(Number(e.target.value))} /></label>
        <button disabled={busy}>ذخیره تنظیمات پایش</button>
        {config?.lastChecked && <p>آخرین بررسی {new Date(config.lastChecked).toLocaleString("fa-IR", { timeZone: "Asia/Tehran" })}
          {config.lastError ? " · بررسی ناموفق بود" : config.lastIssueCount !== undefined &&
            " · مغایرت‌های ثبت‌شده " + config.lastIssueCount.toLocaleString("fa-IR")}
          {config.truncated && " · گزارش محدود شده است"}</p>}
      </form>
      {report && <>
        <p>نسخه‌های بررسی‌شده {report.scanned.toLocaleString("fa-IR")} · مغایرت‌های نمایش‌داده‌شده {report.issues.length.toLocaleString("fa-IR")}</p>
        {report.truncated && <p role="alert">گزارش محدود شده است. نسخه‌های قدیمی‌تر یا ردیف‌های بیشتر نیازمند بررسی جداگانه هستند.</p>}
        {report.issues.map(item => {
          const review = report.reviews.find(r => r.issue === item.id);
          const retry = ["payment_review", "expired_reservation"].includes(item.kind) &&
            !!item.reference && /^[a-f0-9]{24}$/.test(item.reference) && !!report.versions[item.pool];
          return <article key={item.id}>
            <strong>{labels[item.kind] ?? item.kind}</strong> · {item.pool} {item.reference && <> · <bdi>{item.reference}</bdi></>}
            {retry && <button disabled={busy} onClick={() => void send("POST", "/api/admin/campaigns/checkout", {
              slug, version: report.versions[item.pool], operation: "retry", order: item.reference,
            })}>تطبیق مجدد پرداخت</button>}
            {review ? <p>بررسی ثبت‌شده · {review.note}</p> : <form onSubmit={e => {
              e.preventDefault();
              const note = String(new FormData(e.currentTarget).get("note") ?? "");
              void send("POST", endpoint, { slug, issue: item.id, note });
            }}>
              <label>شرح بررسی <input name="note" minLength={10} maxLength={500} required /></label>
              <button disabled={busy}>ثبت بررسی مدیر</button>
            </form>}
          </article>;
        })}
      </>}
    </>}
  </section>;
}
