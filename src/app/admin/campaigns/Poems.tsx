import {useState} from "react";
type Poem={number:number;count:number;lines:string[];reflection:string;enabled:boolean;version:number};
export default function Poems(){
 const [poem,set]=useState<Poem>(),[message,say]=useState(""),[busy,wait]=useState(false);
 const url="/api/admin/campaigns/poems";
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
 <form onSubmit={e=>{e.preventDefault();void run(Number(new FormData(e.currentTarget).get("number")))}}>
 <label>شمارهٔ غزل<input required name="number" type="number" min={1} max={poem?.count} defaultValue={1}/></label>
 <button disabled={busy}>خواندن غزل</button></form>
 {poem&&<fieldset disabled={busy}><legend>غزل {poem.number} از {poem.count} · گنجور</legend>
 <p style={{whiteSpace:"pre-line"}}>{poem.lines.join("\n")}</p>
 <label>تعبیر اختصاصی<textarea maxLength={2000} value={poem.reflection} onChange={e=>set({...poem,reflection:e.target.value})}/></label>
 <label><input type="checkbox" checked={poem.enabled} onChange={e=>set({...poem,enabled:e.target.checked})}/>در فال نمایش داده شود</label>
 <button type="button" onClick={()=>run(poem.number,poem)}>ذخیرهٔ تعبیر و وضعیت</button></fieldset>}
 <p role="status">{message}</p></details>
}
