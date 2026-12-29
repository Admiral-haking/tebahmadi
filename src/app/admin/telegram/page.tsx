"use client";
import { useEffect, useState } from "react";

type Settings={menuOrder:string[];digestEvents:string[];digestMinutes:number;quietHours:{enabled:boolean;start:number;end:number};reportFields:string[];roles:Record<string,"viewer"|"packer"|"operator"|"admin">;messageTitle:string;fields:{customer:boolean;location:boolean;financial:boolean;campaign:boolean};reportDestination:number;enabled:boolean;destinations:Array<{chatId:string;topicId?:number;showCustomerDetails?:boolean;allowOperations?:boolean;mirrorNotifications?:boolean}>;routes:Record<string,number>;events:string[];users:string[];images:boolean;gallery:boolean;imageQuality:number;checklistRequired:boolean;retentionDays:number;auditRetentionDays:number;reportHour:number;reports:string[]};
type Job={_id:string;orderId:string;kind:string;state:string;attempts:number;deliveryPending?:Record<string,string>};
type CustomerFailure={_id:string;orderId:string;errorCode:number};
type Data={customerFailures?:CustomerFailure[];databaseHealth?:{ok:boolean;latencyMs:number};telegramLastSuccessAt?:string|null;queueHealth?:{oldestAt?:string|null;stuck:number};circuitUntil?:string;reports?:Array<{_id:string;state:string;period:string;attempts:number;deliveryPending?:Record<string,string>}>;metrics?:{attempts?:number;averageMs?:number;lastSuccess?:string;lastError?:number};requests?:Array<{_id:string;orderId:string;kind:string}>;settings:Settings;tokenConfigured:boolean;webhookConfigured:boolean;counts:Array<{_id:string;count:number}>;recent:Job[];lastRun?:string;lastSuccessAt?:string;destinationHealth?:Array<{_id:{chatId?:string;topicId?:number;state:string};count:number;lastSuccess?:string}>};
const labels:Record<string,string>={created:"سفارش جدید",pending:"در انتظار پرداخت",paid:"پرداخت موفق",payment_failed:"پرداخت ناموفق",payment_partial:"پرداخت ناقص",confirmed:"تأیید",status_changed:"تغییر وضعیت",edited:"ویرایش",products_changed:"تغییر محصولات",preparing:"آماده‌سازی",packing:"بسته‌بندی",packed:"بسته‌بندی کامل",shipped:"ارسال",tracking:"رهگیری",delivered:"تحویل",canceled:"لغو",return_requested:"درخواست مرجوعی",return_received:"دریافت مرجوعی در انبار",cancellation_requested:"درخواست لغو",refunded:"بازگشت وجه",stock_issue:"مشکل موجودی",processing_error:"خطای پردازش",shipment_exception:"پیگیری مشکل مرسوله تاپین"};
export default function TelegramAdmin() {
  const [destinationChecks,setDestinationChecks]=useState<Record<number,string>>({});
  const [data,setData]=useState<Data>(),[settings,setSettings]=useState<Settings>(),[token,setToken]=useState(""),[users,setUsers]=useState(""),[message,setMessage]=useState(""),[order,setOrder]=useState(""),[reason,setReason]=useState("");
  async function load() {
    const r=await fetch("/api/admin/telegram",{cache:"no-store"});
    if(!r.ok){setMessage("دسترسی به تنظیمات ممکن نیست");return;}
    const d:Data=await r.json();setData(d);setSettings(d.settings);setUsers(d.settings.users.join(", "));
  }
  useEffect(()=>{void load();},[]);
  async function action(payload:object) {
    try {
      const r=await fetch("/api/admin/telegram",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
      const result=await r.json();
      if("action" in payload&&payload.action==="webhook") {
        setMessage(result.webhookConfigured
          ?result.commandsConfigured?"وب‌هوک و منوی فرمان‌های فارسی در گفت‌وگوی خصوصی و گروه همگام شدند.":"وب‌هوک فعال است، اما منوی فرمان‌ها کامل همگام نشد. برای تلاش دوباره «ثبت وب‌هوک» را بزنید."
          :"ثبت وب‌هوک ناموفق بود. نشانی HTTPS و اتصال ربات را بررسی کنید.");
        await load();return;
      }
      if(!r.ok)throw Error(result.error??"خطا");
      if("action" in payload&&payload.action==="diagnose"&&"destination" in payload) {
        const h=result.health;
        const text=[
          h.memberActive?"ربات عضو مقصد است":"ربات عضو مقصد نیست",
          h.canSend?"مجوز ارسال در دسترس است":"مجوز ارسال لازم است",
          h.ordinaryMessages?"دریافت پیام عادی ممکن است":"دریافت پیام عادی محدود است. تنظیم حریم خصوصی BotFather و نقش ربات را بررسی کنید",
          h.topicSupported?"نوع مقصد معتبر است":"این مقصد از موضوع پشتیبانی نمی‌کند",
          h.topicVerified?(h.lastTestAt?"آزمایش ارسال موفق · "+new Date(h.lastTestAt).toLocaleString("fa-IR",{timeZone:"Asia/Tehran"}):""):"برای تأیید موضوع، آزمایش مقصد را بزنید",
        ].filter(Boolean).join(" · ");
        setDestinationChecks(old=>({...old,[Number(payload.destination)]:text}));
        return;
      }
      if("action" in payload&&payload.action==="test"&&"destination" in payload) {
        setDestinationChecks(old=>({...old,[Number(payload.destination)]:"پیام آزمایشی به مقصد ذخیره‌شده ارسال شد. برای بررسی نتیجه، دسترسی مقصد را بررسی کنید."}));
        return;
      }
      if("action" in payload&&payload.action==="health") {
        setMessage("اتصال: "+String(result.bot)+" | وب‌هوک: "+(result.webhookMatches?"فعال":"بررسی لازم")+" | پیام معلق: "+result.pendingUpdates);
        return;
      }
      setMessage("درخواست انجام شد");setToken("");await load();
    } catch(e){setMessage(e instanceof Error?e.message:"خطا");}
  }
  if(!settings||!data)return <main dir="rtl">{message||"در حال دریافت…"}</main>;
  const currentSettings=settings;
  const currentData=data;
  const change=(patch:Partial<Settings>)=>setSettings({...settings,...patch});
  function saveSettings() {
    const normalizedUsers=users.split(",").map(x=>x.trim()).filter(Boolean);
    const errors:string[]=[];
    if(currentSettings.enabled&&!token.trim()&&!currentData.tokenConfigured) {
      errors.push("برای فعال‌کردن ربات، توکن BotFather را در فیلد توکن وارد کنید.");
    }
    if(currentSettings.enabled&&!currentSettings.destinations.length) {
      errors.push("برای فعال‌کردن ربات، ابتدا یک مقصد اضافه کنید و Chat ID آن را وارد کنید.");
    }
    const invalidDestination=currentSettings.destinations.findIndex(d=>! /^-?\d+$/.test(d.chatId.trim()));
    if(invalidDestination>=0) {
      errors.push(`Chat ID مقصد ${invalidDestination+1} خالی یا نامعتبر است؛ شناسه را وارد کنید یا این مقصد را حذف کنید.`);
    }
    if(token.trim()&&!/^\d+:[A-Za-z0-9_-]+$/.test(token.trim())) {
      errors.push("قالب توکن واردشده معتبر نیست.");
    } else if(token.trim()&&currentData.tokenConfigured) {
      errors.push("برای تعویض توکن ذخیره‌شده از گزینه چرخش امن توکن استفاده کنید.");
    }
    if(errors.length) {
      setMessage(errors.join(" "));
      return;
    }
    void action({action:"save",settings:{...currentSettings,users:normalizedUsers,roles:Object.fromEntries(Object.entries(currentSettings.roles??{}).filter(([id])=>normalizedUsers.includes(id)))},...(token.trim()?{token:token.trim()}:{})});
  }
  return <main dir="rtl" style={{maxWidth:1000,margin:"auto",padding:24,display:"grid",gap:18}}>
    <h1>مدیریت ربات تلگرام</h1>
    <p role="status" aria-live="polite">{message}</p>
    <section><h2>اتصال</h2>
      <label><input type="checkbox" checked={settings.enabled} onChange={e=>change({enabled:e.target.checked})}/> فعال</label>
      <p>برای فعال‌سازی، توکن ربات و دست‌کم یک مقصد با Chat ID معتبر لازم است. توکن را در پیام ارسال نکنید؛ اگر قبلاً افشا شده، از BotFather تعویضش کنید.</p>
      <p><label>توکن ربات {data.tokenConfigured?"(ذخیره شده)":"(تنظیم نشده)"} <input type="password" autoComplete="new-password" value={token} onChange={e=>setToken(e.target.value)}/></label></p>
      {data.tokenConfigured&&<button disabled={!token.trim()} onClick={()=>{
        if(!/^\d+:[A-Za-z0-9_-]+$/.test(token.trim())){setMessage("قالب توکن معتبر نیست.");return;}
        if(window.confirm("توکن جدید همین ربات بررسی و وب‌هوک آن ثبت شود؟"))void action({action:"rotate-token",token:token.trim()});
      }}>چرخش امن توکن ربات</button>}
      <label>شناسه کاربران مجاز، با ویرگول <input value={users} onChange={e=>setUsers(e.target.value)}/></label>
      {users.split(",").map(x=>x.trim()).filter(x=>/^\d+$/.test(x)).map(id=><p key={id}>{id} <select value={settings.roles?.[id]??"viewer"} onChange={e=>change({roles:{...settings.roles,[id]:e.target.value as "viewer"|"packer"|"operator"|"admin"}})}>
        <option value="viewer">مشاهده</option><option value="packer">بسته‌بندی</option><option value="operator">اپراتور</option><option value="admin">مدیر</option>
      </select></p>)}
    </section>
    <section><h2>گروه‌ها و موضوع‌ها</h2>
      {settings.destinations.map((d,i)=><div key={i}>
        <label>Chat ID <input dir="ltr" inputMode="text" placeholder="شناسه عددی گروه یا گفت‌وگو" value={d.chatId} onChange={e=>change({destinations:settings.destinations.map((x,j)=>j===i?{...x,chatId:e.target.value}:x)})}/></label>
        <label> Topic ID <input type="number" value={d.topicId??""} onChange={e=>change({destinations:settings.destinations.map((x,j)=>j===i?{...x,topicId:e.target.value?Number(e.target.value):undefined}:x)})}/></label>
        <label><input type="checkbox" checked={d.showCustomerDetails===true} onChange={e=>change({destinations:settings.destinations.map((x,j)=>j===i?{...x,showCustomerDetails:e.target.checked,allowOperations:x.allowOperations??x.showCustomerDetails??false}:x)})}/> نمایش اطلاعات کامل مشتری در این مقصد</label>
        <label><input type="checkbox" checked={d.allowOperations??d.showCustomerDetails??false} onChange={e=>change({destinations:settings.destinations.map((x,j)=>j===i?{...x,allowOperations:e.target.checked}:x)})}/> اجازه عملیات مدیریتی به کاربران مجاز در این مقصد</label>
        <small>برای گروه عمومی اطلاعات کامل را خاموش کنید. دریافت پیام عادی به تنظیمات حریم خصوصی ربات در BotFather و دسترسی گروه بستگی دارد.</small>
        <label><input type="checkbox" checked={d.mirrorNotifications===true} onChange={e=>change({destinations:settings.destinations.map((x,j)=>j===i?{...x,mirrorNotifications:e.target.checked}:x)})}/> دریافت همه رویدادهای فعال در این مقصد</label>
        <button onClick={()=>change({destinations:settings.destinations.filter((_,j)=>j!==i),routes:{},reportDestination:0})}>حذف مقصد</button>
        <button onClick={()=>void action({action:"test",destination:i})}>آزمایش مقصد ذخیره‌شده</button>
        <button onClick={()=>void action({action:"diagnose",destination:i})}>بررسی دسترسی مقصد ذخیره‌شده</button>
        {destinationChecks[i]&&<p role="status">{destinationChecks[i]}</p>}
      </div>)}
      <button onClick={()=>change({destinations:[...settings.destinations,{chatId:""}]})}>افزودن مقصد</button>
    </section>
    <section><h2>رویدادها و مقصد</h2>
      {Object.entries(labels).map(([k,label])=><div key={k}>
        <label><input type="checkbox" checked={settings.events.includes(k)} onChange={e=>change({events:e.target.checked?[...settings.events,k]:settings.events.filter(x=>x!==k)})}/> {label}</label>{" "}
        <select value={settings.routes[k]??0} onChange={e=>change({routes:{...settings.routes,[k]:Number(e.target.value)}})}>
          {settings.destinations.map((d,i)=><option key={i} value={i}>{d.chatId||"مقصد "+(i+1)} {d.topicId}</option>)}
        </select>
      </div>)}
    </section>
    <section><h2>قالب پیام</h2>
      <label>عنوان <input value={settings.messageTitle??"سفارش طب احمدی"} onChange={e=>change({messageTitle:e.target.value})}/></label>
      {(["customer","location","financial","campaign"] as const).map((field,i)=><label key={field}><input type="checkbox" checked={settings.fields?.[field]??true} onChange={e=>change({fields:{...settings.fields,[field]:e.target.checked}})}/>{["مشتری","شهر","مالی","جشنواره"][i]}</label>)}
    </section>
    <section><h2>تصاویر و گزارش‌ها</h2>
      <label>مقصد گزارش <select value={settings.reportDestination??0} onChange={e=>change({reportDestination:Number(e.target.value)})}>{settings.destinations.map((d,i)=><option key={i} value={i}>{d.chatId} {d.topicId}</option>)}</select></label>
      <p>گزارش فقط به گفت‌وگوی اپراتور یا مدیر، یا گروه دارای مجوز اطلاعات کامل و عملیات مدیریتی ارسال می‌شود.</p>
      <label><input type="checkbox" checked={settings.images} onChange={e=>change({images:e.target.checked})}/> ارسال خودکار تصویر اصلی هر کالا</label>{" "}
      <label><input type="checkbox" checked={settings.gallery} onChange={e=>change({gallery:e.target.checked})}/> ارسال همه تصاویر در درخواست دستی گالری</label>
      <label>کیفیت JPEG <input type="number" min={1} max={100} value={settings.imageQuality} onChange={e=>change({imageQuality:Number(e.target.value)})}/></label>
      <p><label><input type="checkbox" checked={settings.checklistRequired??false} onChange={e=>change({checklistRequired:e.target.checked})}/> الزام چک‌لیست پیش از ثبت ارسال</label></p>
      {["daily","weekly","monthly"].map((r,i)=><label key={r}><input type="checkbox" checked={settings.reports.includes(r)} onChange={e=>change({reports:e.target.checked?[...settings.reports,r]:settings.reports.filter(x=>x!==r)})}/>{["روزانه","هفتگی","ماهانه"][i]}</label>)}
      <p>محتوای گزارش</p>
      {(["orders","financial","products","campaign","operations","stock"] as const).map((field,i)=><label key={field}><input type="checkbox" checked={(settings.reportFields??[]).includes(field)} onChange={e=>change({reportFields:e.target.checked?[...(settings.reportFields??[]),field]:(settings.reportFields??[]).filter(x=>x!==field)})}/>{["سفارش‌ها","مالی","محصولات","جشنواره","عملیات","موجودی"][i]}</label>)}
      <p><label>ساعت گزارش تهران <input type="number" min={0} max={23} value={settings.reportHour} onChange={e=>change({reportHour:Number(e.target.value)})}/></label></p>
      <p><label>نگهداری گزارش عملیات به روز، صفر برای دائمی <input type="number" min={0} max={3650} value={settings.auditRetentionDays??0} onChange={e=>change({auditRetentionDays:Number(e.target.value)})}/></label></p>
      <p><label>روز نگهداری <input type="number" min={7} max={365} value={settings.retentionDays} onChange={e=>change({retentionDays:Number(e.target.value)})}/></label></p>
    </section>
    <button onClick={saveSettings}>ذخیره تنظیمات</button>
    <section><h2>ترتیب منوی اصلی</h2>
      {(settings.menuOrder??[]).map((section,index)=><p key={section}>{({orders:"سفارش‌ها",fulfillment:"آماده‌سازی",shipments:"تاپین",find:"جست‌وجو",reports:"گزارش‌ها",help:"راهنما"} as Record<string,string>)[section]}
        {" "}<button disabled={index===0} onClick={()=>{const order=[...settings.menuOrder];[order[index-1],order[index]]=[order[index],order[index-1]];change({menuOrder:order});}}>بالاتر</button>
      </p>)}
    </section>
    <section><h2>زمان ارسال اعلان‌ها</h2>
      <label><input type="checkbox" checked={settings.quietHours?.enabled??false} onChange={e=>change({quietHours:{...settings.quietHours,enabled:e.target.checked}})}/> ساعات سکوت به وقت تهران</label>
      {(["start","end"] as const).map(key=><label key={key}> {key==="start"?"شروع":"پایان"} <input type="number" min={0} max={23} value={settings.quietHours?.[key]??0} onChange={e=>change({quietHours:{...settings.quietHours,[key]:Number(e.target.value)}})}/></label>)}
      <label>فاصله خلاصه به دقیقه <input type="number" min={15} max={1440} value={settings.digestMinutes??60} onChange={e=>change({digestMinutes:Number(e.target.value)})}/></label>
      <p>رویدادهای زیر در خلاصه هر سفارش تجمیع می‌شوند. خطاهای مهم فوری می‌مانند.</p>
      {Object.entries(labels).map(([key,label])=><label key={key} style={{display:"inline-block",margin:6}}><input type="checkbox" checked={settings.digestEvents?.includes(key)??false}
        onChange={e=>change({digestEvents:e.target.checked?[...(settings.digestEvents??[]),key]:(settings.digestEvents??[]).filter(x=>x!==key)})}/> {label}</label>)}
    </section>
    <section><h2>عملیات</h2>
      <button onClick={()=>void action({action:"webhook"})}>ثبت وب‌هوک</button>{" "}
      <button onClick={()=>void action({action:"health"})}>بررسی سلامت اتصال</button>{" "}
      <button onClick={()=>void action({action:"run"})}>اجرای صف</button>
      <p>پس از تنظیم کلید جدید و نگه‌داشتن کلید قبلی در محیط سرور،
        <button onClick={()=>window.confirm("توکن ذخیره‌شده با کلید جدید رمز شود؟")&&void action({action:"rotate-key"})}>چرخش کلید رمزگذاری</button>
        را اجرا کنید. پس از تأیید موفقیت، کلید قبلی را از محیط حذف کنید.</p>
      <p><label>شناسه سفارش برای ارسال مجدد <input value={order} onChange={e=>setOrder(e.target.value)}/></label>{" "}
      <button onClick={()=>void action({action:"resend",orderId:order})}>ارسال مجدد</button></p>
      <p><label>دلیل بررسی درخواست یا مجوز استثنای بسته‌بندی <input value={reason} onChange={e=>setReason(e.target.value)}/></label>{" "}
      <button onClick={()=>void action({action:"packing-override",orderId:order,reason})}>ثبت مجوز استثنا</button></p>
      {data.circuitUntil&&new Date(data.circuitUntil)>new Date()&&<p>توقف موقت ارسال تا {data.circuitUntil}</p>}
      <h3>وضعیت گزارش‌ها</h3><ul>{data.reports?.map(r=><li key={r._id}>{r._id} | {r.state} | {r.attempts}
        {r.state==="dead"&&(Object.keys(r.deliveryPending??{}).length
          ? <div>نتیجه ارسال نامشخص است. پس از بررسی مقصد و وارد کردن دلیل، تصمیم بگیرید.
            <button disabled={reason.trim().length<10} onClick={()=>void action({action:"review-report",id:r._id,decision:"retry",reason})}>تأیید تلاش مجدد</button>
            <button disabled={reason.trim().length<10} onClick={()=>void action({action:"review-report",id:r._id,decision:"cancel",reason})}>بستن</button>
          </div>
          : <button onClick={()=>void action({action:"retry-report",id:r._id})}>تلاش مجدد</button>)}</li>)}</ul>
      <h3>درخواست‌های بررسی</h3><ul>{data.requests?.map(r=><li key={r._id}><a href={"/admin/orders/"+r.orderId}>{r.orderId}</a> | {labels[r.kind]} <button disabled={reason.trim().length<10} onClick={()=>void action({action:"resolve-request",id:r._id,reason})}>ثبت بررسی با دلیل بالا</button></li>)}</ul>
      <p>تلاش‌ها: {data.metrics?.attempts??0} | میانگین ارسال: {Math.round(data.metrics?.averageMs??0)} ms | آخرین موفقیت: {data.metrics?.lastSuccess??"ثبت نشده"}</p>
      <p>آخرین اجرا {data.lastRun??"ثبت نشده"}</p>
      <p>آخرین اجرای موفق {data.lastSuccessAt??"ثبت نشده"}</p>
      <p>آخرین پاسخ موفق تلگرام · {data.telegramLastSuccessAt ? new Date(data.telegramLastSuccessAt).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'}) : 'ثبت نشده'}</p>
      <p>پایگاه داده · {data.databaseHealth?.ok?"متصل":"نامشخص"} · زمان پاسخ {data.databaseHealth?.latencyMs??"—"} میلی‌ثانیه</p>
      <p>قدیمی‌ترین پیام در صف · {data.queueHealth?.oldestAt??"بدون پیام"}</p>
      {!!data.queueHealth?.stuck&&<p role="alert">{data.queueHealth.stuck.toLocaleString("fa-IR")} ارسال گیرکرده نیازمند بررسی است.</p>}
      {data.settings.enabled&&!data.lastRun&&<p role="alert">هنوز اجرای صف ثبت نشده است. زمان‌بندی سرور را بررسی کنید.</p>}
      {data.lastRun&&Date.now()-new Date(data.lastRun).getTime()>15*60000&&<p role="alert">اجرای صف بیش از ۱۵ دقیقه پیش متوقف شده است. زمان‌بندی سرور را بررسی کنید.</p>}
      {!!data.customerFailures?.length&&<div><h3>پیام‌های ناموفق مشتریان</h3>
        <p>پیش از تلاش مجدد، نتیجه ارسال را بررسی و دلیل را در کادر دلیل وارد کنید.</p>
        <ul>{data.customerFailures.map(j=><li key={j._id}>{j.orderId} · خطا {j.errorCode}
          <button disabled={reason.trim().length<10} onClick={()=>void action({action:"review-customer-delivery",id:j._id,decision:"retry",reason})}>تأیید تلاش مجدد</button>
          <button disabled={reason.trim().length<10} onClick={()=>void action({action:"review-customer-delivery",id:j._id,decision:"cancel",reason})}>بستن</button>
        </li>)}</ul></div>}
      <h3>وضعیت ارسال به هر مقصد</h3>
      <ul>{data.destinationHealth?.map((row,i)=><li key={i}>{row._id.chatId} {row._id.topicId&&"موضوع "+row._id.topicId} · {row._id.state} · {row.count.toLocaleString("fa-IR")}</li>)}</ul>
      {data.counts.map(c=><span key={c._id}>{c._id}: {c.count} · </span>)}
      <ul>{data.recent.map(j=><li key={j._id}>{j.orderId} | {labels[j.kind]} | {j.state} | {j.attempts}
        {j.state==="dead"&&(Object.keys(j.deliveryPending??{}).length
          ? <div><p>نتیجه ارسال نامشخص است. ابتدا پیام‌های مقصد را بررسی کنید.</p>
            <button disabled={reason.trim().length<10} onClick={()=>void action({action:"review-delivery",id:j._id,decision:"retry",reason})}>تأیید تلاش مجدد</button>
            <button disabled={reason.trim().length<10} onClick={()=>void action({action:"review-delivery",id:j._id,decision:"cancel",reason})}>بستن بدون ارسال</button>
          </div>
          : <button onClick={()=>void action({action:"retry",id:j._id})}>تلاش مجدد</button>)}</li>)}</ul>
    </section>
  </main>;
}
