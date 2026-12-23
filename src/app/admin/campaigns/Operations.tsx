"use client";
import DailyReport from "./DailyReport";
import ZibalCampaignRefund from "./ZibalCampaignRefund";
import HealthPanel from "./HealthPanel";
import Link from "next/link";
import { useState } from "react";
type Report = {
  items:Record<string,{title:string;sku:string;qty:number;requestedQty?:number;requestedUnit?:string;unitOfMeasure?:string;receivedQty?:number;giftRule?:string;priceModel:string}[]>;
  enabled: boolean;
  transactions: boolean;
  rows: {
    _id: string;
    version: number;
    enabled: boolean;
    remaining: number;
    held: number;
    consumed: number;
  }[];
  recent: {
    _id: string;
    pool: string;
    primaryPool?: string;
    order: string;
    status: "reserved" | "released" | "redeemed";
    expires: string;
    cancellationPending?: string;
    paymentReview?: boolean;
    refunded?: number;
    restored?: number;
    created: string;
    quote: { cost: number; payable: number };
  }[];
};
export default function Operations({
  slug,
  version,
  targeted = false,
}: {
  slug: string;
  version: number;
  targeted?: boolean;
}) {
  const [report, set] = useState<Report>(),
    [message, say] = useState(""),
    [busy, wait] = useState(false);
  const isYaldaSale = slug === "yalda-sale";
  const isYaldaRewards = slug === "yalda-rewards";
  const isYaldaFestival = slug === "yalda-festival";
  const defaultPriority = isYaldaSale || isYaldaFestival ? 100 : isYaldaRewards ? 90 : undefined;
  const url = "/api/admin/campaigns/checkout";
  async function run(body?: Record<string, unknown>) {
    wait(true);
    say("");
    try {
      if (body) {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug, ...body }),
        });
        const info = await res.json();
        if (!res.ok) throw Error(info.error);
        say(
          info.result === "review"
            ? "وضعیت پرداخت قطعی نیست؛ بررسی دستی لازم است."
            : "ثبت شد",
        );
      }
      const res = await fetch(url + "?slug=" + encodeURIComponent(slug), {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error);
      set(data);
    } catch (e) {
      say((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <section>
      <h2>عملیات مالی و گزارش سفارش‌ها</h2>
      <p>
        تنظیمات مالی فقط روی نسخهٔ ذخیره‌شده اعمال می‌شوند. توقف اطلاعیه، بودجه
        را متوقف نمی‌کند.
      </p>
      {isYaldaSale && <p role="note">این قالب فقط قیمت‌های عمومی کالا را فعال می‌کند. برای قیمت، هدیه و انتخاب مشتری در یک بازه و یک بودجه، قالب کامل «yalda-festival» را بسازید.</p>}
      {isYaldaRewards && <p role="note">این قالب هدیه و ارسال را برای مهمان و عضو پشتیبانی می‌کند، اگر «هدیه‌های امن برای مهمان» فعال و SKU، موجودی، هزینه و گزینه‌ها تکمیل شوند.</p>}
      {isYaldaFestival && <p role="note">قیمت‌ها، هدایا، انتخاب یک/دو هدیه و ارسال در یک نسخه و دفتر مالی محاسبه می‌شوند. قیمت عمومی و هدیهٔ مهمان فقط برای قواعد غیرشخصیِ هدیه/ارسال فعال است؛ نسخه تا تکمیل پیش‌نیازها و تعیین تاریخ قابل فعال‌سازی نیست.</p>}
      <p><Link href="/admin/zibal-refunds">تنظیمات و استعلام بازپرداخت زیبال</Link></p>
      <HealthPanel slug={slug} />
      <button disabled={busy} onClick={() => run()}>
        بررسی آمادگی و گزارش
      </button>
      <p role="status">{message}</p>
      {report && (
        <>
          <p>
            {report.enabled ? "اتصال سبد فعال است" : "اتصال سبد غیرفعال است"} ·{" "}
            {report.transactions
              ? "تراکنش پشتیبانی می‌شود"
              : "تراکنش پشتیبانی نمی‌شود"}
          </p>
          {report.enabled && report.transactions && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                if (
                  confirm(
                    "نسخه ذخیره‌شده " +
                      version +
                      " با بودجه تعیین‌شده در زمان مقرر روی سفارش‌های واقعی اعمال شود؟",
                  )
                )
                  void run({
                    operation: "enable",
                    version,
                    refund: f.get("refund"),
                    stacking: f.get("stacking"),
                    dailyBudget:f.get("dailyBudget")?Number(f.get("dailyBudget")):undefined,
                    budget: Number(f.get("budget")),
                    catalog: f.has("catalog"),
                    guestPricing: f.has("guestPricing"),
                    guestRewards: f.has("guestRewards"),
                    giftFreightCap: f.get("giftFreightCap")
                      ? Number(f.get("giftFreightCap"))
                      : undefined,
                    priority: Number(f.get("priority")),
                    minutes: Number(f.get("minutes")),
                    coupons: f.get("coupons"),
                    limit: f.get("limit") ? Number(f.get("limit")) : null,
                  });
              }}
            >
              <p>
                اولویت بیشتر زودتر بررسی می‌شود. ترکیب فقط میان جشنواره‌هایی مجاز است که هر دو آن را فعال کرده‌اند. سهمیهٔ خالی یعنی نامحدود.
              </p>
              <div>
                {Object.entries({
                  dailyBudget:"سقف روزانه به تومان (اختیاری، به وقت تهران)",
                  budget: "بودجه کل به تومان",
                  priority: "اولویت",
                  minutes: "مهلت بررسی به دقیقه",
                  limit: "سقف سفارش هر مشتری",
                }).map(([k, t]) => (
                  <label key={k}>
                    {t}
                    <input
                      name={k}
                      required={k !== "limit" && k !== "dailyBudget"}
                      min={k === "priority" ? undefined : 1}
                      defaultValue={k === "priority" ? defaultPriority : undefined}
                      type="number"
                    />
                  </label>
                ))}
                <label>
                  سقف هزینهٔ حمل اضافهٔ هدیه در هر سفارش (تومان)
                  <input name="giftFreightCap" type="number" min="0" required={isYaldaRewards || isYaldaFestival} />
                  <small>
                    برای هدیهٔ فیزیکی الزامی است. صفر یعنی فقط بدون افزایش هزینهٔ
                    حمل.
                  </small>
                </label>
                <label>ترکیب با جشنواره‌های دیگر
                  <select name="stacking" defaultValue={isYaldaSale || isYaldaRewards ? "stack" : "exclusive"}>
                    <option value="exclusive">انحصاری بر اساس اولویت</option>
                    <option value="stack">ترکیب با جشنواره‌های مجاز به ترتیب اولویت</option>
                  </select>
                </label>
                <label>
                  <input type="checkbox" name="catalog" defaultChecked={isYaldaSale || isYaldaFestival} disabled={targeted || isYaldaRewards} />
                  نمایش قیمت جشنواره در فروشگاه
                </label>
                <label>
                  <input type="checkbox" name="guestPricing" defaultChecked={isYaldaSale || isYaldaFestival} disabled={targeted || isYaldaRewards} />
                  اعمال قیمت عمومی برای مهمان
                </label>
                <label>
                  <input type="checkbox" name="guestRewards" defaultChecked={isYaldaRewards || isYaldaFestival} disabled={targeted || (!isYaldaRewards && !isYaldaFestival)} />
                  هدیه‌های امن و انتخاب هدیه برای مهمان
                  <small>شرط‌ها فقط می‌توانند مبلغ سبد، تعداد، وزن و هزینهٔ ارسال را بررسی کنند؛ سابقهٔ خرید مجاز نیست. SKU، بهای تأمین و موجودی هدیه هم باید ثبت شده باشد.</small>
                </label>
                {targeted && <small>قیمت دارای شرط مشتری یا سبد فقط هنگام ارزیابی سبد اعمال می‌شود.</small>}
                <label>
                  بازگردانی بودجه پس از بازپرداخت
                  <select name="refund" required>
                    <option value="">انتخاب کنید</option>
                    <option value="retain">عدم بازگردانی</option>
                    <option value="full">فقط بازپرداخت کامل</option>
                    <option value="proportional">متناسب با مبلغ برگشتی</option>
                  </select>
                </label>
                <label>
                  کد تخفیف
                  <select name="coupons" required>
                    <option value="">انتخاب کنید</option>
                    <option value="exclude">عدم ترکیب</option>
                    <option value="after">بعد از کد</option>
                  </select>
                </label>
              </div>
              <button type="submit" disabled={busy}>
                فعال‌سازی مالی نسخه ذخیره‌شده
              </button>
            </form>
          )}
          {report.rows.map((r) => (
            <article key={r._id}>
              نسخه {r.version} · مانده {r.remaining.toLocaleString("fa")} · رزرو{" "}
              {r.held.toLocaleString("fa")} · مصرف{" "}
              {r.consumed.toLocaleString("fa")} تومان
              {r.enabled ? (
                <button
                  disabled={busy}
                  onClick={() =>
                    confirm("رزروهای جدید متوقف شوند؟") &&
                    run({ operation: "stop", version: r.version })
                  }
                >
                  توقف مالی
                </button>
              ) : (
                " · متوقف"
              )}
            </article>
          ))}
          <DailyReport key={slug} slug={slug}/>
          <h3>۵۰ رویداد اخیر دفتر مالی</h3>
          <button
            disabled={!report.recent.length}
            onClick={() => {
              const rows = [
                [
                  "سفارش",
                  "نسخه",
                  "تاریخ",
                  "وضعیت",
                  "پرداختی",
                  "هزینه",
                  "بازپرداخت",
                  "بودجه بازگشتی",
                ],
                ...report.recent.map((r) => [
                  r.order,
                  r.pool,
                  r.created,
                  r.status,
                  r.quote.payable,
                  r.quote.cost,
                  r.refunded ?? 0,
                  r.restored ?? 0,
                ]),
              ];
              const csv = rows
                .map((row) =>
                  row
                    .map((v) => '"' + String(v).replaceAll('"', '""') + '"')
                    .join(","),
                )
                .join("\r\n");
              const link = document.createElement("a");
              link.href = URL.createObjectURL(
                new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
              );
              link.download = slug + "-ledger.csv";
              link.click();
              setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            }}
          >
            دریافت CSV ردیف‌های اخیر
          </button>
          {report.recent.map((r) => (
            <article key={r._id}>
              {r.cancellationPending && (
                <p role="alert">
                  لغو پرداخت در انتظار تطبیق است. پیش از هر اقدام، وضعیت را با
                  درگاه بررسی کنید.
                </p>
              )}
              {r.paymentReview && (
                <p role="alert">
                  تأیید پرداخت با وضعیت سفارش مغایرت دارد. پیش از ارسال یا
                  بازپرداخت با درگاه تطبیق دهید.
                </p>
              )}
              {new Date(r.created).toLocaleString("fa-IR", {
                timeZone: "Asia/Tehran",
              })}{" "}
              · سفارش {r.order} ·{" "}
              {
                { reserved: "رزرو", released: "آزاد", redeemed: "مصرف" }[
                  r.status
                ]
              }{" "}
              · پرداختی فاکتور {r.quote.payable.toLocaleString("fa")} · هزینه{" "}
              {r.quote.cost.toLocaleString("fa")}
              {r.status === "redeemed" &&
                (r.refunded ?? 0) < r.quote.payable && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      run({
                        operation: "retry",
                        order: r.order,
                        version: report.rows.find((p) => p._id === r.pool)
                          ?.version,
                      })
                    }
                  >
                    تطبیق مجدد پرداخت
                  </button>
                )}
              {r.status==="redeemed" && !r.cancellationPending && report.items?.[r.order]?.map((line,index)=>{
                const received=line.receivedQty??0;
                const fixed=line.priceModel==="fixed";
                const ordered=fixed?line.qty:line.requestedQty??0;
                const unit=fixed?"عدد":line.requestedUnit??line.unitOfMeasure;
                if(!unit)return null;
                return <form key={index} onSubmit={event=>{
                  event.preventDefault();
                  const target=Number(new FormData(event.currentTarget).get("target"));
                  if(confirm("افزودن "+(target-received)+" "+unit+" به موجودی انبار بدون بازپرداخت وجه؟"))
                    void run({operation:"receive",version:report.rows.find(p=>p._id===r.pool)?.version,order:r.order,index,target});
                }}>
                  <strong>{line.giftRule?"هدیه":"کالا"} · {line.title} · {line.sku}</strong>
                  <span> تحویل انبار {received} از {ordered} {unit} </span>
                  {received<ordered && <><label>مقدار کل تحویل‌شده<input required type="number" name="target" min={fixed?received+1:received} step={fixed?1:0.001} max={ordered}/></label>
                  <button disabled={busy}>ثبت تحویل انبار</button></>}
                </form>
              })}
              {r.status === "redeemed" &&
                !r.cancellationPending &&
                (r.refunded ?? 0) < r.quote.payable && (
                  <ZibalCampaignRefund order={r.order} pool={r.primaryPool ?? r.pool}
                    remaining={r.quote.payable - (r.refunded ?? 0)} lines={report.items?.[r.order] ?? []}
                    onChange={() => { void run(); }} />
                )}
              {r.status === "reserved" && (
                <>
                  {Date.parse(r.expires) <= Date.now()
                    ? " · سررسید گذشته "
                    : ""}
                  <button
                    disabled={busy}
                    onClick={() =>
                      run({
                        operation: "retry",
                        order: r.order,
                        version: report.rows.find((p) => p._id === r.pool)
                          ?.version,
                      })
                    }
                  >
                    بررسی مجدد پرداخت
                  </button>
                </>
              )}
            </article>
          ))}
        </>
      )}
    </section>
  );
}
