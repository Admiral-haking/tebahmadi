import { randomBytes } from "node:crypto";
import type { Db } from "mongodb";
import { telegram, TelegramError } from "./api";
import { escapeHtml, formatTelegramVariant } from "./order";
import { getShopProduct, searchShopProducts } from "./shop-catalog";
import { createShopLink } from "./shop-links";
import {
  addShopSelection, parseShopQuantity, publicShopOrigin, validShopQuantity,
  type ShopSelection,
} from "./shop-domain";
import type { Settings } from "./config";
import { allowOperatorRequest } from "./limits";

type Button={text:string;callback_data?:string;url?:string};
type Stage="products"|"variants"|"quantity"|"basket"|"search"|"custom"|"done";
type Session={
  _id:string; owner:string; chat:string; stage:Stage; mode:"operator"|"customer";
  revision:number; lines:ShopSelection[]; query:string; page:number;
  productId?:string; variantId?:string; ids?:string[]; promptId?:number; editingIndex?:number; expiresAt:Date;
};
type Update={
  message?:{text?:string;message_id?:number;reply_to_message?:{message_id:number}};
  callback_query?:{id:string;data?:string;message?:{message_id?:number}};
};
type Context={
  db:Db; token:string; settings:Settings; update:Update; chat:string; user:string;
  privateChat:boolean; groupAllowed:boolean; operator:boolean; topic?:number;
};
const ttl=30*60*1000;
const number=new Intl.NumberFormat("fa-IR");
const money=(n:number)=>number.format(n)+" تومان";
const units:Record<string,string>={unit:"عدد",pair:"جفت",kg:"کیلوگرم",g:"گرم",lb:"پوند",oz:"اونس",l:"لیتر",ml:"میلی‌لیتر"};
const cut=(s:string)=>s.length>48?s.slice(0,47)+"…":s;
const rows=(buttons:Button[],size=2)=>Array.from({length:Math.ceil(buttons.length/size)},(_,i)=>buttons.slice(i*size,i*size+size));
const callback=(s:Session,action:string)=>"shop:"+s._id+":"+s.revision.toString(36)+":"+action;
const button=(s:Session,text:string,action:string):Button=>({text,callback_data:callback(s,action)});
const target=(chat:string)=>({chat_id:chat});
async function send(ctx:Context,text:string,keyboard?:Button[][]) {
  return telegram<{message_id:number}>(ctx.token,"sendMessage",{
    ...target(ctx.chat),...(ctx.topic?{message_thread_id:ctx.topic}:{}),text,parse_mode:"HTML",disable_web_page_preview:true,
    ...(keyboard?{reply_markup:{inline_keyboard:keyboard}}:{}),
  });
}
async function show(ctx:Context,text:string,keyboard:Button[][],messageId?:number) {
  if(messageId&&ctx.privateChat) {
    try {
      await telegram(ctx.token,"editMessageText",{...target(ctx.chat),message_id:messageId,text,parse_mode:"HTML",disable_web_page_preview:true,reply_markup:{inline_keyboard:keyboard}});
      return;
    } catch(error) {
      if(error instanceof TelegramError&&error.unchanged)return;
    }
  }
  await send(ctx,text,keyboard);
}
async function save(ctx:Context,s:Session,patch:Partial<Session>):Promise<Session|null> {
  const next={...s,...patch,revision:s.revision+1};
  const { _id, ...fields }=next;
  const set=Object.fromEntries(Object.entries(fields).filter(([,v])=>v!==undefined));
  const unset=Object.fromEntries(Object.entries(fields).filter(([,v])=>v===undefined).map(([k])=>[k,"" as const]));
  const result=await ctx.db.collection<Session>("telegram_shop_sessions").findOneAndUpdate(
    {_id,owner:ctx.user,chat:ctx.chat,revision:s.revision,expiresAt:{$gt:new Date()}},
    {$set:set,...(Object.keys(unset).length?{$unset:unset}:{})},{returnDocument:"after"},
  );
  return result??null;
}
async function start(ctx:Context,mode:Session["mode"]) {
  const session:Session={
    _id:randomBytes(12).toString("hex"),owner:ctx.user,chat:ctx.chat,mode,stage:"products",
    revision:0,lines:[],query:"",page:0,expiresAt:new Date(Date.now()+ttl),
  };
  await ctx.db.collection<Session>("telegram_shop_sessions").insertOne(session);
  await render(ctx,session);
}
async function render(ctx:Context,s:Session,messageId?:number) {
  const back=button(s,"بازگشت به کالاها","browse");
  const basket=button(s,"🛒 سبد ("+number.format(s.lines.length)+")","basket");
  const footer=()=>[[back,basket],[button(s,"بستن","close")]];
  if(s.stage==="products") {
    const {products,more}=await searchShopProducts(s.query,s.page);
    const updated=await save(ctx,s,{ids:products.map(p=>p.id)});
    if(!updated)return;
    s=updated;
    const nav:Button[]=[];
    if(s.page>0)nav.push(button(s,"‹ قبلی","prev"));
    if(more)nav.push(button(s,"بعدی ›","next"));
    await show(ctx,(s.mode==="operator"?"🧾 <b>ساخت لینک سفارش</b>":"🌿 <b>فروشگاه طب احمدی</b>")+
      "\nکالا را انتخاب کنید یا نام آن را جست‌وجو کنید."+(s.query?"\nجست‌وجو · "+escapeHtml(s.query):"")+
      (products.length?"":"\nکالایی در این صفحه پیدا نشد."),
      [...products.map((p,i)=>[button(s,cut(p.title),"p"+i)]),...(nav.length?[nav]:[]),
        [button(s,"🔎 جست‌وجو","search"),basket],[button(s,"همه کالاها","all"),button(s,"بستن","close")]],messageId);
    return;
  }
  if(s.stage==="variants"||s.stage==="quantity") {
    const p=s.productId?await getShopProduct(s.productId):null;
    if(!p||!p.variants.length){await send(ctx,"این کالا دیگر در دسترس نیست.",[[back,basket]]);return;}
    if(s.stage==="variants") {
      const visible=p.variants.slice(s.page*8,s.page*8+8);
      const updated=await save(ctx,s,{ids:visible.map(v=>v.id)});
      if(!updated)return;
      s=updated;
      await show(ctx,"<b>"+escapeHtml(p.title)+"</b>\nمدل موردنظر را انتخاب کنید.",
        [...visible.map((v,i)=>[button(s,cut((formatTelegramVariant(v.summary)||v.sku)+" · "+money(v.price)),"v"+i)]),
          ...(p.variants.length>8?[[...(s.page>0?[button(s,"‹ قبلی","vprev")]:[]),...(s.page*8+8<p.variants.length?[button(s,"بعدی ›","vnext")]:[])]]:[]),...footer()],messageId);
      return;
    }
    const v=p.variants.find(x=>x.id===s.variantId);
    if(!v){await send(ctx,"این مدل دیگر در دسترس نیست.",[[back,basket]]);return;}
    const quantities=v.model==="per_unit"?[v.min||1]:[1,2,3,5];
    const valid=quantities.filter(q=>validShopQuantity(q,{priceModel:v.model,available:v.available,minimumOrderQuantity:v.min,maximumOrderQuantity:v.max}));
    await show(ctx,"<b>"+escapeHtml(p.title)+"</b>\n"+escapeHtml(formatTelegramVariant(v.summary)||v.sku)+
      "\nقیمت واحد · "+money(v.price)+"\nتعداد یا مقدار را انتخاب کنید.",
      [...rows(valid.map(q=>button(s,number.format(q)+(v.model==="per_unit"?" "+(units[v.unit??""]??""):" عدد"),"q"+q))),
        [button(s,"مقدار دیگر","custom")],...footer()],messageId);
    return;
  }
  if(s.stage==="basket") {
    let text="🛒 <b>سبد انتخابی</b>";
    const remove:Button[]=[];
    for(const [i,line] of s.lines.entries()) {
      const p=await getShopProduct(line.productId),v=p?.variants.find(x=>x.id===line.variantId);
      text+="\n"+number.format(i+1)+". "+escapeHtml(cut(p?.title??"کالای ناموجود"))+" × "+number.format(line.qty)+
        (v?" · "+money(v.price*line.qty):" · ناموجود");
      remove.push(button(s,"ویرایش "+number.format(i+1),"e"+i),button(s,"حذف "+number.format(i+1),"r"+i));
    }
    if(!s.lines.length)text+="\nهنوز کالایی انتخاب نشده است.";
    else text+="\n\nقیمت و موجودی هنگام ورود به سایت دوباره بررسی می‌شود.";
    await show(ctx,text,[...rows(remove),...(s.lines.length?[[button(s,s.mode==="operator"?"🔗 ساخت لینک پرداخت":"ادامه در سایت","finish")]]:[]),
      [back,button(s,"بستن","close")]],messageId);
  }
}
async function prompt(ctx:Context,s:Session,stage:"search"|"custom") {
  const next=await save(ctx,s,{stage,promptId:undefined});
  if(!next)return;
  const sent=await telegram<{message_id:number}>(ctx.token,"sendMessage",{
    ...target(ctx.chat),text:stage==="search"?"نام یا شناسه کالا را در پاسخ بنویسید.":"تعداد یا مقدار را در پاسخ بنویسید.",
    reply_markup:{force_reply:true,selective:true},
  });
  await ctx.db.collection<Session>("telegram_shop_sessions").updateOne({_id:next._id,revision:next.revision},{$set:{promptId:sent.message_id}});
}
async function addQuantity(ctx:Context,s:Session,qty:number) {
  const p=s.productId?await getShopProduct(s.productId):null;
  const v=p?.variants.find(x=>x.id===s.variantId);
  const old=s.editingIndex!==undefined?0:(s.lines.find(x=>x.variantId===s.variantId)?.qty??0);
  if(!p||!v||!validShopQuantity(Math.round((old+qty)*1000)/1000,{
    priceModel:v.model,available:v.available,minimumOrderQuantity:v.min,maximumOrderQuantity:v.max,
  })) {await send(ctx,"مقدار با محدودیت سفارش یا موجودی سازگار نیست. دوباره انتخاب کنید.");return;}
  const lines=s.editingIndex!==undefined
    ?s.lines.map((line,i)=>i===s.editingIndex?{productId:p.id,variantId:v.id,qty}:line)
    :addShopSelection(s.lines,{productId:p.id,variantId:v.id,qty});
  if(!lines){await send(ctx,"تعداد کالاهای متفاوت سبد به حد مجاز رسیده است.");return;}
  const next=await save(ctx,s,{lines,stage:"basket",promptId:undefined,editingIndex:undefined});
  if(next)await render(ctx,next);
}

export async function handleTelegramShop(ctx:Context):Promise<boolean> {
  const {message:msg,callback_query:cb}=ctx.update;
  const data=cb?.data??"";
  const text=msg?.text?.trim()??"";
  const command=text.split(/\s+/)[0].split("@")[0].toLowerCase();
  const startArg=text.split(/\s+/)[1]??"";
  const entry=data==="shop:customer"||data==="shop:operator"||
    command==="/shop"||command==="/neworder"||
    (command==="/start"&&["shop","neworder"].includes(startArg));
  const match=data.match(/^shop:([a-f0-9]{24}):([a-z0-9]{1,6}):([a-z0-9.]+)$/);
  const isShopCallback=data.startsWith("shop:");
  const publicStart=ctx.privateChat&&!ctx.settings.users.includes(ctx.user)&&
    ((command==="/start"&&!["shop","neworder"].includes(startArg))||command==="/help"||command==="/menu");
  if(!entry&&!match&&!isShopCallback&&!publicStart&&!(ctx.privateChat&&msg?.reply_to_message&&text&&!text.startsWith("/")))return false;
  if(!await allowOperatorRequest(ctx.db,ctx.chat,ctx.user))return true;
  const answer=async(message?:string)=>{
    if(cb)await telegram(ctx.token,"answerCallbackQuery",{callback_query_id:cb.id,...(message?{text:message,show_alert:true}:{})});
  };
  if(publicStart) {
    await send(ctx,"🌿 <b>خرید از طب احمدی</b>\nبرای انتخاب کالا و تکمیل سفارش از دکمه زیر استفاده کنید.",
      [[{text:"🛍 شروع خرید",callback_data:"shop:customer"}]]);
    return true;
  }
  if(entry) {
    const operator=data==="shop:operator"||command==="/neworder"||(command==="/start"&&startArg==="neworder");
    if(operator&&!ctx.operator){if(cb)await answer("دسترسی اپراتور لازم است.");else await send(ctx,"دسترسی اپراتور لازم است.");return true;}
    if(!ctx.privateChat) {
      if(!ctx.groupAllowed){await answer("این عملیات در این گفتگو مجاز نیست.");return true;}
      await answer();
      const me=await telegram<{username?:string}>(ctx.token,"getMe",{});
      if(!me.username)return true;
      const url="https://t.me/"+me.username+"?start="+(operator?"neworder":"shop");
      await send(ctx,"برای حفظ حریم خصوصی، ساخت سبد را در گفت‌وگوی خصوصی ادامه دهید.",[[{text:"ادامه در گفت‌وگوی خصوصی",url}]]);
      return true;
    }
    await answer();
    await start(ctx,operator?"operator":"customer");
    return true;
  }
  if(isShopCallback&&!match){await answer("این گزینه معتبر نیست.");return true;}
  if(match) {
    if(!ctx.privateChat){await answer("این گزینه را در گفت‌وگوی خصوصی باز کنید.");return true;}
    const [,id,revision,action]=match;
    const s=await ctx.db.collection<Session>("telegram_shop_sessions").findOne({
      _id:id,owner:ctx.user,chat:ctx.chat,revision:parseInt(revision,36),expiresAt:{$gt:new Date()},
    });
    if(!s||s.stage==="done"||(s.mode==="operator"&&!ctx.operator)){await answer("این منو منقضی شده است. دوباره /shop یا /neworder را باز کنید.");return true;}
    await answer();
    if(action==="close") {
      const next=await save(ctx,s,{stage:"done"});
      if(next)await show(ctx,"منوی خرید بسته شد. برای شروع دوباره /shop را بفرستید.",[],cb?.message?.message_id);
      return true;
    }
    if(action==="search"||action==="custom"&&s.stage==="quantity") {
      await prompt(ctx,s,action==="search"?"search":"custom");return true;
    }
    if(action==="finish"&&s.stage==="basket"&&s.lines.length) {
      const origin=publicShopOrigin(process.env.STORE_PUBLIC_URL);
      if(!origin){await send(ctx,"نشانی امن فروشگاه تنظیم نشده است. با مدیر فروشگاه تماس بگیرید.");return true;}
      // Claim the revision before issuing a link so repeated taps cannot create duplicates.
      const next=await save(ctx,s,{stage:"done"});
      if(!next)return true;
      const url=await createShopLink(ctx.db,s.lines,origin,ctx.user,s.mode);
      if(!url){await send(ctx,"موجودی یا محدودیت سفارش تغییر کرده است. لطفاً سبد تازه بسازید.",[[{text:"شروع دوباره",callback_data:s.mode==="operator"?"shop:operator":"shop:customer"}]]);return true;}
      await show(ctx,s.mode==="operator"
        ?"🔗 <b>لینک سبد آماده شد</b>\nلینک را برای مشتری بفرستید. تا ۲۴ ساعت معتبر است و پرداخت در سایت انجام می‌شود."
        :"🛍 <b>سبد آماده است</b>\nبرای بررسی نشانی و پرداخت به سایت بروید. قیمت و موجودی در سایت بررسی می‌شود.",
        [[{text:s.mode==="operator"?"بازکردن لینک سبد":"ورود به سبد و پرداخت",url}],
         [{text:"شروع دوباره",callback_data:s.mode==="operator"?"shop:operator":"shop:customer"}]],cb?.message?.message_id);
      return true;
    }
    let patch:Partial<Session>|null=null;
    if(action==="browse")patch={stage:"products",query:"",page:0};
    else if(action==="basket")patch={stage:"basket"};
    else if(action==="all")patch={stage:"products",query:"",page:0};
    else if(action==="prev"&&s.stage==="products"&&s.page>0)patch={page:s.page-1};
    else if(action==="next"&&s.stage==="products")patch={page:s.page+1};
    else if(action==="vprev"&&s.stage==="variants"&&s.page>0)patch={page:s.page-1};
    else if(action==="vnext"&&s.stage==="variants")patch={page:s.page+1};
    else if(/^p\d+$/.test(action)&&s.stage==="products") {
      const id=s.ids?.[Number(action.slice(1))];
      if(id)patch={stage:"variants",productId:id,page:0,editingIndex:undefined};
    } else if(/^v\d+$/.test(action)&&s.stage==="variants") {
      const id=s.ids?.[Number(action.slice(1))];
      if(id)patch={stage:"quantity",variantId:id};
    } else if(/^q[\d.]+$/.test(action)&&s.stage==="quantity") {
      const qty=parseShopQuantity(action.slice(1),true);
      if(qty!==null)await addQuantity(ctx,s,qty);
      return true;
    } else if(/^e\d+$/.test(action)&&s.stage==="basket") {
      const index=Number(action.slice(1)),line=s.lines[index];
      if(line)patch={stage:"quantity",productId:line.productId,variantId:line.variantId,editingIndex:index};
    } else if(/^r\d+$/.test(action)&&s.stage==="basket") {
      const index=Number(action.slice(1));
      if(index<s.lines.length)patch={lines:s.lines.filter((_,i)=>i!==index)};
    }
    if(patch) {
      const next=await save(ctx,s,patch);
      if(next)await render(ctx,next,cb?.message?.message_id);
    }
    return true;
  }
  if(ctx.privateChat&&msg?.reply_to_message&&text) {
    const s=await ctx.db.collection<Session>("telegram_shop_sessions").findOne({
      owner:ctx.user,chat:ctx.chat,promptId:msg.reply_to_message.message_id,
      stage:{$in:["search","custom"]},expiresAt:{$gt:new Date()},
    });
    if(!s)return false;
    if(s.mode==="operator"&&!ctx.operator)return true;
    if(s.stage==="search") {
      if(text.length<2||text.length>80){await send(ctx,"نام کالا را بین ۲ تا ۸۰ نویسه وارد کنید.");return true;}
      const next=await save(ctx,s,{stage:"products",query:text,page:0,promptId:undefined});
      if(next)await render(ctx,next);
    } else {
      const p=s.productId?await getShopProduct(s.productId):null;
      const v=p?.variants.find(x=>x.id===s.variantId);
      const qty=v?parseShopQuantity(text,v.model==="per_unit"):null;
      if(qty===null){await send(ctx,"مقدار معتبر وارد کنید و دوباره به درخواست پاسخ دهید.");return true;}
      await addQuantity(ctx,s,qty);
    }
    return true;
  }
  return false;
}
