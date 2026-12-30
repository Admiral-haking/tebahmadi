import type { Db, Document } from "mongodb";
import { randomBytes } from "node:crypto";
import { InvoiceModel } from "@/orders/models/Invoice";
import ProductModel from "@/catalog/models/Product";
import { telegram, TelegramError } from "./api";
import { sendWithReceipt } from "./delivery-receipt";
import { telegramPhotoBuffer } from "./photo";
import { orderPhotoIds } from "./notification-policy";
import { escapeHtml, eventLabels, telegramLineVariant, renderOrderSummary, type Order, type EventKind } from "./order";
import type { Settings } from "./config";
import { documentKinds, makeDocument, makeInvoiceImages, type DocumentKind } from "./documents";
import { boundedTelegramLines } from "./order-presentation";
import { tapinOperationalStatus } from "@/services/tapin/operational-status";
import { tapinStatusLabel } from "@/services/tapin/statuses";
import { isUrgentNotification } from "./delivery-policy";

type Message={message_id:number;photo?:Array<{file_id:string}>};
async function mediaItems(o:Order, gallery:boolean, financial:boolean, campaign:boolean) {
  const items:Array<{id:string;caption:string}>=[];
  const lines=[...(o.lines??[]).map(l=>({...l,gift:false})),...(campaign?(o.campaignSnapshot?.gifts??[]):[]).map(g=>({...g,gift:true}))];
  for(const l of lines) {
    const p=l.productId?await ProductModel.findById(l.productId).select("variants").lean():null;
    const variant=p?.variants.find(v=>String(v._id)===String(l.variantId));
    const snapshot=(l as {mediaId?:unknown}).mediaId;
    const ids=orderPhotoIds((variant?.mediaIds??[]).map(String),snapshot?String(snapshot):undefined,gallery);
    for(const id of ids) {
      if(items.some(i=>i.id===id))continue;
      const line=l as {title?:string;qty?:number;variantSummary?:string;unitPriceEffective?:number;retail?:number};
      items.push({id,caption:[l.gift?"🎁 هدیه":"📦 محصول",line.title,"تعداد: "+(line.qty??1),telegramLineVariant(line),financial?"قیمت: "+(line.unitPriceEffective??line.retail??""):""].filter(Boolean).join(" | ").slice(0,900)});
    }
  }
  return items;
}
export async function deliver(db:Db,token:string,settings:Settings,job:Document) {
  const raw=await InvoiceModel.findById(job.orderId).lean();
  if(!raw)throw new TelegramError(404);
  const o=raw as unknown as Order;
  if(o.campaignSnapshot?.pool) {
    const ledger=await db.collection("campaign_ledger").findOne({pool:o.campaignSnapshot.pool,order:String(raw._id)},{projection:{status:1}});
    if(ledger?.status)o.campaignSnapshot.ledgerStatus=String(ledger.status);
  }
  const kind=job.kind as EventKind;
  const target={chat_id:job.chatId,...(job.topicId?{message_thread_id:job.topicId}:{})};
  const states=db.collection("telegram_messages");
  const stateId=String(job.orderId)+":"+String(job.chatId)+":"+String(job.topicId??"");
  const state=await states.findOne({_id:stateId as never});
  if(job.documentKind&&documentKinds.includes(job.documentKind as DocumentKind)) {
    const kind=job.documentKind as DocumentKind;
    if(!settings.fields.financial&&["invoice","invoice_image","receipt","financial"].includes(kind))throw new TelegramError(403);
    if(kind==="invoice_image") {
      const pages=await makeInvoiceImages(o);
      for(let index=Number(job.documentPage??0);index<pages.length;index++) {
        const form=new FormData();
        for(const [k,v] of Object.entries(target))form.set(k,String(v));
        form.set("photo",new Blob([new Uint8Array(pages[index])],{type:"image/jpeg"}),"invoice-"+(index+1)+".jpg");
        if(state?.messageId)form.set("reply_parameters",JSON.stringify({message_id:state.messageId,allow_sending_without_reply:true}));
        await sendWithReceipt<Message>(db,job._id,"document_"+index,token,"sendPhoto",form);
        await db.collection("telegram_outbox").updateOne({_id:job._id},{$set:{documentPage:index+1}});
      }
      return;
    }
    const buffer=await makeDocument(settings.fields.campaign?o:{...o,campaignSnapshot:undefined},kind);
    const form=new FormData();
    for(const [k,v] of Object.entries(target))form.set(k,String(v));
    form.set("document",new Blob([new Uint8Array(buffer)],{type:"application/pdf"}),kind+".pdf");
    if(state?.messageId)form.set("reply_parameters",JSON.stringify({message_id:state.messageId,allow_sending_without_reply:true}));
    await sendWithReceipt<Message>(db,job._id,"document",token,"sendDocument",form);
    return;
  }
  let main=state?.messageId as number|undefined;
  if(!job.imagesOnly) {
  const base=(process.env.STORE_PUBLIC_URL??"").replace(/\/$/,"");
  const safeBase=/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(base)?base:"";
  const previous=await InvoiceModel.countDocuments({userId:raw.userId,createdAt:{$lt:raw.createdAt},status:"paid"});
  const coalescedKinds=(job.coalescedKinds as EventKind[]|undefined)??[];
  const kinds=[kind,...coalescedKinds];
  const summary=renderOrderSummary(o,settings,(Number(job.chatId)>0&&settings.users.includes(String(job.chatId)))||settings.destinations.some(d=>d.chatId===String(job.chatId)&&(d.topicId??null)===(job.topicId??null)&&d.showCustomerDetails===true),Number(job.chatId)<0&&!settings.destinations.some(d=>d.chatId===String(job.chatId)&&(d.topicId??null)===(job.topicId??null)&&d.showCustomerDetails===true),kinds)+(previous&&settings.fields.customer&&Number(job.chatId)>0?"\nسفارش‌های قبلی · "+new Intl.NumberFormat("fa-IR").format(previous):"");
  const text=boundedTelegramLines(summary.split("\n"));
  const keyboard:Array<Array<Record<string,string>>>=[];
  if(safeBase)keyboard.push([{text:"🌐 مشاهده سفارش",url:safeBase+"/admin/orders/"+String(raw._id)}]);
  if(o.number) {
    const actions:Array<[string,string]>=[["📋 جزئیات","details"]];
    if(o.tapinShipment)actions.push(["🚚 مرسوله تاپین","shipment_view"]);
    if(o.status==="paid")actions.push(["📦 آماده‌سازی","prepare"]);
    actions.push(["🧾 اسناد","documents"]);
    if(o.campaignSnapshot?.gifts?.length&&settings.fields.campaign)actions.push(["🎁 هدایا","gifts"]);
    for(let i=0;i<actions.length;i+=2) {
      const row:Array<Record<string,string>>=[];
      for(const [label,action] of actions.slice(i,i+2)) {
        const nonce=randomBytes(16).toString("hex");
        await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat:String(job.chatId),topicId:job.topicId??null,orderId:raw._id,action,version:String(raw.updatedAt),expiresAt:new Date(Date.now()+86400000)});
        row.push({text:label,callback_data:"act:"+nonce});
      }
      keyboard.push(row);
    }
  }
  const reply_markup={inline_keyboard:keyboard};
  if(main) {
    try { await telegram(token,"editMessageText",{chat_id:job.chatId,message_id:main,text,parse_mode:"HTML",disable_web_page_preview:true,reply_markup}); }
    catch(e) {
      if(e instanceof TelegramError&&e.code===400) {
        // Telegram also returns 400 for unchanged text. Detect it separately in the client.
        if(e.unchanged) { /* Message already matches. */ } else {
        const sent=await sendWithReceipt<Message>(db,job._id,"summary_replacement",token,"sendMessage",{...target,text,parse_mode:"HTML",reply_markup});
        main=sent.message_id;
        }
      } else throw e;
    }
  } else {
    const sent=await sendWithReceipt<Message>(db,job._id,"summary",token,"sendMessage",{...target,text,parse_mode:"HTML",reply_markup});
    main=sent.message_id;
  }
  await states.updateOne({_id:stateId as never},{$set:{messageId:main,updatedAt:new Date()}},{upsert:true});
  if(kind!=="created"&&!job.replySent&&isUrgentNotification(kind)) {
    const incidentLabels:Record<string,string>={packing_stalled:"بسته‌بندی سفارش بیش از یک روز معطل مانده",paid_unprepared:"سفارش پرداخت‌شده بیش از یک روز آماده نشده",missing_tracking:"سفارش ارسال‌شده کد رهگیری ندارد",status_mismatch:"وضعیت سایت با وضعیت پستی متفاوت است",tapin_failure:"همگام‌سازی تاپین با خطا روبه‌رو شده",unknown_tapin_status:"وضعیت تاپین نیاز به بررسی دارد",
      invoice_amount_mismatch:"مبلغ سفارش با تراکنش متفاوت است",zibal_amount_missing:"مبلغ تأییدشده زیبال دریافت نشد",zibal_amount_mismatch:"مغایرت مبلغ زیبال",
      snapppay_amount_mismatch:"مغایرت مبلغ اسنپ‌پی",digipay_amount_mismatch:"مغایرت مبلغ دیجی‌پی",bajetpay_amount_mismatch:"مغایرت مبلغ باجت‌پی",
      payment_order_review:"پرداخت تأیید شده ولی ثبت سفارش نیازمند بررسی است",
      payment_request_unknown:"نتیجه درخواست پرداخت مشخص نیست. درگاه را پیش از تلاش مجدد بررسی کنید"};
    const postal=o.tapinShipment?tapinOperationalStatus(o.tapinShipment.status,o.tapinShipment.statusHistory??[]):null;
    const labels=[...new Set(kinds.map(k=>eventLabels[k]??k))].map(escapeHtml).join(" · ");
    await sendWithReceipt<Message>(db,job._id,"reply",token,"sendMessage",{...target,...((main)?{reply_parameters:{message_id:main,allow_sending_without_reply:true}}:{}),text:labels+(typeof job.reason==="string"&&incidentLabels[job.reason]?" · "+incidentLabels[job.reason]:"")+(kind==="shipment_exception"&&postal!==null?" · "+escapeHtml(tapinStatusLabel(postal)):"")+(settings.fields.financial&&typeof job.amount==="number"?(kind==="payment_partial"?" | هزینه ارسال هنگام تحویل: ":" | ")+new Intl.NumberFormat("fa-IR").format(job.amount)+" تومان":""),parse_mode:"HTML"});
    await db.collection("telegram_outbox").updateOne({_id:job._id},{$set:{replySent:true}});
  }
  }
  if(Number(job.chatId)<0&&!settings.destinations.some(d=>d.chatId===String(job.chatId)&&
    (d.topicId??null)===(job.topicId??null)&&d.showCustomerDetails===true))return;
  if((!settings.images&&!job.imagesOnly)||kind!=="created")return;
  const items=await mediaItems(o,Boolean(job.imagesOnly&&job.gallery&&settings.gallery),settings.fields.financial,settings.fields.campaign);
  const completed=new Set<number>([...((job.sentImages as number[]|undefined)??[]),...((job.skippedImages as number[]|undefined)??[])]);
  if(items.length>1) {
    for(let offset=0;offset<items.length;offset+=10) {
      const group=items.slice(offset,offset+10).map((item,i)=>({item,index:offset+i})).filter(x=>!completed.has(x.index));
      if(group.length<2)continue;
      const form=new FormData();
      for(const [k,v] of Object.entries(target))form.set(k,String(v));
      if(main)form.set("reply_parameters",JSON.stringify({message_id:main,allow_sending_without_reply:true}));
      const media:Array<{type:"photo";media:string;caption:string}>=[];
      let usable=true;
      for(const [i,{item}] of group.entries()) {
        const cacheId=token.split(":")[0]+":"+settings.imageQuality+":"+item.id;
        const cached=await db.collection("telegram_file_cache").findOne({_id:cacheId as never});
        if(cached?.fileId)media.push({type:"photo",media:String(cached.fileId),caption:item.caption});
        else {
          const buffer=await telegramPhotoBuffer(item.id,settings.imageQuality).catch(()=>null);
          if(!buffer){usable=false;break;}
          const name="photo"+i;
          form.set(name,new Blob([new Uint8Array(buffer)],{type:"image/jpeg"}),name+".jpg");
          media.push({type:"photo",media:"attach://"+name,caption:item.caption});
        }
      }
      if(!usable)continue;
      form.set("media",JSON.stringify(media));
      let messages:Message[];
      try {messages=await sendWithReceipt<Message[]>(db,job._id,"album_"+offset,token,"sendMediaGroup",form);}
      catch(e){if(e instanceof TelegramError&&e.code===400)continue;throw e;}
      for(const [i,message] of messages.entries()) {
        const {item,index}=group[i];
        const fileId=message.photo?.at(-1)?.file_id;
        if(fileId)await db.collection("telegram_file_cache").updateOne({_id:(token.split(":")[0]+":"+settings.imageQuality+":"+item.id) as never},{$set:{fileId,updatedAt:new Date()}},{upsert:true});
        completed.add(index);
      }
      await db.collection("telegram_outbox").updateOne({_id:job._id},{$addToSet:{sentImages:{$each:group.map(x=>x.index)}}});
    }
  }
  for(const [index,item] of items.entries()) {
    if(completed.has(index))continue;
    const cache=db.collection("telegram_file_cache");
    const cacheId=token.split(":")[0]+":"+settings.imageQuality+":"+item.id;
    const cached=await cache.findOne({_id:cacheId as never});
    let sent:Message|undefined;
    try {
      if(cached?.fileId) {
        try {sent=await sendWithReceipt<Message>(db,job._id,"photo_"+index,token,"sendPhoto",{...target,photo:cached.fileId,caption:item.caption,...((main)?{reply_parameters:{message_id:main,allow_sending_without_reply:true}}:{})});}
        catch(e){if(!(e instanceof TelegramError)||e.code!==400)throw e;}
      }
      if(!sent) {
        const buffer=await telegramPhotoBuffer(item.id,settings.imageQuality).catch(()=>null);
        if(buffer) {
          const form=new FormData();
          for(const [k,v] of Object.entries(target))form.set(k,String(v));
          if(main)form.set("reply_parameters",JSON.stringify({message_id:main,allow_sending_without_reply:true}));
          form.set("caption",item.caption);
          form.set("photo",new Blob([new Uint8Array(buffer)],{type:"image/jpeg"}),"product.jpg");
          sent=await sendWithReceipt<Message>(db,job._id,"photo_"+index,token,"sendPhoto",form);
        }
      }
      const fileId=sent?.photo?.at(-1)?.file_id;
      if(fileId)await cache.updateOne({_id:cacheId as never},{$set:{fileId,updatedAt:new Date()}},{upsert:true});
    } catch(e) {
      if(!(e instanceof TelegramError)||e.code!==400)throw e;
    }
    // The order summary already contains the item. Missing or invalid photos
    // must not turn into repeated text replies.
    if(!sent) {
      await db.collection("telegram_outbox").updateOne({_id:job._id},{$addToSet:{skippedImages:index}});
      continue;
    }
    await db.collection("telegram_outbox").updateOne({_id:job._id},{$addToSet:{sentImages:index}});
    await new Promise(resolve=>setTimeout(resolve,1100));
  }
}
