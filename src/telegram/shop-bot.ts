import { randomBytes } from "node:crypto";
import type { Db } from "mongodb";
import { telegram, TelegramError } from "./api";
import { escapeHtml, formatTelegramVariant } from "./order";
import { getShopProduct, getShopProducts, searchShopProducts, shopCategories } from "./shop-catalog";
import { sendShopPhoto } from "./shop-photo";
import { createShopLink } from "./shop-links";
import {
  addShopSelection, parseShopQuantity, publicShopOrigin, validShopQuantity,
  type ShopSelection,
} from "./shop-domain";
import type { Settings } from "./config";
import { allowOperatorRequest } from "./limits";
import { parseShopDestination, quoteTelegramShop, shopCarriers } from "./shop-quote";
import { planRewardSelection } from "@/components/cart/reward-selection";

type Button={text:string;callback_data?:string;url?:string;style?:"primary"|"success"|"danger";copy_text?:{text:string}};
type Stage="products"|"categories"|"variants"|"quantity"|"basket"|"clear"|"search"|"custom"|"destination"|"carrier"|"rewards"|"paused"|"done";
type Session={
  _id:string; owner:string; chat:string; stage:Stage; mode:"operator"|"customer";
  revision:number; lines:ShopSelection[]; query:string; page:number; draftId?:string;
  productId?:string; variantId?:string; ids?:string[]; promptId?:number; menuMessageId?:number; editingIndex?:number; draftQty?:number; basketPage?:number; catalogPage?:number; variantPage?:number; categoryId?:string; categoryName?:string; categoryPage?:number; expiresAt:Date;
  destination?:{state:string;city:string}; carrierId?:string; rewards?:string[]; rewardIds?:string[]; rewardPage?:number; quoteContext?:string;
  pendingReward?:{id:string;conflicts:string[]};
};
type ShopDraft={_id:string;owner:string;chat:string;mode:Session["mode"];lines:ShopSelection[];revision:number;updatedAt:Date;expiresAt:Date};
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
const button=(s:Session,text:string,action:string):Button=>({
  text,callback_data:callback(s,action),
  ...(["accept","finish"].includes(action)?{style:"success" as const}:
    /^r\d+$/.test(action)||action==="clear_yes"?{style:"danger" as const}:
    ["search","custom"].includes(action)?{style:"primary" as const}:{}),
});
const clampQty=(qty:number,v:{model:string;min?:number;max?:number;available:number})=>{
  const min=v.min&&v.min>0?v.min:(v.model==="per_unit"?0.001:1);
  const max=Math.min(1000,v.available,v.max&&v.max>0?v.max:1000);
  const value=Math.min(max,Math.max(min,qty));
  return v.model==="per_unit"?Math.round(value*1000)/1000:Math.ceil(value);
};
const stepFor=(v:{model:string;min?:number})=>v.model==="per_unit"&& (v.min??1)<1?0.1:1;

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
      return messageId;
    } catch(error) {
      if(error instanceof TelegramError&&error.unchanged)return messageId;
      if(!(error instanceof TelegramError)||error.code!==400)throw error;
    }
  }
  return (await send(ctx,text,keyboard)).message_id;
}
async function save(ctx:Context,s:Session,patch:Partial<Session>):Promise<Session|null> {
  if(patch.lines)patch={...patch,rewards:undefined,quoteContext:undefined,pendingReward:undefined};
  const next={...s,...patch,revision:s.revision+1,expiresAt:new Date(Date.now()+ttl)};
  const { _id, ...fields }=next;
  const set=Object.fromEntries(Object.entries(fields).filter(([,v])=>v!==undefined));
  const unset=Object.fromEntries(Object.entries(fields).filter(([,v])=>v===undefined).map(([k])=>[k,"" as const]));
  const result=await ctx.db.collection<Session>("telegram_shop_sessions").findOneAndUpdate(
    {_id,owner:ctx.user,chat:ctx.chat,revision:s.revision,expiresAt:{$gt:new Date()}},
    {$set:set,...(Object.keys(unset).length?{$unset:unset}:{})},{returnDocument:"after"},
  );
  if(result&&patch.lines) {
    const drafts=ctx.db.collection<ShopDraft>("telegram_shop_drafts");
    const draftId=result.draftId??result._id;
    if(result.lines.length) {
      // Older concurrent saves must not overwrite a newer basket.
      await drafts.updateOne({_id:draftId,revision:{$lt:result.revision}},
        {$set:{owner:ctx.user,chat:ctx.chat,mode:result.mode,lines:result.lines,revision:result.revision,
          updatedAt:new Date(),expiresAt:new Date(Date.now()+30*86400000)}},{upsert:true})
        .catch((error:unknown)=>{if((error as {code?:number}).code!==11000)throw error;});
    } else await drafts.deleteOne({_id:draftId,revision:{$lte:result.revision}});
  }
  return result??null;
}
async function start(ctx:Context,mode:Session["mode"],query="",ask=false) {
  const existing=await ctx.db.collection<Session>("telegram_shop_sessions").findOne({
    owner:ctx.user,chat:ctx.chat,mode,stage:{$ne:"done"},expiresAt:{$gt:new Date()},
  },{sort:{expiresAt:-1}});
  if(existing) {
    if(ask) {await prompt(ctx,existing,"search");return;}
    const resumed=await save(ctx,existing,{stage:query?"products":existing.lines.length?"basket":"products",promptId:undefined,
      editingIndex:undefined,query,categoryId:undefined,categoryName:undefined,page:0,basketPage:0});
    if(resumed)await render(ctx,resumed,resumed.menuMessageId);
    return;
  }
  const draft=await ctx.db.collection<ShopDraft>("telegram_shop_drafts").findOne({
    owner:ctx.user,chat:ctx.chat,mode,expiresAt:{$gt:new Date()},
  },{sort:{updatedAt:-1}});
  const session:Session={
    _id:randomBytes(12).toString("hex"),owner:ctx.user,chat:ctx.chat,mode,stage:"products",
    revision:draft?draft.revision+1:0,lines:draft?.lines??[],...(draft?{draftId:draft._id}:{}),query,page:0,expiresAt:new Date(Date.now()+ttl),
  };
  await ctx.db.collection<Session>("telegram_shop_sessions").insertOne(session);
  if(ask){await prompt(ctx,session,"search");return;}
  if(draft&&!query) {
    const resumed=await save(ctx,session,{stage:"basket"});
    if(resumed)await render(ctx,resumed);
  } else await render(ctx,session);
}
async function render(ctx:Context,s:Session,messageId?:number) {
  const display=async(text:string,keyboard:Button[][])=>{
    const id=await show(ctx,text,keyboard,messageId);
    if(id&&id!==s.menuMessageId)await ctx.db.collection<Session>("telegram_shop_sessions").updateOne(
      {_id:s._id,revision:s.revision},{$set:{menuMessageId:id}});
  };
  const back=button(s,"بازگشت به کالاها","browse");
  const basket=button(s,"🛒 سبد ("+number.format(s.lines.length)+")","basket");
  const footer=()=>[[button(s,s.stage==="quantity"&&s.editingIndex!==undefined?"بازگشت به سبد":s.stage==="quantity"?"بازگشت به مدل‌ها":"بازگشت به کالاها",
    s.stage==="quantity"?(s.editingIndex!==undefined?"basket":"variants"):"browse"),button(s,"🛒 سبد ("+number.format(s.lines.length)+")","basket")],[button(s,"بستن","close")]];
  if(s.stage==="products") {
    const {products,more}=await searchShopProducts(s.query,s.page,s.categoryId);
    const updated=await save(ctx,s,{ids:products.map(p=>p.id)});
    if(!updated)return;
    s=updated;
    const basket=button(s,"🛒 سبد ("+number.format(s.lines.length)+")","basket");
    const nav:Button[]=[];
    if(s.page>0)nav.push(button(s,"‹ قبلی","prev"));
    if(more)nav.push(button(s,"بعدی ›","next"));
    const listing=products.map((p,i)=>number.format(i+1)+". <b>"+escapeHtml(p.title)+"</b>"+
      (p.variants.length?"\n   از "+money(Math.min(...p.variants.map(v=>v.price))):"")).join("\n\n");
    await display((s.mode==="operator"?"🧾 <b>ساخت لینک سفارش</b>":"🌿 <b>فروشگاه طب احمدی</b>")+
      (s.categoryName?"\nدسته · "+escapeHtml(s.categoryName):"")+
      (s.query?"\nجست‌وجو · "+escapeHtml(s.query):"")+
      (products.length?"\nصفحه · "+number.format(s.page+1)+"\n\n"+listing+"\n\nشماره کالا را انتخاب کنید.":
        "\n\nکالایی پیدا نشد. عبارت کوتاه‌تر یا نام دیگری را جست‌وجو کنید."),
      [...rows(products.map((_,i)=>button(s,"انتخاب "+number.format(i+1),"p"+i)),3),...(nav.length?[nav]:[]),
        [button(s,products.length?"🔎 جست‌وجو":"🔎 تغییر جست‌وجو","search"),basket],
        [button(s,"📂 دسته‌بندی‌ها","categories"),button(s,"همه کالاها","all")],[button(s,"بستن","close")]]);
    return;
  }
  if(s.stage==="categories") {
    const categories=await shopCategories(),page=Math.min(s.categoryPage??0,Math.max(0,Math.ceil(categories.length/8)-1));
    const visible=categories.slice(page*8,page*8+8);
    const updated=await save(ctx,s,{ids:visible.map(c=>c.id),categoryPage:page});
    if(!updated)return;
    s=updated;
    const basket=button(s,"🛒 سبد ("+number.format(s.lines.length)+")","basket");
    const nav:Button[]=[];
    if(page>0)nav.push(button(s,"‹ قبلی","cprev"));
    if((page+1)*8<categories.length)nav.push(button(s,"بعدی ›","cnext"));
    await display("📂 <b>دسته‌بندی محصولات</b>\n"+(visible.length?"دسته موردنظر را انتخاب کنید.":"دسته‌ای ثبت نشده است."),
      [...visible.map((c,i)=>[button(s,cut(c.name),"c"+i)]),...(nav.length?[nav]:[]),[button(s,"همه کالاها","all"),basket],
        [button(s,"بازگشت به کالاها","browse")]]);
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
      await display("<b>"+escapeHtml(p.title)+"</b>"+(p.description?"\n"+escapeHtml(p.description):"")+"\nمدل موردنظر را انتخاب کنید.",
        [...visible.map((v,i)=>[button(s,cut((formatTelegramVariant(v.summary)||v.sku)+" · "+money(v.price)),"v"+i)]),
          ...(p.variants.length>8?[[...(s.page>0?[button(s,"‹ قبلی","vprev")]:[]),...(s.page*8+8<p.variants.length?[button(s,"بعدی ›","vnext")]:[])]]:[]),...footer()]);
      return;
    }
    const v=p.variants.find(x=>x.id===s.variantId);
    if(!v){await send(ctx,"این مدل دیگر در دسترس نیست.",[[back,basket]]);return;}
    const qty=clampQty(s.draftQty??v.min??1,v);
    const unit=v.model==="per_unit"?(units[v.unit??""]??""):"عدد";
    await display("🔢 <b>انتخاب تعداد</b>\n"+escapeHtml(p.title)+"\n"+
      escapeHtml(formatTelegramVariant(v.summary)||v.sku)+
      "\n\n"+(v.basePrice>v.price?"قیمت عادی · "+money(v.basePrice)+"\n":"")+
      "قیمت واحد · "+money(v.price)+"\nموجودی · "+number.format(v.available)+"\nتعداد · <b>"+number.format(qty)+" "+unit+"</b>"+
      "\nمبلغ تقریبی · <b>"+money(qty*v.price)+"</b>",
      [[button(s,"➖","dec"),{text:number.format(qty)+" "+unit,callback_data:callback(s,"custom")},button(s,"➕","inc")],
       [button(s,"✏️ مقدار دلخواه","custom"),...(v.mediaId?[button(s,"🖼 تصویر کالا","photo")]:[])],
       [button(s,s.editingIndex!==undefined?"✅ ذخیره تعداد":"✅ افزودن به سبد","accept")],...footer()]);
    return;
  }
  if(s.stage==="clear") {
    await display("🗑 <b>پاک کردن سبد</b>\nهمه کالاهای انتخاب‌شده از این سبد حذف شوند؟",
      [[button(s,"بله، پاک شود","clear_yes"),button(s,"خیر، بازگشت","clear_no")]]);
    return;
  }
  if(s.stage==="destination") {
    await display("📍 <b>برآورد ارسال</b>\nاستان و شهر را با ویرگول بفرستید. نمونه · تهران، تهران",
      [[button(s,"بازگشت به سبد","basket")]]);
    return;
  }
  if(s.stage==="carrier") {
    const carriers=await shopCarriers();
    const next=await save(ctx,s,{ids:carriers.map(c=>c.id)});
    if(!next)return;
    await display("🚚 <b>روش ارسال</b>\nروش موردنظر را انتخاب کنید.",
      [...carriers.map((c,i)=>[button(next,cut(c.name),"carrier"+i)]),[button(next,"بازگشت به سبد","basket")]]);
    return;
  }
  if(s.stage==="rewards"&&s.destination&&s.carrierId) {
    try {
      const quote=await quoteTelegramShop(s.lines,s.destination,s.carrierId,ctx.user,s.mode,s.rewards??[]);
      const page=s.rewardPage??0, options=quote.options;
      const next=await save(ctx,s,{rewardIds:options.map(o=>o.id),quoteContext:quote.context});
      if(!next)return;
      if(s.pendingReward) {
        await display("این انتخاب جایگزین هدیه یا تخفیف قبلی می‌شود. ادامه می‌دهید؟",
          [[button(next,"تأیید جایگزینی","rwconfirm"),button(next,"انصراف","rwcancel")]]);
        return;
      }
      const controls=options.slice(page*5,page*5+5).map((o,i)=>[button(next,
        ((s.rewards??[]).includes(o.id)?"✓ ":"○ ")+cut(o.gift??o.title),"reward"+(page*5+i))]);
      const nav:Button[]=[];
      if(page>0)nav.push(button(next,"‹ قبلی","rwprev"));
      if((page+1)*5<options.length)nav.push(button(next,"بعدی ›","rwnext"));
      await display("🎁 <b>برآورد سبد و جشنواره</b>\nکالاها · "+money(quote.subtotal)+
        "\nتخفیف · "+money(quote.discount)+"\nارسال · "+money(quote.shipping)+"\n<b>جمع · "+money(quote.total)+"</b>"+
        (quote.gifts.length?"\nهدایا · "+escapeHtml(quote.gifts.map(g=>g.title).join("، ")):"")+
        (quote.requirements.length?"\nبرای تکمیل جشنواره یک گزینه انتخاب کنید.":"")+
        "\nمبلغ و شرایط در سایت دوباره بررسی می‌شود.",
        [...controls,...(nav.length?[nav]:[]),...(s.rewards?.length?[[button(next,"پاک کردن انتخاب هدایا","rwclear")]]:[]),[button(next,"بازگشت به سبد","basket")]]);
    } catch {
      await display("برآورد فعلاً ممکن نیست. روش ارسال و موجودی را بررسی کنید.",
        [[button(s,"تلاش دوباره","quote"),button(s,"بازگشت به سبد","basket")],
          ...(s.rewards?.length?[[button(s,"پاک کردن انتخاب هدایا","rwclear")]]:[])]);
    }
    return;
  }
  if(s.stage==="basket") {
    let text="🛒 <b>سبد انتخابی</b>",total=0;
    const controls:Button[][]=[];
    const page=Math.min(s.basketPage??0,Math.max(0,Math.ceil(s.lines.length/5)-1));
    const products=await getShopProducts(s.lines.map(line=>line.productId));
    const byId=new Map(products.map(p=>[p.id,p]));
    let unavailable=false;
    for(const [i,line] of s.lines.entries()) {
      const p=byId.get(line.productId),v=p?.variants.find(x=>x.id===line.variantId);
      const amount=v?v.price*line.qty:0;
      total+=amount;
      if(!v||!validShopQuantity(line.qty,{priceModel:v.model,available:v.available,minimumOrderQuantity:v.min,maximumOrderQuantity:v.max}))unavailable=true;
      if(i<page*5||i>=page*5+5)continue;
      text+="\n\n"+number.format(i+1)+". <b>"+escapeHtml(cut(p?.title??"کالای ناموجود"))+"</b> × "+number.format(line.qty)+
        (v?"\n"+escapeHtml(formatTelegramVariant(v.summary)||v.sku)+" · "+money(amount):" · ناموجود");
      if(v)controls.push([button(s,"➖","bdec"+i),button(s,number.format(i+1)+" · "+number.format(line.qty),"e"+i),button(s,"➕","binc"+i)]);
      controls.push([button(s,"✏️ ویرایش "+number.format(i+1),"e"+i),button(s,"🗑 حذف "+number.format(i+1),"r"+i)]);
    }
    if(!s.lines.length)text+="\nهنوز کالایی انتخاب نشده است.";
    else text+="\n\n<b>جمع تقریبی سبد · "+money(total)+"</b>"+
      "\nتعداد ردیف‌ها · "+number.format(s.lines.length)+"\nقیمت و موجودی در سایت دوباره بررسی می‌شود."+
      (unavailable?"\n⚠️ موجودی یا مقدار برخی کالاها تغییر کرده است. آن‌ها را ویرایش یا حذف کنید.":"");
    const nav:Button[]=[];
    if(page>0)nav.push(button(s,"‹ قبلی","bprev"));
    if((page+1)*5<s.lines.length)nav.push(button(s,"بعدی ›","bnext"));
    await display(text,[...controls,...(nav.length?[nav]:[]),...(s.lines.length&&!unavailable?[[button(s,"🚚 برآورد ارسال و هدایا","destination")], [button(s,s.mode==="operator"?"🔗 ساخت لینک سفارش":"ادامه در سایت","finish")]]:[]),
      [back,...(s.lines.length?[button(s,"🗑 پاک کردن سبد","clear")]:[])],[button(s,"بستن","close")]]);
  }
}
async function prompt(ctx:Context,s:Session,stage:"search"|"custom") {
  const next=await save(ctx,s,{stage,promptId:undefined});
  if(!next)return;
  const id=await show(ctx,(stage==="search"?"🔎 <b>جست‌وجوی کالا</b>\nنام، شناسه یا بارکد کالا را همین‌جا بنویسید.\nمثال · روغن نارگیل"
    :"🔢 <b>مقدار دلخواه</b>\nتعداد یا مقدار را همین‌جا بنویسید.\nمثال · ۳ یا برای کالای وزنی ۰٫۵"),
    [[button(next,"انصراف و بازگشت","cancel_input")]],s.menuMessageId);
  if(id)await ctx.db.collection<Session>("telegram_shop_sessions").updateOne(
    {_id:next._id,revision:next.revision},{$set:{promptId:id,menuMessageId:id}});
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
  if(next)await render(ctx,next,next.menuMessageId);
}

export async function handleTelegramShop(ctx:Context):Promise<boolean> {
  const {message:msg,callback_query:cb}=ctx.update;
  const data=cb?.data??"";
  const text=msg?.text?.trim()??"";
  const command=text.split(/\s+/)[0].split("@")[0].toLowerCase();
  const startArg=text.split(/\s+/)[1]??"";
  const searchMenu=ctx.privateChat&&ctx.settings.users.includes(ctx.user)&&data==="menu:action:search";
  const catalogSearch=ctx.privateChat&&command==="/search";
  const entry=data==="shop:customer"||data==="shop:operator"||searchMenu||catalogSearch||
    command==="/shop"||command==="/neworder"||
    (command==="/start"&&["shop","neworder"].includes(startArg));
  const match=data.match(/^shop:([a-f0-9]{24}):([a-z0-9]{1,6}):([a-z0-9._]+)$/);
  const isShopCallback=data.startsWith("shop:");
  const cancel=ctx.privateChat&&command==="/cancel";
  const publicStart=ctx.privateChat&&!ctx.settings.users.includes(ctx.user)&&
    ((command==="/start"&&!["shop","neworder"].includes(startArg))||command==="/help"||command==="/menu");
  if(!entry&&!match&&!isShopCallback&&!publicStart&&!cancel&&!(ctx.privateChat&&text&&!text.startsWith("/")))return false;
  if(!await allowOperatorRequest(ctx.db,ctx.chat,ctx.user,new Date(),120,"shop")) {
    if(cb)await telegram(ctx.token,"answerCallbackQuery",{callback_query_id:cb.id,text:"کمی صبر کنید و دوباره تلاش کنید.",show_alert:true});
    return true;
  }
  const answer=async(message?:string)=>{
    if(cb)await telegram(ctx.token,"answerCallbackQuery",{callback_query_id:cb.id,...(message?{text:message,show_alert:true}:{})});
  };
  if(cancel) {
    const pending=await ctx.db.collection<Session>("telegram_shop_sessions").findOne({
      owner:ctx.user,chat:ctx.chat,stage:{$in:["search","custom","destination"]},expiresAt:{$gt:new Date()},
    },{sort:{expiresAt:-1}});
    if(!pending)return false;
    if(pending.mode==="operator"&&!ctx.operator)return true;
    const next=await save(ctx,pending,{stage:pending.stage==="destination"?"basket":pending.productId&&pending.stage==="custom"?"quantity":"products",promptId:undefined});
    if(next)await render(ctx,next,next.menuMessageId);
    return true;
  }
  if(publicStart) {
    const origin=publicShopOrigin(process.env.STORE_PUBLIC_URL);
    await send(ctx,"🌿 <b>فروشگاه طب احمدی</b>\n\n۱. کالا و مدل را انتخاب کنید.\n۲. تعداد را در سبد تنظیم کنید.\n۳. نشانی و پرداخت را در سایت تکمیل کنید.\n\nبرای پیگیری سفارش‌های خود، <code>/connect</code> را بفرستید و سپس <code>/myorders</code> را باز کنید.",
      [[{text:"🛍 شروع خرید",callback_data:"shop:customer",style:"success"}],
       [{text:"📦 سفارش‌های من",callback_data:"customer:menu:orders"},{text:"🔗 اتصال حساب",callback_data:"customer:menu:connect"}],
       [{text:"🎧 پشتیبانی",callback_data:"customer:menu:support"}],
       ...(origin?[[{text:"🏪 مشاهده فروشگاه",url:origin+"/store",style:"primary" as const},
         {text:"📞 پشتیبانی",url:origin+"/page/contact"}]]:[])]);
    return true;
  }
  if(entry) {
    const operator=data==="shop:operator"||command==="/neworder"||(command==="/start"&&startArg==="neworder")||((catalogSearch||searchMenu)&&ctx.operator);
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
    const query=catalogSearch?text.split(/\s+/).slice(1).join(" ").slice(0,80):"";
    await start(ctx,operator?"operator":"customer",query,searchMenu||(catalogSearch&&!query));
    return true;
  }
  if(isShopCallback&&!match){await answer("این گزینه معتبر نیست.");return true;}
  if(match) {
    if(!ctx.privateChat){await answer("این گزینه را در گفت‌وگوی خصوصی باز کنید.");return true;}
    const [,id,revision,action]=match;
    const s=await ctx.db.collection<Session>("telegram_shop_sessions").findOne({
      _id:id,owner:ctx.user,chat:ctx.chat,revision:parseInt(revision,36),expiresAt:{$gt:new Date()},
    });
    if(!s||s.stage==="done"||(s.mode==="operator"&&!ctx.operator)){
      if(cb?.message?.message_id)try {
        await telegram(ctx.token,"editMessageReplyMarkup",{chat_id:ctx.chat,message_id:cb.message.message_id,reply_markup:{inline_keyboard:[]}});
      } catch { /* The message may already be gone. */ }
      await answer("این منو منقضی شده است. دوباره /shop یا /neworder را باز کنید.");return true;
    }
    await answer();
    if(action==="destination"&&s.stage==="basket") {
      const next=await save(ctx,s,{stage:"destination",promptId:undefined});
      if(next) {
        const id=await show(ctx,"📍 <b>برآورد ارسال</b>\nاستان و شهر را با ویرگول بفرستید. نمونه · تهران، تهران",
          [[button(next,"بازگشت به سبد","basket")]],cb?.message?.message_id);
        await ctx.db.collection<Session>("telegram_shop_sessions").updateOne({_id:next._id,revision:next.revision},{$set:{promptId:id,menuMessageId:id}});
      }
      return true;
    }
    if(/^carrier\d+$/.test(action)&&s.stage==="carrier") {
      const carrier=s.ids?.[Number(action.slice(7))];
      if(carrier) {
        const next=await save(ctx,s,{stage:"rewards",carrierId:carrier,rewardPage:0});
        if(next)await render(ctx,next,cb?.message?.message_id);
      }
      return true;
    }
    if(s.stage==="rewards"&&(action==="quote"||action==="rwclear"||action==="rwprev"||action==="rwnext"||
      action==="rwconfirm"||action==="rwcancel"||/^reward\d+$/.test(action))) {
      if(!s.destination||!s.carrierId)return true;
      let patch:Partial<Session>={};
      if(action==="rwcancel")patch={pendingReward:undefined};
      else if(action==="rwclear")patch={rewards:[],rewardPage:0,pendingReward:undefined};
      else if(action==="rwprev"||action==="rwnext")patch={rewardPage:Math.max(0,(s.rewardPage??0)+(action==="rwnext"?1:-1))};
      else if(action.startsWith("reward")||action==="rwconfirm") {
        try {
          const current=await quoteTelegramShop(s.lines,s.destination,s.carrierId,ctx.user,s.mode,s.rewards??[]);
          if(current.context!==s.quoteContext) {
            patch={rewards:[],rewardPage:0,pendingReward:undefined};
          } else {
            const id=action==="rwconfirm"?s.pendingReward?.id:s.rewardIds?.[Number(action.slice(6))];
            if(!id)return true;
            const selected=s.rewards??[], checked=!selected.includes(id);
            const plan=planRewardSelection(current.options,selected,id,checked);
            if(plan.kind==="blocked") {await send(ctx,escapeHtml(plan.message));return true;}
            const conflicts=plan.kind==="confirm"?plan.conflicts:[];
            if(plan.kind==="confirm"&&(action!=="rwconfirm"||
              JSON.stringify(conflicts)!==JSON.stringify(s.pendingReward?.conflicts)))patch={pendingReward:{id,conflicts}};
            else patch={pendingReward:undefined,rewards:checked?[...selected.filter(x=>!conflicts.includes(x)),id]:selected.filter(x=>x!==id)};
          }
        } catch {await send(ctx,"برآورد تغییر کرده است. دوباره تلاش کنید.");return true;}
      }
      const next=await save(ctx,s,patch);
      if(next)await render(ctx,next,cb?.message?.message_id);
      return true;
    }
    if(action==="close") {
      const next=await save(ctx,s,{stage:"paused",promptId:undefined});
      if(next)await show(ctx,"سبد ذخیره شد. برای ادامه، دکمه زیر را بزنید یا /shop را بفرستید.",
        [[button(next,"ادامه خرید","resume")]],cb?.message?.message_id);
      return true;
    }
    if(action==="resume"&&s.stage==="paused") {
      const next=await save(ctx,s,{stage:s.lines.length?"basket":"products",page:0,basketPage:0});
      if(next)await render(ctx,next,cb?.message?.message_id);
      return true;
    }
    if((action==="search"&&s.stage==="products")||action==="custom"&&s.stage==="quantity") {
      await prompt(ctx,s,action==="search"?"search":"custom");return true;
    }
    if(action==="cancel_input"&&(s.stage==="search"||s.stage==="custom")) {
      const next=await save(ctx,s,{stage:s.stage==="search"?"products":"quantity",promptId:undefined});
      if(next)await render(ctx,next,cb?.message?.message_id);
      return true;
    }
    if(action==="photo"&&s.stage==="quantity"&&s.productId) {
      const p=await getShopProduct(s.productId),v=p?.variants.find(x=>x.id===s.variantId);
      if(v?.mediaId)await sendShopPhoto(ctx.db,ctx.token,ctx.chat,v.mediaId,ctx.settings.imageQuality,p!.title.slice(0,200));
      return true;
    }
    if(action==="finish"&&s.stage==="basket"&&s.lines.length) {
      const origin=publicShopOrigin(process.env.STORE_PUBLIC_URL);
      if(!origin){await send(ctx,"نشانی امن فروشگاه تنظیم نشده است. با مدیر فروشگاه تماس بگیرید.");return true;}
      // Claim the revision before issuing a link so repeated taps cannot create duplicates.
      const next=await save(ctx,s,{stage:"done"});
      if(!next)return true;
      let url:string|null;
      try {url=await createShopLink(ctx.db,s.lines,origin,ctx.user,s.mode,
        s.quoteContext&&s.rewards?.length?{context:s.quoteContext,ids:s.rewards}:undefined);}
      catch {
        const restored=await save(ctx,next,{stage:"basket"});
        if(restored)await send(ctx,"ساخت لینک موقتاً ممکن نشد. سبد حفظ شده است؛ دوباره تلاش کنید.",
          [[button(restored,"بازگشت به سبد","basket")]]);
        return true;
      }
      if(!url) {
        const restored=await save(ctx,next,{stage:"basket"});
        if(restored)await render(ctx,restored,cb?.message?.message_id);
        await send(ctx,"موجودی یا محدودیت سفارش تغییر کرده است. سبد حفظ شد؛ موارد را بررسی کنید.");
        return true;
      }
      await ctx.db.collection<ShopDraft>("telegram_shop_drafts").deleteOne({
        _id:s.draftId??s._id,owner:ctx.user,revision:{$lte:next.revision},
      });
      await show(ctx,s.mode==="operator"
        ?"🔗 <b>لینک سفارش آماده شد</b>\nلینک تا ۲۴ ساعت معتبر است. مشتری پس از بازکردن لینک، نشانی و پرداخت را در سایت تکمیل می‌کند.\n\n<code>"+escapeHtml(url)+"</code>"
        :"🛍 <b>سبد آماده است</b>\nبرای بررسی نشانی و پرداخت به سایت بروید. قیمت و موجودی در سایت بررسی می‌شود.",
        [[{text:s.mode==="operator"?"بازکردن سبد":"ورود به سبد و پرداخت",url,style:"success"}],
         ...(s.mode==="operator"?[[{text:"📋 کپی لینک",copy_text:{text:url},style:"primary" as const},
           {text:"↗️ اشتراک لینک",url:"https://t.me/share/url?url="+encodeURIComponent(url)}]]:[]),
         [{text:"شروع دوباره",callback_data:s.mode==="operator"?"shop:operator":"shop:customer"}]],cb?.message?.message_id);
      return true;
    }
    let patch:Partial<Session>|null=null;
    if(action==="browse")patch={stage:"products",page:s.catalogPage??0,editingIndex:undefined};
    else if(action==="variants"&&s.stage==="quantity")patch={stage:"variants",page:s.variantPage??0,editingIndex:undefined};
    else if(action==="basket"||action==="clear_no")patch={stage:"basket",basketPage:s.basketPage??0,editingIndex:undefined};
    else if(action==="clear"&&s.stage==="basket")patch={stage:"clear"};
    else if(action==="clear_yes"&&s.stage==="clear")patch={stage:"basket",lines:[],basketPage:0};
    else if(action==="bprev"&&s.stage==="basket")patch={basketPage:Math.max(0,(s.basketPage??0)-1)};
    else if(action==="bnext"&&s.stage==="basket")patch={basketPage:(s.basketPage??0)+1};
    else if(action==="all")patch={stage:"products",query:"",categoryId:undefined,categoryName:undefined,page:0};
    else if(action==="categories")patch={stage:"categories",categoryPage:0};
    else if(action==="cprev"&&s.stage==="categories")patch={categoryPage:Math.max(0,(s.categoryPage??0)-1)};
    else if(action==="cnext"&&s.stage==="categories")patch={categoryPage:(s.categoryPage??0)+1};
    else if(/^c\d+$/.test(action)&&s.stage==="categories") {
      const id=s.ids?.[Number(action.slice(1))];
      const category=(await shopCategories()).find(c=>c.id===id);
      if(category)patch={stage:"products",categoryId:category.id,categoryName:category.name,query:"",page:0};
    }
    else if(action==="prev"&&s.stage==="products"&&s.page>0)patch={page:s.page-1};
    else if(action==="next"&&s.stage==="products")patch={page:s.page+1};
    else if(action==="vprev"&&s.stage==="variants"&&s.page>0)patch={page:s.page-1};
    else if(action==="vnext"&&s.stage==="variants")patch={page:s.page+1};
    else if(/^p\d+$/.test(action)&&s.stage==="products") {
      const id=s.ids?.[Number(action.slice(1))];
      if(id)patch={stage:"variants",productId:id,catalogPage:s.page,variantPage:0,page:0,editingIndex:undefined};
    } else if(/^v\d+$/.test(action)&&s.stage==="variants") {
      const id=s.ids?.[Number(action.slice(1))];
      if(id)patch={stage:"quantity",variantId:id,variantPage:s.page,draftQty:undefined};
    } else if(["inc","dec","accept"].includes(action)&&s.stage==="quantity") {
      const p=s.productId?await getShopProduct(s.productId):null;
      const v=p?.variants.find(x=>x.id===s.variantId);
      if(!v){await send(ctx,"این مدل دیگر در دسترس نیست.");return true;}
      const qty=clampQty(s.draftQty??v.min??1,v);
      if(action==="accept"){await addQuantity(ctx,s,qty);return true;}
      patch={draftQty:clampQty(qty+(action==="inc"?1:-1)*stepFor(v),v)};
    } else if(/^e\d+$/.test(action)&&s.stage==="basket") {
      const index=Number(action.slice(1)),line=s.lines[index];
      if(line)patch={stage:"quantity",productId:line.productId,variantId:line.variantId,editingIndex:index,draftQty:line.qty};
    } else if(/^b(inc|dec)\d+$/.test(action)&&s.stage==="basket") {
      const index=Number(action.replace(/^b(?:inc|dec)/,"")),line=s.lines[index];
      const p=line?await getShopProduct(line.productId):null,v=p?.variants.find(x=>x.id===line.variantId);
      if(v) {
        const qty=clampQty(line.qty+(action.startsWith("binc")?1:-1)*stepFor(v),v);
        if(validShopQuantity(qty,{priceModel:v.model,available:v.available,minimumOrderQuantity:v.min,maximumOrderQuantity:v.max}))
          patch={lines:s.lines.map((l,i)=>i===index?{...l,qty}:l)};
      }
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
  if(ctx.privateChat&&text&&!text.startsWith("/")) {
    const s=await ctx.db.collection<Session>("telegram_shop_sessions").findOne({
      owner:ctx.user,chat:ctx.chat,...(msg?.reply_to_message?{promptId:msg.reply_to_message.message_id}:{}),
      stage:{$in:["search","custom","destination"]},expiresAt:{$gt:new Date()},
    },{sort:{expiresAt:-1}});
    if(!s)return false;
    if(s.mode==="operator"&&!ctx.operator)return true;
    if(s.stage==="destination") {
      const destination=parseShopDestination(text);
      if(!destination){await send(ctx,"استان و شهر معتبر را مانند تهران، تهران وارد کنید.");return true;}
      const next=await save(ctx,s,{stage:"carrier",destination,carrierId:undefined,rewards:[],quoteContext:undefined,promptId:undefined});
      if(next)await render(ctx,next,next.menuMessageId);
    } else if(s.stage==="search") {
      if(text.length<2||text.length>80){await send(ctx,"نام کالا را بین ۲ تا ۸۰ نویسه وارد کنید.");return true;}
      const next=await save(ctx,s,{stage:"products",query:text,page:0,categoryId:undefined,categoryName:undefined,promptId:undefined});
      if(next)await render(ctx,next,next.menuMessageId);
    } else {
      const p=s.productId?await getShopProduct(s.productId):null;
      const v=p?.variants.find(x=>x.id===s.variantId);
      const qty=v?parseShopQuantity(text,v.model==="per_unit"):null;
      if(qty===null||!v||!validShopQuantity(qty,{priceModel:v.model,available:v.available,minimumOrderQuantity:v.min,maximumOrderQuantity:v.max})){
        await send(ctx,"مقدار معتبر و در محدوده موجودی وارد کنید و دوباره به درخواست پاسخ دهید.");return true;
      }
      const next=await save(ctx,s,{stage:"quantity",draftQty:qty,promptId:undefined});
      if(next)await render(ctx,next,next.menuMessageId);
    }
    return true;
  }
  return false;
}
