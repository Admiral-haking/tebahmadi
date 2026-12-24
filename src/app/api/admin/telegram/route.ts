import { writeTelegramAudit } from "@/telegram/audit";
import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { HttpError, requirePermission } from "@/lib/auth";
import { connectMongoose } from "@/lib/mongoose";
import { encryptToken, getConfig, settingsSchema } from "@/telegram/config";
import { enqueueManual, runTelegram } from "@/telegram/queue";
import { telegram } from "@/telegram/api";
import { actorFromUser, logAudit, requestContext } from "@/observability/audit-log";
import { InvoiceModel } from "@/orders/models/Invoice";
import { commandDefinitions } from "@/telegram/menu";

export const runtime="nodejs";
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
async function admin(req:NextRequest) {
  const user=await requirePermission(req,"accounting:admin");
  if(!user.roles.includes("admin"))throw new HttpError(403,"Forbidden");
  return user;
}
function failure(e:unknown) {
  if(e instanceof z.ZodError) {
    const path=e.issues[0]?.path.map(String).join(".")??"";
    if(path.endsWith("chatId"))return reply({error:"Chat ID مقصد باید یک شناسه عددی معتبر باشد؛ مقصد خالی را حذف کنید یا شناسه گروه/گفت‌وگو را وارد کنید."},400);
    if(path.endsWith("destinations"))return reply({error:"برای فعال‌کردن ربات، دست‌کم یک مقصد با Chat ID معتبر اضافه کنید."},400);
    if(path.endsWith("roles"))return reply({error:"هر کاربری که برایش نقش انتخاب شده باید در فهرست کاربران مجاز هم باشد."},400);
    if(path.endsWith("reportDestination")||path.includes("routes"))return reply({error:"مقصد گزارش یا رویداد معتبر نیست؛ مقصدها را بررسی کنید."},400);
    if(path.endsWith("token"))return reply({error:"قالب توکن ربات معتبر نیست. توکن کامل BotFather را وارد کنید."},400);
    return reply({error:"بعضی از تنظیمات معتبر نیستند. مقصدها، نقش کاربران و گزینه‌های گزارش را بررسی کنید."},400);
  }
  return reply({error:e instanceof HttpError?"دسترسی مجاز نیست":"درخواست انجام نشد. تنظیمات و اتصال را بررسی کنید."},e instanceof HttpError?e.status:400);
}
export async function GET(req:NextRequest) {
  try {
    await admin(req);
    const db=(await connectMongoose()).connection.db!;
    const doc=await db.collection("telegram_settings").findOne({_id:"main" as never});
    const counts=await db.collection("telegram_outbox").aggregate([{$group:{_id:"$state",count:{$sum:1}}}]).toArray();
    const recent=await db.collection("telegram_outbox").find({},{projection:{orderId:1,kind:1,state:1,attempts:1,errorCode:1,createdAt:1}}).sort({createdAt:-1}).limit(50).toArray();
    const metrics=await db.collection("telegram_outbox").aggregate([{$group:{_id:null,attempts:{$sum:"$attempts"},averageMs:{$avg:"$durationMs"},lastSuccess:{$max:"$sentAt"},lastError:{$max:"$errorCode"}}}]).toArray();
    const lock=await db.collection("telegram_locks").findOne({_id:"worker" as never});
    const reports=await db.collection("telegram_reports").find({},{projection:{state:1,period:1,attempts:1,sentAt:1}}).sort({createdAt:-1}).limit(30).toArray();
    const requests=await db.collection("telegram_requests").find({state:"pending"}).sort({createdAt:-1}).limit(50).toArray();
    return reply({requests,reports,circuitUntil:doc?.circuitUntil,metrics:metrics[0]??{},settings:settingsSchema.parse(doc?.settings??{}),tokenConfigured:Boolean(doc?.token),webhookConfigured:Boolean(doc?.webhookSecret),counts,recent,lastRun:lock?.lastRun??doc?.lastRun});
  } catch(e){return failure(e);}
}
const command=z.discriminatedUnion("action",[
  z.strictObject({action:z.literal("save"),settings:settingsSchema,token:z.string().regex(/^\d+:[A-Za-z0-9_-]+$/).optional()}),
  z.strictObject({action:z.literal("test"),destination:z.number().int().nonnegative()}),
  z.strictObject({action:z.literal("webhook")}),
  z.strictObject({action:z.literal("run")}),
  z.strictObject({action:z.literal("health")}),
  z.strictObject({action:z.literal("resolve-request"),id:z.string().regex(/^[a-f0-9]{24}$/),reason:z.string().trim().min(10).max(250)}),
  z.strictObject({action:z.literal("retry-report"),id:z.string().regex(/^(daily|weekly|monthly):\d{4}-\d{2}-\d{2}$/)}),
  z.strictObject({action:z.literal("packing-override"),orderId:z.string().regex(/^[a-f0-9]{24}$/),reason:z.string().trim().min(10).max(250)}),
  z.strictObject({action:z.literal("retry"),id:z.string().regex(/^[a-f0-9]{64}$/)}),
  z.strictObject({action:z.literal("resend"),orderId:z.string().regex(/^[a-f0-9]{24}$/)}),
]);
export async function POST(req:NextRequest) {
  try {
    if(req.headers.get("sec-fetch-site")==="cross-site"||req.headers.get("content-type")?.split(";")[0]!=="application/json")return reply({error:"درخواست نامعتبر"},403);
    const user=await admin(req), cmd=command.parse(await req.json());
    const db=(await connectMongoose()).connection.db!;
    if(cmd.action==="save") {
      const current=await db.collection("telegram_settings").findOne({_id:"main" as never});
      const token=cmd.token?encryptToken(cmd.token):current?.token;
      if(cmd.settings.enabled&&!token)return reply({error:"توکن لازم است"},400);
      await db.collection("telegram_settings").updateOne({_id:"main" as never},{$set:{
        ...(!current?.settings?.enabled&&cmd.settings.enabled?{scanAt:null}:{}),
        ...((!current?.settings?.enabled&&cmd.settings.enabled)||
          JSON.stringify(current?.settings?.reports??[])!==JSON.stringify(cmd.settings.reports)||
          current?.settings?.reportHour!==cmd.settings.reportHour?{reportScanAt:new Date()}:{}),
        settings:cmd.settings,...(token?{token}:{}),
        enabledAt:cmd.settings.enabled?(current?.settings?.enabled?current.enabledAt:new Date()):null,
        updatedAt:new Date(),actor:String(user._id),
      },$setOnInsert:{webhookSecret:randomBytes(32).toString("hex")}},{upsert:true});
    } else if(cmd.action==="retry") {
      await db.collection("telegram_outbox").updateOne({_id:cmd.id as never,state:"dead"},{$set:{state:"ready",attempts:0,nextAt:new Date()}});
    } else if(cmd.action==="resolve-request") {
      const {ObjectId}=await import("mongodb");
      const result=await db.collection("telegram_requests").updateOne({_id:new ObjectId(cmd.id),state:"pending"},
        {$set:{state:"reviewed",reviewedAt:new Date(),reviewedBy:String(user._id),reason:cmd.reason}});
      if(!result.matchedCount)return reply({error:"درخواست یافت نشد"},404);
      await writeTelegramAudit(db,{action:"review_request",requestId:cmd.id,actor:String(user._id),reason:cmd.reason,at:new Date()});
    } else if(cmd.action==="retry-report") {
      await db.collection("telegram_reports").updateOne({_id:cmd.id as never,state:"dead"},{$set:{state:"ready",attempts:0,nextAt:new Date()}});
    } else if(cmd.action==="health") {
      const {token}=await getConfig(db);
      const bot=await telegram<{id:number;username?:string}>(token,"getMe",{});
      const hook=await telegram<{url:string;pending_update_count:number;last_error_date?:number}>(token,"getWebhookInfo",{});
      const expected=(process.env.STORE_PUBLIC_URL??"")+"/api/telegram/webhook";
      return reply({ok:true,bot:bot.username??String(bot.id),webhookMatches:hook.url===expected,pendingUpdates:hook.pending_update_count,lastErrorAt:hook.last_error_date??null});
    } else if(cmd.action==="resend") {
      const {settings}=await getConfig(db);
      if(!settings.enabled||!await InvoiceModel.exists({_id:cmd.orderId}))return reply({error:"سفارش یا ربات فعال یافت نشد"},404);
      await enqueueManual(db,cmd.orderId,"created",settings);
    } else if(cmd.action==="packing-override") {
      const order=await InvoiceModel.findById(cmd.orderId).select("updatedAt").lean();
      if(!order)return reply({error:"سفارش یافت نشد"},404);
      await db.collection("telegram_checklists").updateOne({_id:cmd.orderId as never},{$set:{override:{reason:cmd.reason,actor:String(user._id),at:new Date(),orderVersion:String(order.updatedAt)}}},{upsert:true});
      await writeTelegramAudit(db,{action:"packing_override",orderId:cmd.orderId,actor:String(user._id),reason:cmd.reason,at:new Date()});
    } else if(cmd.action==="run") {
      return reply(await runTelegram(db));
    } else {
      const {settings,token,webhookSecret}=await getConfig(db);
      if(cmd.action==="test") {
        const d=settings.destinations[cmd.destination];
        if(!d)return reply({error:"مقصد یافت نشد"},400);
        await telegram(token,"sendMessage",{chat_id:d.chatId,...(d.topicId?{message_thread_id:d.topicId}:{}),text:"پیام آزمایشی ربات طب احمدی"});
      } else {
        const base=process.env.STORE_PUBLIC_URL??"";
        if(!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(base)||!webhookSecret)return reply({error:"نشانی HTTPS لازم است"},400);
        try {
          await telegram(token,"setWebhook",{url:base+"/api/telegram/webhook",secret_token:webhookSecret,allowed_updates:["message","callback_query"]});
        } catch {
          await logAudit({action:"update",entity:"telegram",actor:actorFromUser(user),...requestContext(req),metadata:{operation:cmd.action,webhookConfigured:false}});
          return reply({ok:false,webhookConfigured:false,commandsConfigured:false,error:"وب‌هوک ثبت نشد. نشانی HTTPS و اتصال ربات را بررسی و دوباره تلاش کنید."},502);
        }
        const commands=commandDefinitions.map(({command,description})=>({command,description}));
        const commandResults=await Promise.allSettled([
          telegram(token,"setMyCommands",{commands,scope:{type:"all_private_chats"}}),
          telegram(token,"setMyCommands",{commands,scope:{type:"all_group_chats"}}),
        ]);
        const commandsConfigured=commandResults.every(result=>result.status==="fulfilled");
        await logAudit({action:"update",entity:"telegram",actor:actorFromUser(user),...requestContext(req),metadata:{operation:cmd.action,webhookConfigured:true,commandsConfigured}});
        if(!commandsConfigured)return reply({ok:false,webhookConfigured:true,commandsConfigured:false,error:"وب‌هوک فعال است، اما همگام‌سازی منوی فرمان‌ها کامل نشد. ثبت وب‌هوک را دوباره اجرا کنید."},502);
        return reply({ok:true,webhookConfigured:true,commandsConfigured:true});
      }
    }
    await logAudit({action:"update",entity:"telegram",actor:actorFromUser(user),...requestContext(req),metadata:{operation:cmd.action}});
    return reply({ok:true});
  } catch(e){return failure(e);}
}
