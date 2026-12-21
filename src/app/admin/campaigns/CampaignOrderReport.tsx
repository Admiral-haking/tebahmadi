"use client";

import { useState } from "react";
import { DateTime } from "luxon";
import { csvRows } from "@/campaigns/csv";
import type { OrderReport, OrderReportAmounts } from "@/campaigns/order-report";

export default function CampaignOrderReport({ slug, start, end }: { slug: string; start: string; end: string }) {
  const [report, setReport] = useState<OrderReport>(), [message, tell] = useState("");
  const [busy, wait] = useState(false), [truncated, setTruncated] = useState(false);
  const labels = ["سفارش", "فروش ناخالص کالا", "پرداختی", "بازپرداخت", "تخفیف کالا", "تخفیف جشنواره", "کوپن", "یارانه ارسال"];
  const values = (row: OrderReportAmounts) => [row.orders, row.gross, row.payable, row.refunded, row.productDiscount, row.campaignDiscount, row.coupon, row.shippingSubsidy];
  const dateLabel = (day: string) => DateTime.fromISO(day, { zone: "Asia/Tehran" }).reconfigure({ outputCalendar: "persian", locale: "fa-IR" }).toFormat("yyyy/MM/dd");
  return <section dir="rtl">
    <h4>گزارش تفکیکی سفارش‌ها</h4>
    <p>فیلترها بر سفارش کامل اعمال می‌شوند. کد کالا شامل خطوط هدیه نیز هست. بازه بر اساس زمان رزرو به وقت تهران است.</p>
    <form onSubmit={async event => {
      event.preventDefault();
      const query = new URLSearchParams({ slug, start, end });
      new FormData(event.currentTarget).forEach((value, key) => { if (String(value).trim()) query.set(key, String(value).trim()); });
      wait(true); tell(""); setReport(undefined);
      try {
        const response = await fetch("/api/admin/campaigns/order-report?" + query, { cache: "no-store" });
        const body = await response.json();
        if (!response.ok) throw Error(body.error ?? "گزارش دریافت نشد.");
        setReport(body); setTruncated(Boolean(body.truncated));
      } catch (error) { tell(error instanceof Error ? error.message : "گزارش دریافت نشد."); }
      finally { wait(false); }
    }}>
      <label>کد دقیق کالا یا هدیه<input name="product" maxLength={100} /></label>
      <label>شناسه مشتری<input name="customer" dir="ltr" pattern="[0-9a-f]{24}" maxLength={24} /></label>
      <label>شناسه قانون پاداش<input name="reward" dir="ltr" pattern="[a-z][a-z0-9_-]{0,47}" maxLength={48} /></label>
      <label>وضعیت فاکتور<select name="status"><option value="">همه تسویه‌شده‌ها</option><option value="paid">پرداخت‌شده</option><option value="refunded">بازپرداخت‌شده</option></select></label>
      <button disabled={busy}>دریافت گزارش تفکیکی</button>
    </form>
    <p role="status">{message}</p>
    {report && <>
      {truncated && <p>گزارش فقط ۲۰ نسخه اخیر جشنواره را پوشش می‌دهد.</p>}
      <p>مشتری یکتا · {report.totals.customers.toLocaleString("fa-IR")}</p>
      <div style={{ overflowX: "auto" }}><table><thead><tr>{["روز", ...labels].map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody><tr><th>مجموع</th>{values(report.totals).map((value, i) => <td key={i}>{value.toLocaleString("fa-IR")}</td>)}</tr>
          {report.days.map(day => <tr key={day.day}><th>{dateLabel(day.day)}</th>{values(day).map((value, i) => <td key={i}>{value.toLocaleString("fa-IR")}</td>)}</tr>)}
        </tbody></table></div>
      <figure><figcaption>پرداختی روزانه به تومان</figcaption>{report.days.map(day => <div key={day.day}>
        <span>{dateLabel(day.day)}</span><meter min={0} max={Math.max(1, ...report.days.map(d => d.payable))} value={day.payable} aria-label={dateLabel(day.day)} />
        <span>{day.payable.toLocaleString("fa-IR")}</span>
      </div>)}</figure>
      <button type="button" onClick={() => {
        const csv = [["روز", ...labels], ["مجموع", ...values(report.totals)], ...report.days.map(day => [dateLabel(day.day), ...values(day)]), ["مشتری یکتا", report.totals.customers]];
        const url = URL.createObjectURL(new Blob(["\uFEFF" + csvRows(csv)], { type: "text/csv;charset=utf-8" }));
        const link = document.createElement("a"); link.href = url; link.download = slug + "-orders.csv"; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}>خروجی CSV سفارش‌ها</button>
    </>}
  </section>;
}
