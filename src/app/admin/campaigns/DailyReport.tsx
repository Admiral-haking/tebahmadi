import {useState} from "react";
import {DateTime} from "luxon";
import JalaliDateField from "@/components/jalali-date-field";
import {csvRows} from "@/campaigns/csv";
import {fillReportDays,type DayReport,type ProductReport,type RewardReport} from "@/campaigns/report";
import type {CustomerCohorts} from "@/campaigns/customer-cohorts";
import CampaignComparison from "./CampaignComparison";
import ScheduledReports from "./ScheduledReports";
import CampaignOrderReport from "./CampaignOrderReport";

export default function DailyReport({slug}:{slug:string}){
 const today=DateTime.now().setZone("Asia/Tehran");
 const [start,setStart]=useState(today.minus({days:29}).toISODate()!),[end,setEnd]=useState(today.toISODate()!);
 const [data,set]=useState<DayReport[]>(),[rewards,setRewards]=useState<RewardReport[]>([]),[products,setProducts]=useState<ProductReport[]>([]),[message,say]=useState(""),[busy,wait]=useState(false);
 const [cohorts,setCohorts]=useState<CustomerCohorts>();
 const [cohortMessage,setCohortMessage]=useState("");
 const labels=["روز ثبت","بازدیدکننده یکتا","بازدید صفحه","خواندن فال","نمایش کمپین","نمایش هدیه","انتخاب هدیه","حذف انتخاب","شروع پرداخت","رزرو","آزاد","تسویه","مشتری تسویه‌شده","پرداختی","فروش ناخالص کالا","فروش خالص کالا","تخفیف کمپین","یارانه ارسال","ارزش خرده‌فروشی هدیه","بهای واقعی هدیه","کل برگشتی","برگشتی کالا","برگشتی ارسال","برگشتی بدون تفکیک","خالص دریافتی","مصرف خالص بودجه","میانگین پرداختی"];
 const rows=data?.map(d=>[DateTime.fromISO(d._id).reconfigure({outputCalendar:"persian",locale:"fa-IR"}).toFormat("yyyy/MM/dd"),d.uniqueVisitors,d.landingViews,d.fortuneReadings,d.campaignViews,d.rewardImpressions,d.rewardSelections,d.rewardRemovals,d.checkoutStarts,d.reserved,d.released,d.paid,d.customers,d.payable,d.grossMerchandise,d.netMerchandise,d.campaignDiscount,d.shippingSubsidy,d.giftRetail,d.giftCost===null?"نامشخص":d.giftCost,d.refunded,d.productRefund,d.shippingRefund,d.unallocatedRefund,d.payable-d.refunded,d.cost-d.restored,d.paid?Math.round(d.averageOrderValue):"—"]);
 return <section dir="rtl">
 <h3>گزارش روزانهٔ دفتر جشنواره</h3>
 <p>۲۰ نسخهٔ اخیر · گروه‌بندی روزها بر اساس زمان رزرو به وقت تهران است؛ رویدادهای مشارکت با شناسهٔ تصادفی مرورگر و بدون تلفن/شناسهٔ مشتری ثبت می‌شوند؛ شمار بازدیدکننده در هر روز تقریبی و شمار رویدادها خام است، نه تعداد افراد یکتا. فروش و تخفیف از snapshot فاکتور تسویه‌شده می‌آیند. فروش ناخالص برابر جمع مبلغ کالا پیش از تخفیف، فروش خالص برابر آن پس از کل تخفیف فاکتور، تخفیف کمپین از snapshot کمپین، یارانه ارسال از اختلاف ارسال کمپین، و میانگین پرداختی از مبلغ نهایی ledger تقسیم بر سفارش‌های تسویه‌شده است. ارزش هدیه قیمت خرده‌فروشی snapshot است؛ بهای واقعی فقط وقتی نمایش داده می‌شود که بهای ثبت‌شدهٔ همهٔ هدایا تخمینی نباشد. مبالغ به تومان‌اند. برگشت وجه در روز رزرو همان سفارش منظور می‌شود.</p>
 <form onSubmit={async e=>{
 e.preventDefault();
 const q=new URLSearchParams({slug});
 new FormData(e.currentTarget).forEach((value,k)=>q.set(k,String(value)));
 wait(true);say("");set(undefined);setProducts([]);setCohorts(undefined);setCohortMessage("");
 try{
 const res=await fetch("/api/admin/campaigns/checkout?"+q,{cache:"no-store"});
 if(!res.ok){const error=await res.json().catch(()=>({}));throw Error(error.error??"");}
 const result=await res.json();
 const days=fillReportDays(String(q.get("start")),String(q.get("end")),result.days);
 set(days);setRewards(result.rewards??[]);setProducts(result.products??[]);setCohorts(result.cohorts??undefined);setCohortMessage(result.cohortsError??"");if(!result.days.length)say("در این بازه سفارشی ثبت نشده است.");
 }catch(error){say(error instanceof Error && error.message?error.message:"گزارش دریافت نشد. بازهٔ یک تا ۹۳ روزه را بررسی کنید.")}finally{wait(false)}
 }}>
 <label>از تاریخ شمسی<JalaliDateField value={start} onChange={setStart} required/></label>
 <input type="hidden" name="start" value={start}/>
 <label>تا تاریخ شمسی<JalaliDateField value={end} onChange={setEnd} required/></label>
 <input type="hidden" name="end" value={end}/>
 <button disabled={busy}>دریافت گزارش</button>
 </form><p role="status">{message}</p>
 {rows && rows.length>0 && <>
 {cohortMessage && <p role="status">{cohortMessage}</p>}
 {cohorts && <section>
 <h4>مشتریان جدید و بازگشتی</h4>
 <p>هر مشتری در کل بازه یک‌بار شمرده می‌شود. اولین پرداخت ثبت‌شدهٔ او در کل فروشگاه با اولین سفارش جشنواره مقایسه می‌شود. سفارش‌های بازپرداخت‌شده نیز خرید پیشین محسوب می‌شوند. در نبود زمان معتبر پرداخت، گروه نامشخص است. مبنای بازه زمان رزرو جشنواره است.</p>
 <table><thead><tr><th>گروه</th><th>مشتری یکتا</th><th>سفارش جشنواره</th></tr></thead>
 <tbody>{([ ["جدید",cohorts.new],["بازگشتی",cohorts.returning],["نامشخص",cohorts.unknown] ] as const).map(([label,row])=><tr key={label}><td>{label}</td><td>{row.customers.toLocaleString("fa-IR")}</td><td>{row.orders.toLocaleString("fa-IR")}</td></tr>)}</tbody></table>
 {!!cohorts.unmatchedOrders && <p>سفارش با شناسه مشتری ناسازگار · {cohorts.unmatchedOrders.toLocaleString("fa-IR")}</p>}
 <button type="button" onClick={()=>{
 const csv=[["گروه","مشتری یکتا","سفارش"],["جدید",cohorts.new.customers,cohorts.new.orders],["بازگشتی",cohorts.returning.customers,cohorts.returning.orders],["نامشخص",cohorts.unknown.customers,cohorts.unknown.orders],["سفارش ناسازگار", "",cohorts.unmatchedOrders]];
 const url=URL.createObjectURL(new Blob(["\uFEFF"+csvRows(csv)],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a");a.href=url;a.download=slug+"-customers.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }}>خروجی CSV مشتریان</button>
 </section>}
 <figure style={{margin:0}}>
 <figcaption>خالص دریافتی روزانه به تومان</figcaption>
 {data?.map((day,index)=>{
   const net=day.payable-day.refunded;
   const maximum=Math.max(1,...data.map(d=>d.payable-d.refunded));
   return <div key={day._id} style={{display:"grid",gridTemplateColumns:"auto 1fr auto",gap:10,alignItems:"center"}}>
     <span>{rows[index][0]}</span>
     <meter aria-label={String(rows[index][0])} style={{width:"100%"}} min={0} max={maximum} value={net}/>
     <span>{net.toLocaleString("fa-IR")}</span>
   </div>
 })}
 </figure>
 <h4>عملکرد کالا و هدیه</h4>
 <p>مبنای گزارش، خطوط snapshot فاکتورهای تسویه‌شده است؛ فاکتورهای بازپرداخت‌شده نیز در ترکیب فروش ثبت‌شده باقی می‌مانند و مبلغ برگشت در جدول روزانه می‌آید. مبلغ خطوط، مبلغ ذخیره‌شده در فاکتور است و سود یا فروش افزایشی را نشان نمی‌دهد.</p>
 <div style={{overflowX:"auto"}}><table><thead><tr>{["شناسه کالا","عنوان","نوع","تعداد/مقدار ثبت‌شده","مبلغ خطوط فاکتور (تومان)"].map(t=><th key={t}>{t}</th>)}</tr></thead>
 <tbody>{products.map(row=><tr key={row._id}><td>{row.sku}</td><td>{row.title}</td><td>{row.gift?`هدیه · ${row.giftRule??""}`:"کالای فروشی"}</td><td>{row.units.toLocaleString("fa-IR")}</td><td>{row.lineAmount.toLocaleString("fa-IR")}</td></tr>)}</tbody></table></div>
 <button onClick={()=>{
 const values=[ ["شناسه کالا","عنوان","نوع","تعداد/مقدار ثبت‌شده","مبلغ خطوط فاکتور (تومان)"],...products.map(p=>[p.sku,p.title,p.gift?`هدیه ${p.giftRule??""}`:"کالای فروشی",p.units,p.lineAmount]) ];
 const url=URL.createObjectURL(new Blob(["\uFEFF"+csvRows(values)],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a");a.href=url;a.download=slug+"-products.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }}>خروجی CSV کالا و هدیه</button>
 <div style={{overflowX:"auto"}}><table><thead><tr>{labels.map(t=><th key={t}>{t}</th>)}</tr></thead>
 <tbody>{rows.map(row=><tr key={row[0]}>{row.map((v,i)=><td key={i}>{v.toLocaleString("fa-IR")}</td>)}</tr>)}</tbody></table></div>
 <button onClick={()=>{
 const csv=[["شناسه","پاداش","نوع","تخصیص","تسویه","آزادشده","مبلغ"],...rewards.map(r=>[r._id,r.title,r.action,r.assigned,r.redeemed,r.released,r.value])];
 const url=URL.createObjectURL(new Blob(["\uFEFF"+csvRows(csv)],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a");a.href=url;a.download=slug+"-rewards.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }}>خروجی CSV پاداش‌ها</button>
 <button onClick={()=>{
 const url=URL.createObjectURL(new Blob(["\uFEFF"+csvRows([labels,...rows])],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a");a.href=url;a.download=slug+"-daily.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }}>خروجی CSV روزانه</button></>}
 <CampaignComparison key={slug+start+end} slug={slug} start={start} end={end} />
 <CampaignOrderReport key={slug+start+end} slug={slug} start={start} end={end} />
 <ScheduledReports key={slug} slug={slug} />
 </section>
}
