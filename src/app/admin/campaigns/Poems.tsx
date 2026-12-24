import {useState} from "react";
type Poem={number:number;count:number;lines:string[];attribution?:string;reflection:string;enabled:boolean;version:number};
export default function Poems(){
 const [poem,set]=useState<Poem>(),[message,say]=useState(""),[busy,wait]=useState(false);
 const url="/api/admin/campaigns/poems";
 async function transfer(file?:File){
   wait(true);
   try{
     if(file && file.size>8000000)throw Error("حجم فایل بیش از حد مجاز است.");
     const rows=file?JSON.parse(await file.text()):null;
     if(file && !Array.isArray(rows))throw Error("فایل باید فهرست تنظیمات غزل‌ها باشد.");
     if(file && !confirm("تنظیمات "+rows.length+" غزل جایگزین شود؟"))return;
     const res=await fetch(url+"?export=1",file?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(rows)}:{cache:"no-store"});
     if(!res.ok)throw Error(res.status===409?"نسخه تغییر کرده است. خروجی تازه بگیرید.":"عملیات انجام نشد. ساختار فایل و پشتیبانی تراکنش را بررسی کنید.");
     if(file){set(undefined);say("تنظیمات گروهی ذخیره شد.");return}
     const link=document.createElement("a");
     link.href=URL.createObjectURL(await res.blob());
     link.download="hafez-settings.json";
     link.click();
     setTimeout(()=>URL.revokeObjectURL(link.href),1000);
   }catch(error){say(error instanceof SyntaxError?"فایل JSON معتبر نیست.":(error as Error).message)}finally{wait(false)}
 }
 async function run(id:number,edit?:Poem){
   wait(true);
   say("");
   try{
     const res=await fetch(url+"?number="+id,edit?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
       number:id,version:edit.version,enabled:edit.enabled,reflection:edit.reflection
     })}:{cache:"no-store"});
     if(!res.ok){say(res.status===409?"نسخه تغییر کرده، غزل را دوباره بخوانید.":"درخواست انجام نشد.");return}
     const result=await res.json();
     set(edit?{...edit,version:result.version}:result);
     if(edit)say("ذخیره شد");
   }catch{say("ارتباط برقرار نشد.")}finally{wait(false)}
 }
 return <details><summary>مدیریت غزل‌ها و تعبیر فال</summary>
 <fieldset disabled={busy}><legend>تعبیر و وضعیت نمایش</legend>
 <button type="button" onClick={()=>transfer()}>دریافت فایل تنظیمات همهٔ غزل‌ها</button>
 <p>در فایل خروجی فقط تعبیر و وضعیت نمایش را تغییر دهید. شماره و نسخه را حفظ کنید. متن اصلی غزل‌ها ثابت می‌ماند.</p>
 <label>ورود گروهی JSON<input type="file" accept=".json" onChange={event=>{
 const file=event.target.files?.[0];event.target.value="";if(file)void transfer(file)
 }}/></label></fieldset>
 <form onSubmit={e=>{e.preventDefault();void run(Number(new FormData(e.currentTarget).get("number")))}}>
 <label>شمارهٔ غزل<input required name="number" type="number" min={1} max={poem?.count} defaultValue={1}/></label>
 <button disabled={busy}>خواندن غزل</button></form>
 {poem&&<fieldset disabled={busy}><legend>غزل {poem.number} از {poem.count} · {poem.attribution}</legend>
 <p style={{whiteSpace:"pre-line"}}>{poem.lines.join("\n")}</p>
 <label>تعبیر اختصاصی<textarea maxLength={2000} value={poem.reflection} onChange={e=>set({...poem,reflection:e.target.value})}/></label>
 <label><input type="checkbox" checked={poem.enabled} onChange={e=>set({...poem,enabled:e.target.checked})}/>در فال نمایش داده شود</label>
 <button type="button" onClick={()=>run(poem.number,poem)}>ذخیرهٔ تعبیر و وضعیت</button></fieldset>}
 <p role="status">{message}</p></details>
}
