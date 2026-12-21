import { randomBytes, randomUUID } from "node:crypto";
import type { Db } from "mongodb";
import { z } from "zod";
import { InvoiceModel } from "@/orders/models/Invoice";
import ProductModel from "@/catalog/models/Product";
import { updateInvoiceProgress } from "@/orders/services/invoiceService";
import { getConfig } from "./config";
import { enqueueManual } from "./queue";
import { documentKinds, type DocumentKind } from "./documents";
import { recordFulfillment } from "./fulfillment";
import { allowOperatorRequest } from "./limits";
import { writeTelegramAudit } from "./audit";
import { buildReport } from "./reports";
import { checklistLabels, checklistHash } from "./checklist";
import { telegram } from "./api";
import { escapeHtml, renderOrder, type Order } from "./order";

const updateSchema=z.object({
  message:z.object({chat:z.object({id:z.number()}),message_thread_id:z.number().optional(),from:z.object({id:z.number()}).optional(),text:z.string().optional()}).optional(),
  callback_query:z.object({id:z.string(),from:z.object({id:z.number()}),message:z.object({chat:z.object({id:z.number()}),message_thread_id:z.number().optional()}).optional(),data:z.string().optional()}).optional(),
});
export async function handleUpdate(db:Db,input:unknown) {
  const update=updateSchema.parse(input);
  const {settings,token}=await getConfig(db);
  const msg=update.message, cb=update.callback_query;
  const chat=String(msg?.chat.id??cb?.message?.chat.id??"");
  const user=String(msg?.from?.id??cb?.from.id??"");
  const topic=msg?.message_thread_id??cb?.message?.message_thread_id;
  if(!settings.enabled||!settings.destinations.some(d=>d.chatId===chat&&(d.topicId??undefined)===topic)||!settings.users.includes(user))return;
  if(!await allowOperatorRequest(db,chat,user))return;
  const target={chat_id:chat,...(topic?{message_thread_id:topic}:{})};
  const role=settings.roles?.[user]??"viewer";
  const canPack=role==="packer"||role==="operator", canOperate=role==="operator";
  // Telegram may redeliver updates. Callback tokens are consumed atomically.
  if(cb) {
    if(/^doc:[a-f0-9]{32}$/.test(cb.data??"")) {
      const action=await db.collection("telegram_callbacks").findOneAndDelete({_id:cb.data!.slice(4) as never,chat,topicId:topic??null,operator:user,expiresAt:{$gt:new Date()}});
      if(!action)return;
      const kind=String(action.action).replace(/^doc_/,"") as DocumentKind;
      const index=settings.destinations.findIndex(d=>d.chatId===chat&&(d.topicId??undefined)===cb.message?.message_thread_id);
      if(index<0||!documentKinds.includes(kind))return;
      await enqueueManual(db,String(action.orderId),"created",settings,index,false,kind);
      await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"سند در صف ارسال است"});return;
    }
    if(/^confirm:[a-f0-9]{32}$/.test(cb.data??"")) {
      const action=await db.collection("telegram_callbacks").findOneAndDelete({_id:cb.data!.slice(8) as never,chat,topicId:topic??null,operator:user,expiresAt:{$gt:new Date()}});
      if(!action||!canOperate)return;
      const kinds:Record<string,string>={cancel_request:"cancellation_requested",return_request:"return_requested",issue:"processing_error"};
      const kind=kinds[action.action];
      if(!kind)return;
      await db.collection("telegram_requests").insertOne({orderId:action.orderId,kind,actor:user,chat,state:"pending",createdAt:new Date()});
      await InvoiceModel.updateOne({_id:action.orderId},{$push:{telegramEvents:{id:randomUUID(),kind,at:new Date()}}});
      await writeTelegramAudit(db,{action:kind,orderId:action.orderId,user,chat,at:new Date()});
      await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"درخواست ثبت شد"});return;
    }
    if(/^act:[a-f0-9]{32}$/.test(cb.data??"")) {
      const action=await db.collection("telegram_callbacks").findOneAndDelete({_id:cb.data!.slice(4) as never,chat,topicId:topic??null,expiresAt:{$gt:new Date()}});
      if(!action)return;
      const order=await InvoiceModel.findById(action.orderId).lean();
      if(!order)return;
      if(action.action==="documents") {
        const labels:Record<DocumentKind,string>={invoice:"فاکتور PDF",invoice_image:"تصویر فاکتور",warehouse:"فهرست انبار",packing:"فهرست بسته‌بندی",receipt:"خلاصه پرداخت",financial:"خلاصه مالی"};
        const rows:Array<Array<{text:string;callback_data:string}>>=[];
        for(const kind of documentKinds) {
          if(!settings.fields.financial&&["invoice","invoice_image","receipt","financial"].includes(kind))continue;
          const nonce=randomBytes(16).toString("hex");
          await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,operator:user,orderId:order._id,action:"doc_"+kind,expiresAt:new Date(Date.now()+300000)});
          rows.push([{text:labels[kind],callback_data:"doc:"+nonce}]);
        }
        await telegram(token,"sendMessage",{...target,text:"نوع سند را انتخاب کنید",reply_markup:{inline_keyboard:rows}});
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});return;
      }
      if(["cancel_request","return_request","issue"].includes(action.action)) {
        if(!canOperate)return;
        const nonce=randomBytes(16).toString("hex");
        await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,operator:user,orderId:order._id,action:action.action,expiresAt:new Date(Date.now()+300000)});
        await telegram(token,"sendMessage",{...target,text:"ثبت این درخواست را تأیید می‌کنید؟",reply_markup:{inline_keyboard:[[{text:"تأیید ثبت درخواست",callback_data:"confirm:"+nonce}]]}});
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});return;
      }
      if(action.action==="packing"||action.action==="packed") {
        if(!canPack)return;
        const ok=await recordFulfillment(String(order._id),action.action,"telegram:"+user);
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:ok?"ثبت شد":"عملیات مجاز نیست یا چک‌لیست کامل نیست"});return;
      }
      if(action.action==="confirm_order") {
        if(!canOperate)return;
        const ok=await recordFulfillment(String(order._id),"confirmed","telegram:"+user);
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:ok?"تأیید شد":"تأیید مجاز نیست"});return;
      }
      if(action.action==="tracking") {
        await telegram(token,"sendMessage",{...target,text:"برای ثبت ارسال از دستور /track NUMBER CODE استفاده کنید. شماره سفارش: "+String(order.number)});
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});return;
      }
      if(action.action==="prepare") {
        if(!canPack)return;
        if(String(order.updatedAt)!==action.version) {
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"سفارش تغییر کرده است"});return;
        }
        const result=await updateInvoiceProgress(String(order._id),"in-progress");
        await writeTelegramAudit(db,{action:"prepare",orderId:order._id,user,chat,ok:result.ok,at:new Date()});
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:result.ok?"ثبت شد":"عملیات مجاز نیست"});return;
      }
      if(action.action==="details") {
        const text=renderOrder(order as unknown as Order,"",undefined,settings);
        await telegram(token,"sendMessage",{...target,text:text.length<=3900?text:renderOrder({...order,lines:[],campaignSnapshot:undefined} as unknown as Order,"",undefined,settings),parse_mode:"HTML"});
      } else if(action.action==="gifts") {
        if(!settings.fields.campaign)return;
        const gifts=(order.campaignSnapshot?.gifts??[]) as Array<{title?:string;sku?:string}>;
        await telegram(token,"sendMessage",{...target,text:gifts.map(g=>String(g.title??"")+" | "+String(g.sku??"")).join("\n")||"هدیه ثبت نشده"});
      } else if(action.action==="images") {
        const index=settings.destinations.findIndex(d=>d.chatId===chat&&(d.topicId??undefined)===cb.message?.message_thread_id);
        if(index<0)return;
        await enqueueManual(db,String(order._id),"created",settings,index,true);
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"در صف ارسال تصاویر ثبت شد"});return;
      }
      await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});
      return;
    }
    if(!canPack||!/^pack:[a-f0-9]{32}$/.test(cb.data??""))return;
    const action=await db.collection("telegram_callbacks").findOneAndDelete({
      _id:cb.data!.slice(5) as never,chat,topicId:topic??null,expiresAt:{$gt:new Date()},
    });
    if(!action)return;
    const order=await InvoiceModel.findById(action.orderId).lean();
    if(!order||checklistHash(checklistLabels(order as unknown as Order))!==action.labelsHash)return;
    await db.collection("telegram_checklists").updateOne({_id:String(action.orderId) as never,labelsHash:action.labelsHash},{
      $set:{["items."+action.index]:{done:true,user,at:new Date()},updatedAt:new Date()},
    },{upsert:true});
    await writeTelegramAudit(db,{action:"check",orderId:action.orderId,index:action.index,user,chat,at:new Date()});
    await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"ثبت شد"});
    return;
  }
  if(!msg?.text)return;
  const [command,...args]=msg.text.trim().split(/\s+/);
  const cmd=command.split("@")[0].toLowerCase(), query=args.join(" ").slice(0,100);
  if((["/pack","/packed","/track","/check"].includes(cmd)&&!canPack)||(["/issue","/note","/assign"].includes(cmd)&&!canOperate))return;
  const send=(text:string,extra:Record<string,unknown>={})=>telegram(token,"sendMessage",{...target,text,parse_mode:"HTML",disable_web_page_preview:true,...extra});
  if(cmd==="/start"||cmd==="/help") {
    await send("ربات مدیریت طب احمدی\n/orders /order /pending /paid /packing /shipped /stats /report /status /search /settings /check /confirm /pack /packed /track /issue /note /assign");
    return;
  }
  if(cmd==="/track"&&args.length===2&&/^[a-zA-Z0-9-]{4,80}$/.test(args[1])) {
    const order=await InvoiceModel.findOne({number:args[0]}).select("_id").lean();
    if(!order){await send("سفارش یافت نشد");return;}
    const result=await updateInvoiceProgress(String(order._id),"packaged-posted",{trackingCode:args[1]});
    await writeTelegramAudit(db,{action:"tracking",orderId:order._id,user,chat,ok:result.ok,at:new Date()});
    await send(result.ok?"رهگیری ثبت شد":"ثبت رهگیری مجاز نیست");return;
  }
  if(cmd==="/confirm"&&query&&canOperate) {
    const order=await InvoiceModel.findOne({number:query}).select("_id").lean();
    const ok=order?await recordFulfillment(String(order._id),"confirmed","telegram:"+user):false;
    await send(ok?"تأیید شد":"تأیید مجاز نیست");return;
  }
  if((cmd==="/pack"||cmd==="/packed")&&query) {
    const order=await InvoiceModel.findOne({number:query}).lean();
    if(!order||order.status!=="paid"){await send("سفارش مجاز یافت نشد");return;}
    const kind=cmd==="/pack"?"packing":"packed";
    const ok=await recordFulfillment(String(order._id),kind,"telegram:"+user);
    await writeTelegramAudit(db,{action:kind,orderId:order._id,user,chat,changed:ok,at:new Date()});
    await send(ok?"ثبت شد":"قبلاً ثبت شده یا سفارش تغییر کرده است");return;
  }
  if(cmd==="/issue"&&args.length) {
    const order=await InvoiceModel.findOne({number:args[0]}).select("_id").lean();
    if(!order)return;
    await InvoiceModel.updateOne({_id:order._id},{$push:{telegramEvents:{id:randomUUID(),kind:"processing_error",at:new Date()}}});
    await writeTelegramAudit(db,{action:"issue",orderId:order._id,user,chat,note:args.slice(1).join(" ").slice(0,250),at:new Date()});
    await send("گزارش مشکل ثبت شد");return;
  }
  if(cmd==="/note"&&args.length>1) {
    const order=await InvoiceModel.findOne({number:args[0]}).select("_id").lean();
    if(!order)return;
    await writeTelegramAudit(db,{action:"note",orderId:order._id,user,chat,note:args.slice(1).join(" ").slice(0,250),at:new Date()});
    await send("یادداشت داخلی ثبت شد");return;
  }
  if(cmd==="/assign"&&args.length===2&&settings.users.includes(args[1])) {
    const order=await InvoiceModel.findOne({number:args[0]}).select("_id").lean();
    if(!order)return;
    await db.collection("telegram_assignments").updateOne({_id:String(order._id) as never},{$set:{user:args[1],assignedBy:user,at:new Date()}},{upsert:true});
    await writeTelegramAudit(db,{action:"assign",orderId:order._id,user,assignee:args[1],chat,at:new Date()});
    await send("مسئول سفارش ثبت شد");return;
  }
  if(cmd==="/status"||cmd==="/settings") {
    await send("اتصال فعال است. تنظیمات از پنل مدیریت انجام می‌شود.");return;
  }
  if(cmd==="/stats"||cmd==="/report") {
    const start=new Date(Date.now()-86400000);
    await send(await buildReport(start,new Date(),settings.reportFields));
    return;
  }
  if(cmd==="/order"&&query) {
    const order=await InvoiceModel.findOne({number:query}).lean();
    await send(order?renderOrder(order as unknown as Order,"",undefined,settings):"سفارش یافت نشد");return;
  }
  if(cmd==="/search"&&query) {
    const escaped=query.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
    const products=await ProductModel.find({title:{$regex:escaped,$options:"i"}}).select("title slug").limit(10).lean();
    await send(products.map(p=>escapeHtml(p.title)+" | "+escapeHtml(p.slug)).join("\n")||"یافت نشد");return;
  }
  const filters:Record<string,object>={"/orders":{},"/pending":{status:"pending"},"/paid":{status:"paid"},"/packing":{"progress.current":"in-progress"},"/shipped":{"progress.current":"packaged-posted"}};
  if(Object.hasOwn(filters,cmd)) {
    const orders=await InvoiceModel.find(filters[cmd]).sort({createdAt:-1}).limit(10).select("number status").lean();
    await send(orders.map(o=>escapeHtml(o.number)+" | "+escapeHtml(o.status)).join("\n")||"سفارشی یافت نشد");
  }
}
