"use client";
import { useState } from "react";
import type { CampaignComparison as Row } from "@/campaigns/comparison";
import { csvRows } from "@/campaigns/csv";

export default function CampaignComparison({ slug, start, end }: { slug: string; start: string; end: string }) {
  const [others, setOthers] = useState("");
  const [rows, setRows] = useState<Row[]>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const headers = ["شناسه", "نسخه", "روز بازدیدکننده", "سفارش", "پرداختی", "بازپرداخت", "فروش ناخالص کالا", "فروش خالص کالا", "تخفیف کمپین", "یارانه ارسال", "ارزش هدیه", "بهای هدیه", "میانگین پرداخت"];
  const values = rows?.map(r => [r.slug, r.versions, r.visitorDays, r.orders, r.payable, r.refunded, r.gross, r.net, r.discount, r.shipping, r.giftRetail, r.giftCost ?? "نامشخص", r.averageOrder]);
  return <details>
    <summary>مقایسه جشنواره‌ها</summary>
    <p>بازهٔ گزارش روزانه و حداکثر ۲۰ نسخهٔ اخیر هر جشنواره استفاده می‌شود. روز بازدیدکننده مجموع یکتای روزانه است.</p>
    <form onSubmit={async event => {
      event.preventDefault();
      const slugs = [slug, ...others.split(",").map(s => s.trim()).filter(Boolean)];
      if (slugs.length < 2 || slugs.length > 5 || new Set(slugs).size !== slugs.length ||
          slugs.some(s => !/^[a-z][a-z0-9_-]{0,47}$/.test(s))) {
        setMessage("یک تا چهار شناسهٔ لاتین متفاوت وارد کنید."); return;
      }
      setBusy(true); setRows(undefined); setMessage("");
      try {
        const query = new URLSearchParams({ start, end, slugs: slugs.join(",") });
        const response = await fetch("/api/admin/campaigns/comparison?" + query, { cache: "no-store" });
        if (!response.ok) throw Error();
        const data = await response.json() as { results: Row[] };
        setRows(data.results);
      } catch { setMessage("دریافت مقایسه ممکن نشد."); }
      finally { setBusy(false); }
    }}>
      <label>شناسه‌های دیگر با ویرگول انگلیسی
        <input dir="ltr" value={others} onChange={event => setOthers(event.target.value)} required />
      </label>
      <button disabled={busy}>دریافت مقایسه</button>
    </form>
    <p role="status">{message}</p>
    {rows && values && <>
      {rows.some(row => row.truncated) && <p role="status">برخی جشنواره‌ها بیش از ۲۰ نسخه دارند. فقط نسخه‌های اخیر در گزارش آمده‌اند.</p>}
      <figure><figcaption>مبلغ پرداختی پس از بازپرداخت به تومان</figcaption>
        {rows.map(row => <div key={row.slug}>
          <span>{row.slug}</span>{" "}
          <meter min={0} max={Math.max(1, ...rows.map(r => r.payable - r.refunded))} value={row.payable - row.refunded} aria-label={row.slug} />
          {" "}{(row.payable - row.refunded).toLocaleString("fa-IR")}
        </div>)}
      </figure>
      <div style={{ overflowX: "auto" }}><table><thead><tr>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{values.map((row, i) => <tr key={rows[i].slug}>{row.map((v, j) => <td key={j}>{v.toLocaleString("fa-IR")}</td>)}</tr>)}</tbody>
      </table></div>
      <button type="button" onClick={() => {
        const url = URL.createObjectURL(new Blob(["\uFEFF" + csvRows([headers, ...values])], { type: "text/csv;charset=utf-8" }));
        const a = document.createElement("a"); a.href = url; a.download = "campaign-comparison.csv"; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}>خروجی CSV مقایسه</button>
    </>}
  </details>;
}
