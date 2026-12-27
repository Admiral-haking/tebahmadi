import { randomBytes, randomUUID } from "node:crypto";
import type { Db } from "mongodb";
import { z } from "zod";
import { normalizeDigits } from "@/lib/format";
import { normalizeIranMobile } from "@/utils/iran-mobile";
import { publicShopOrigin } from "./shop-domain";
import { InvoiceModel } from "@/orders/models/Invoice";
import ProductModel from "@/catalog/models/Product";
import { updateInvoiceProgress } from "@/orders/services/invoiceService";
import { getConfig } from "./config";
import { enqueueManual, enqueuePrivateAttachment } from "./queue";
import { documentKinds, type DocumentKind } from "./documents";
import { recordFulfillment } from "./fulfillment";
import { allowGroupRequest, allowOperatorRequest } from "./limits";
import { writeTelegramAudit } from "./audit";
import { buildReport } from "./reports";
import { checklistLabels, checklistHash } from "./checklist";
import { telegram } from "./api";
import { handleTelegramShop } from "./shop-bot";
import { escapeHtml, formatTelegramVariant, renderOrderSummary, type Order } from "./order";
import { normalizeTelegramQuery, shipmentSearchFilter, shipmentView } from "./shipment-view";
import { menuGuides, menuPageLabels, menuKeyboard, parseMenuCallback, type MenuPage, type OrderListFilter, type TelegramRole } from "./menu";
import { boundedTelegramLines, orderItemsPage } from "./order-presentation";
import { renderTelegramOrderHistory } from "./order-history";
import { groupAllowsOperations, isGroupMutation } from "./group-policy";
import { parseTelegramCommand } from "./commands";
import { readNavigation, saveNavigation } from "./navigation";
import { packingEvidenceSummary, type PackingEvidence } from './packing-evidence';
import { savePackingEvidence, savePackageWeight } from './packing-records';

const botNames = new Map<string, { name: string; until: number }>();
async function addressedToBot(token: string, mention?: string) {
  if (!mention) return true;
  const cached = botNames.get(token);
  if (cached && cached.until > Date.now()) return cached.name === mention;
  const me = await telegram<{ username?: string }>(token, "getMe", {});
  if (!me.username) return false;
  const name = me.username.toLowerCase();
  botNames.set(token, { name, until: Date.now() + 300000 });
  return name === mention;
}

const updateSchema=z.object({
  message:z.object({chat:z.object({id:z.number(),type:z.enum(["private","group","supergroup","channel"]).optional()}),message_id:z.number().optional(),message_thread_id:z.number().optional(),from:z.object({id:z.number(),first_name:z.string().optional(),last_name:z.string().optional()}).optional(),text:z.string().optional(),reply_to_message:z.object({message_id:z.number()}).optional()}).optional(),
  callback_query:z.object({id:z.string(),from:z.object({id:z.number(),first_name:z.string().optional(),last_name:z.string().optional()}),message:z.object({chat:z.object({id:z.number(),type:z.enum(["private","group","supergroup","channel"]).optional()}),message_id:z.number().optional(),message_thread_id:z.number().optional()}).optional(),data:z.string().optional()}).optional(),
});
type InputKind="find"|"shipment"|"order"|"search"|"check"|"prepare"|"pack"|"packed"|"track"|"confirm"|"issue"|"note"|"assign";
type InputContext={orderId?:unknown;orderNumber?:string;shipmentList?:boolean};
type TelegramMessage={message_id:number};
async function clearExpiredPrompt(token:string,chat:string,messageId:number|undefined,privateChat:boolean) {
  if(!privateChat||!messageId)return;
  // Only used for single-use prompts. Shared group keyboards remain usable by other operators.
  try {await telegram(token,"editMessageReplyMarkup",{chat_id:chat,message_id:messageId,reply_markup:{inline_keyboard:[]}});}
  catch { /* An old or already removed message needs no further action. */ }
}
const inputPrompts:Record<InputKind,{text:string;example:string}>={
  find:{text:"شماره سفارش، نام مشتری، تلفن، کالا، SKU یا بارکد را بفرستید.",example:"نمونه: روغن آرگان"},
  shipment:{text:"شماره سفارش، شناسه تاپین یا بارکد مرسوله را بفرستید.",example:"نمونه: INV-20261224-1234"},
  order:{text:"شماره سفارش را بفرستید.",example:"نمونه: INV-20261224-1234"},
  search:{text:"نام یا بخشی از نام کالا را بفرستید.",example:"نمونه: روغن آرگان"},
  check:{text:"شماره سفارش برای نمایش چک‌لیست را بفرستید.",example:"نمونه: INV-20261224-1234"},
  prepare:{text:"شماره سفارش برای شروع آماده‌سازی را بفرستید.",example:"نمونه: INV-20261224-1234"},
  pack:{text:"شماره سفارش برای شروع بسته‌بندی را بفرستید.",example:"نمونه: INV-20261224-1234"},
  packed:{text:"شماره سفارش برای تکمیل بسته‌بندی را بفرستید.",example:"نمونه: INV-20261224-1234"},
  track:{text:"شماره سفارش و کد رهگیری را با فاصله بفرستید.",example:"نمونه: INV-20261224-1234 0451234567"},
  confirm:{text:"شماره سفارش برای تأیید را بفرستید.",example:"نمونه: INV-20261224-1234"},
  issue:{text:"شماره سفارش و شرح کوتاه مشکل را بفرستید.",example:"نمونه: INV-20261224-1234 کمبود کالا"},
  note:{text:"شماره سفارش و یادداشت داخلی را بفرستید.",example:"نمونه: INV-20261224-1234 تماس با مشتری"},
  assign:{text:"شماره سفارش و شناسه کاربر مجاز را بفرستید.",example:"نمونه: INV-20261224-1234 496346732"},
};
const menuPageText:Record<MenuPage,string>={
  home:"🌿 <b>مدیریت ربات طب احمدی</b>\nبرای ساخت سبد، خرید یا پیگیری سفارش، بخش موردنظر را انتخاب کنید.",
  orders:"🛍 <b>سفارش‌ها</b>\nفهرست کوتاه سفارش یا جست‌وجو و مشاهدهٔ جزئیات.",
  fulfillment:"📦 <b>آماده‌سازی و ارسال</b>\nصف آماده‌سازی، بسته‌بندی و ثبت رهگیری.",
  shipments:"🚚 <b>مرسوله‌های تاپین</b>\nمرسوله را پیدا کنید، وضعیت را استعلام بگیرید یا مرحله مجاز بعدی را ثبت کنید.",
  find:"🔎 <b>جست‌وجوی سریع</b>\nسفارش، مشتری، کالا یا مرسوله را با بخشی از نام یا شناسه پیدا کنید.",
  reports:"📊 <b>گزارش‌ها</b>\nخلاصهٔ ۲۴ ساعت و وضعیت اتصال ربات.",
  help:"<b>راهنمای ربات</b>\n<b>فهرست سفارش:</b> <code>/orders</code>، <code>/pending</code>، <code>/paid</code>، <code>/packing</code>، <code>/shipped</code>، <code>/delivered</code>، <code>/canceled</code>، <code>/refunded</code>\n<b>مشاهده:</b> <code>/order INV-123</code>، <code>/find روغن</code> و <code>/shipment INV-123</code>\n<b>آماده‌سازی:</b> <code>/prepare INV-123</code>، <code>/check INV-123</code>، <code>/pack INV-123</code>، <code>/packed INV-123</code>، <code>/track INV-123 CODE</code>\n<b>مدیریت:</b> <code>/confirm</code>، <code>/note</code>، <code>/issue</code> و <code>/assign</code>\n<b>گزارش:</b> <code>/stats</code>، <code>/report</code>، <code>/status</code> و <code>/settings</code>\nدر گروه، جزئیات سفارش و ورودی‌های حساس فقط در پیوی باز می‌شوند. برای عملیات کامل، نقش کاربر باید در پنل تعیین شده باشد.",
};
const roleRank:Record<TelegramRole,number>={viewer:0,packer:1,operator:2,admin:3};
const commandRole:Partial<Record<string,TelegramRole>>={
  "/check":"packer","/prepare":"packer","/pack":"packer","/packed":"packer","/track":"packer",
  "/confirm":"operator","/issue":"operator","/note":"operator","/assign":"operator",
  "/stats":"operator","/report":"operator",
};
const validInput=(kind:InputKind,value:string,users:string[],boundOrder=false)=>{
  const args=value.trim().split(/\s+/).filter(Boolean);
  if(kind==="find"||kind==="shipment")return value.trim().length>=2&&value.trim().length<=100;
  if(kind==="search")return value.trim().length>0&&value.trim().length<=100;
  if(["order","check","prepare","pack","packed","confirm"].includes(kind))return args.length===1&&args[0].length<=100;
  if(kind==="track")return boundOrder?args.length===1&&/^[a-zA-Z0-9-]{4,80}$/.test(args[0]):args.length===2&&args[0].length<=100&&/^[a-zA-Z0-9-]{4,80}$/.test(args[1]);
  if(kind==="assign")return boundOrder?args.length===1&&/^\d+$/.test(args[0])&&users.includes(args[0]):args.length===2&&args[0].length<=100&&/^\d+$/.test(args[1])&&users.includes(args[1]);
  if(boundOrder)return args.length>0&&value.trim().length<=250;
  return args.length>=2&&args[0].length<=100&&args.slice(1).join(" ").length<=250;
};
async function checklistView(db:Db,token:string,chat:string,topic:number|undefined,user:string,order:Order,page=0) {
  const labels=checklistLabels(order),hash=checklistHash(labels),id=String(order._id);
  const states=db.collection("telegram_checklists");
  let state=await states.findOne({_id:id as never});
  if(state?.labelsHash!==hash) {
    await states.updateOne({_id:id as never},{$set:{labelsHash:hash,items:{},evidence:{},packageWeightGrams:0,updatedAt:new Date()}},{upsert:true});
    state={labelsHash:hash,items:{}} as never;
  }
  const items=(state.items??{}) as Record<string,{done?:boolean}>;
  const evidence=(state.evidence??{}) as Record<string,PackingEvidence>;
  const inline_keyboard:Array<Array<{text:string;callback_data?:string}>>=[];
  const lines=["📦 <b>چک‌لیست بسته‌بندی | "+escapeHtml(order.number)+"</b>"];
  const size=6;
  page=Math.min(Math.max(0,page),Math.max(0,Math.ceil(labels.length/size)-1));
  lines.push("صفحه "+new Intl.NumberFormat('fa-IR').format(page+1));
  for(const [index,label] of labels.entries()) {
    if(index<page*size||index>=(page+1)*size)continue;
    const done=items[String(index)]?.done===true;
    lines.push((done?"✅ ":"⬜ ")+escapeHtml(label));
    let callback_data:string|undefined;
    if(!done) {
      const callbacks=db.collection("telegram_callbacks");
      const existing=await callbacks.findOne({chat,topicId:topic??null,orderId:order._id,action:"check",index,labelsHash:hash,operator:user,expiresAt:{$gt:new Date()}});
      if(existing)callback_data="pack:"+String(existing._id);
      else {
        const nonce=randomBytes(16).toString("hex");
        await callbacks.insertOne({_id:nonce as never,chat,topicId:topic??null,orderId:order._id,action:"check",index,labelsHash:hash,operator:user,expiresAt:new Date(Date.now()+86400000)});
        callback_data="pack:"+nonce;
      }
    }
    inline_keyboard.push([{text:(done?"✓ ":"□ ")+label.slice(0,54),...(callback_data?{callback_data}:{})}]);
  }
  const summary=packingEvidenceSummary(order,evidence);
  lines.push("بررسی واقعی اقلام · "+(summary.complete?"کامل":"ناقص"),
    "وزن بسته · "+(state.packageWeightGrams?new Intl.NumberFormat('fa-IR').format(state.packageWeightGrams)+" گرم":"ثبت نشده"));
  for(const [index,line] of (order.lines??[]).entries()) {
    if(index<page*size||index>=(page+1)*size)continue;
    const nonce=randomBytes(16).toString("hex");
    await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,operator:user,
      orderId:order._id,action:"packing_evidence",index,labelsHash:hash,expiresAt:new Date(Date.now()+300000)});
    inline_keyboard.push([{text:"بررسی قلم "+new Intl.NumberFormat("fa-IR").format(index+1)+" · "+String(line.title).slice(0,35),callback_data:"evidence:"+nonce}]);
  }
  {
    const nonce=randomBytes(16).toString("hex");
    await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,operator:user,
      orderId:order._id,action:"package_weight",labelsHash:hash,expiresAt:new Date(Date.now()+300000)});
    inline_keyboard.push([{text:"ثبت وزن بسته",callback_data:"evidence:"+nonce}]);
  }
  const navigation:Array<{text:string;callback_data:string}>=[];
  for(const [label,next] of [...(page>0?[["قبلی",page-1] as const]:[]),...(size*(page+1)<labels.length?[["بعدی",page+1] as const]:[])]) {
    const nonce=randomBytes(16).toString("hex");
    await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,operator:user,
      orderId:order._id,action:"check_page",page:next,expiresAt:new Date(Date.now()+300000)});
    navigation.push({text:label,callback_data:"checkpage:"+nonce});
  }
  if(navigation.length)inline_keyboard.push(navigation);
  inline_keyboard.push([{text:"بازگشت به آماده‌سازی و ارسال",callback_data:"menu:page:fulfillment"}]);
  return {text:lines.join("\n").slice(0,3900),reply_markup:{inline_keyboard}};
}

const orderListFilters:Record<OrderListFilter,object>={
  orders:{},pending:{status:"pending"},paid:{status:"paid"},packing:{"progress.current":"in-progress"},shipped:{"progress.current":"packaged-posted"},delivered:{"progress.current":"order-finished"},canceled:{status:"canceled"},refunded:{status:"refunded"},
};
const orderListTitles:Record<OrderListFilter,string>={orders:"آخرین سفارش‌ها",pending:"سفارش‌های در انتظار پرداخت",paid:"سفارش‌های پرداخت‌شده",packing:"صف آماده‌سازی",shipped:"سفارش‌های ارسال‌شده",delivered:"سفارش‌های تحویل‌شده",canceled:"سفارش‌های لغوشده",refunded:"سفارش‌های بازپرداخت‌شده"};
const orderStatusLabels:Record<string,string>={draft:"پیش‌نویس",pending:"در انتظار پرداخت",paid:"پرداخت‌شده",canceled:"لغوشده",refunded:"بازپرداخت‌شده"};
const progressLabels:Record<string,string>={"in-progress":"در حال آماده‌سازی",packed:"بسته‌بندی‌شده","packaged-posted":"ارسال‌شده","order-finished":"تحویل‌شده"};
const orderStateLabel=(order:{status?:unknown;progress?:{current?:unknown}|null})=>{
  const status=orderStatusLabels[String(order.status)]??"وضعیت نامشخص";
  const progress=progressLabels[String(order.progress?.current??"")];
  return progress?status+" · "+progress:status;
};

export async function handleUpdate(db:Db,input:unknown) {
  const update=updateSchema.parse(input);
  const {settings,token}=await getConfig(db);
  const msg=update.message, cb=update.callback_query;
  if (msg?.text?.startsWith("/")) {
    const parsed = parseTelegramCommand(msg.text);
    if (!parsed || !await addressedToBot(token, parsed.mention)) return;
    msg.text = [parsed.command, ...parsed.args].join(" ");
  }
  const chat=String(msg?.chat.id??cb?.message?.chat.id??"");
  const user=String(msg?.from?.id??cb?.from.id??"");
  const rawTopic=msg?.message_thread_id??cb?.message?.message_thread_id;
  // Telegram's General forum topic is addressed without message_thread_id.
  const topic=rawTopic===1?undefined:rawTopic;
  const group=msg?.chat.type==="group"||msg?.chat.type==="supergroup"||cb?.message?.chat.type==="group"||cb?.message?.chat.type==="supergroup"||Number(chat)<0;
  const privateUserChat=!group&&chat===user&&topic===undefined;
  if (settings.enabled && privateUserChat) {
    const text=msg?.text??"";
    if (/^\/(?:connect|connectconfirm|myorders|myorder|trackorder|support|cancelorder|returnorder|notifications)(?:\s|$)/.test(text) ||
      cb?.data?.startsWith("customer:") || cb?.data?.startsWith("customerlink:")) {
      if (!await allowOperatorRequest(db,chat,user,new Date(),60,"customer")) {
        if(cb)await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"کمی صبر کنید.",show_alert:true});
        return;
      }
      const {handleCustomerService}=await import("./customer-service");
      const customerMenu=cb?.data?.match(/^customer:menu:(orders|connect|support)$/)?.[1];
      if(customerMenu&&cb) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});
        await handleCustomerService({db,token,chat,user,messageId:cb.message?.message_id,text:customerMenu==="orders"?"/myorders":customerMenu==="connect"?"/connect":"/support"});
        return;
      }
      if(await handleCustomerService({db,token,chat,user,text,callback:cb}))return;
    }
  }
  const destination=settings.destinations.find(d=>d.chatId===chat&&d.topicId!==undefined&&d.topicId===topic)
    ??settings.destinations.find(d=>d.chatId===chat&&d.topicId===undefined);
  const configuredDestination=Boolean(destination);
  const fullGroup=group&&destination?.showCustomerDetails===true;
  const privateOnlyGroup=group&&!fullGroup;
  if(!settings.enabled||(!privateUserChat&&!configuredDestination))return;
  if(group && !await allowGroupRequest(db,chat))return;
  const shopOperator=settings.users.includes(user)&&["operator","admin"].includes(settings.roles?.[user]??"viewer")&&
    (!group||groupAllowsOperations(destination));
  // Public shopping is private-only. Group entry requires a configured destination
  // and a registered operator for administrative actions.
  // An explicit administrative prompt takes precedence over a paused shop
  // search when the operator types a normal message.
  const plainAdminInput=privateUserChat&&settings.users.includes(user)&&Boolean(msg?.text&&!msg.text.startsWith("/")&&!msg.reply_to_message)&&
    Boolean(await db.collection("telegram_callbacks").findOne({chat,topicId:null,operator:user,
      action:{$in:(Object.keys(inputPrompts) as InputKind[]).map(kind=>"input:"+kind)},expiresAt:{$gt:new Date()}}));
  const cancelAdminInput=privateUserChat&&settings.users.includes(user)&&/^\/cancel(?:@\w+)?(?:\s|$)/i.test(msg?.text??"")&&
    Boolean(await db.collection("telegram_callbacks").findOne({chat,topicId:null,operator:user,
      action:{$in:(Object.keys(inputPrompts) as InputKind[]).map(kind=>"input:"+kind)},expiresAt:{$gt:new Date()}}));
  if(privateUserChat&&settings.users.includes(user)&&/^\/(?:start|menu|shop|neworder|search)(?:@\w+)?(?:\s|$)/i.test(msg?.text??"")) {
    await db.collection("telegram_callbacks").deleteMany({chat,topicId:null,operator:user,
      action:{$in:(Object.keys(inputPrompts) as InputKind[]).map(k=>"input:"+k)}});
  }
  if(!plainAdminInput&&!cancelAdminInput&&(privateUserChat||(configuredDestination&&settings.users.includes(user)))) {
    const handled=await handleTelegramShop({db,token,settings,update,chat,user,privateChat:privateUserChat,
      groupAllowed:configuredDestination&&settings.users.includes(user)&&groupAllowsOperations(destination),operator:shopOperator,topic});
    if(handled)return;
  }
  if(!settings.users.includes(user))return;
  if(!await allowOperatorRequest(db,chat,user))return;
  const sender=msg?.from??cb?.from;
  if(sender?.first_name)await db.collection("telegram_operators").updateOne({_id:user as never},
    {$set:{name:[sender.first_name,sender.last_name].filter(Boolean).join(" ").slice(0,120),updatedAt:new Date()}},{upsert:true});
  const target={chat_id:chat,...(topic?{message_thread_id:topic}:{})};
  const role=(settings.roles?.[user]??"viewer") as TelegramRole;
  const canPack=roleRank[role]>=1, canOperate=roleRank[role]>=2;
  const groupOperations= !group || groupAllowsOperations(destination);
  const replyTo=group?(msg?.reply_to_message?.message_id??cb?.message?.message_id):undefined;
  const send=(text:string,extra:Record<string,unknown>={})=>telegram(token,"sendMessage",{...target,text,parse_mode:"HTML",disable_web_page_preview:true,
    ...(replyTo?{reply_parameters:{message_id:replyTo,allow_sending_without_reply:true}}:{}),...extra});
  if(privateUserChat&&/^\/(?:links|revokelink|recreatelink|labelorder|operatororders)(?:\s|$)/.test(msg?.text??"")) {
    if(!canOperate) {await send("دسترسی اپراتور لازم است.");return;}
    const {handleOperatorLinks}=await import("./operator-links");
    if(await handleOperatorLinks(db,token,chat,user,msg?.text??"",settings.roles?.[user]==="admin"))return;
  }
  const homeKeyboard=async()=>{
    const nav=await readNavigation(db,chat,topic,user);
    const counts=await (async()=>Promise.all([
      InvoiceModel.countDocuments({status:"paid","progress.current":{$nin:["packaged-posted","order-finished"]}}),
      InvoiceModel.countDocuments({status:"paid","progress.current":{$nin:["packaged-posted","order-finished"]}}),
      InvoiceModel.countDocuments({$or:[{"tapinShipment.syncFailureCount":{$gt:0}},
        {"tapinShipment.status":{$in:[3,4,6,9,10,11,12,18,80,81,83,102,74]}}]}),
    ]))().then(([orders,fulfillment,shipments])=>({orders,fulfillment,shipments})).catch(()=>({}));
    return menuKeyboard(role,"home",group,{order:settings.menuOrder,counts,recent:Boolean(nav?.orderId),resume:Boolean(nav?.page&&nav.page!=="home")});
  };
  const returnKeyboard=(page:MenuPage)=>({inline_keyboard:[[{text:"بازگشت",callback_data:"menu:page:"+page},{text:"منوی اصلی",callback_data:"menu:page:home"}]]});
  const editMenu=async(page:MenuPage)=>{
    await saveNavigation(db,chat,topic,user,{page});
    const markup=page==="home"?await homeKeyboard():menuKeyboard(role,page,group);
    const body={...target,message_id:cb?.message?.message_id,text:(page==="home"?"": "منوی اصلی › "+menuPageLabels[page]+"\n\n")+menuPageText[page],parse_mode:"HTML",reply_markup:markup};
    if(cb?.message?.message_id) {
      try { await telegram(token,"editMessageText",body); return; }
      catch(error) {
        if(error instanceof Error && "unchanged" in error && error.unchanged) return;
        if(!(error instanceof Error && "code" in error && error.code===400)) throw error;
      }
    }
    await send(body.text,{reply_markup:markup});
  };
  const botPrivateLink=async(kind:InputKind|"report",context:InputContext={})=>{
    const nonce=randomBytes(16).toString("hex");
    await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,operator:user,action:"continue:"+kind,...context,expiresAt:new Date(Date.now()+300000)});
    const me=await telegram<{username?:string}>(token,"getMe",{});
    if(!me.username)throw Error("Telegram bot username is unavailable");
    return "https://t.me/"+me.username+"?start=p_"+nonce;
  };
  const privateReport=async()=>{
    const url=await botPrivateLink("report");
    await send("گزارش مالی را برای حفظ حریم خصوصی در گفت‌وگوی خصوصی باز کنید.",
      {reply_markup:{inline_keyboard:[[{text:"بازکردن گزارش خصوصی",url}]]}});
  };
  const privateAttachmentLink=async(orderId:unknown,kind?:DocumentKind,gallery=false,chooseDocument=false)=>{
    const nonce=randomBytes(16).toString("hex");
    await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,operator:user,
      action:chooseDocument?"continue:documents":"continue:attachment",orderId,documentKind:kind,gallery,expiresAt:new Date(Date.now()+300000)});
    const me=await telegram<{username?:string}>(token,"getMe",{});
    if(!me.username)throw Error("Telegram bot username is unavailable");
    return "https://t.me/"+me.username+"?start=p_"+nonce;
  };
  const privateRequestLink=async(orderId:unknown,kind:"cancel_request"|"return_request")=>{
    const nonce=randomBytes(16).toString("hex");
    await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,
      operator:user,action:"continue:"+kind,orderId,expiresAt:new Date(Date.now()+300000)});
    const me=await telegram<{username?:string}>(token,"getMe",{});
    if(!me.username)throw Error("Telegram bot username is unavailable");
    return "https://t.me/"+me.username+"?start=p_"+nonce;
  };
  const requestConfirmation=async(orderId:unknown,kind:string)=>{
    const nonce=randomBytes(16).toString("hex");
    await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,
      operator:user,orderId,action:kind,expiresAt:new Date(Date.now()+300000)});
    await send("ثبت این درخواست را تأیید می‌کنید؟",{reply_markup:{inline_keyboard:[[{text:"تأیید ثبت درخواست",callback_data:"confirm:"+nonce}]]}});
  };
  const showDocumentMenu=async(orderId:unknown)=>{
    const labels:Record<DocumentKind,string>={invoice:"فاکتور PDF",invoice_image:"تصویر فاکتور",warehouse:"فهرست انبار",packing:"فهرست بسته‌بندی",receipt:"خلاصه پرداخت",financial:"خلاصه مالی"};
    const rows:Array<Array<{text:string;callback_data:string}>>=[];
    for(const kind of documentKinds) {
      if(!settings.fields.financial&&["invoice","invoice_image","receipt","financial"].includes(kind))continue;
      const nonce=randomBytes(16).toString("hex");
      await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,operator:user,orderId,action:"doc_"+kind,expiresAt:new Date(Date.now()+300000)});
      rows.push([{text:labels[kind],callback_data:"doc:"+nonce}]);
    }
    await send("نوع سند را انتخاب کنید",{reply_markup:{inline_keyboard:rows}});
  };
  const promptPrivate=async(kind:InputKind,context:InputContext={})=>{
    const nonce=randomBytes(16).toString("hex"),prompt=inputPrompts[kind];
    const boundOrder=Boolean(context.orderId||context.orderNumber),orderLabel=escapeHtml(context.orderNumber??"این سفارش");
    const text=kind==="track"&&boundOrder
      ?"کد رهگیری سفارش <code>"+orderLabel+"</code> را بفرستید."
      :kind==="note"&&boundOrder
        ?"یادداشت داخلی سفارش <code>"+orderLabel+"</code> را بنویسید."
        :kind==="assign"&&boundOrder
          ?"شناسهٔ کاربر مجاز برای سفارش <code>"+orderLabel+"</code> را بفرستید."
          :kind==="issue"&&boundOrder
            ?"شرح مشکل سفارش <code>"+orderLabel+"</code> را بنویسید."
            :prompt.text;
    const example=kind==="track"&&boundOrder?"نمونه: 0451234567":kind==="note"&&boundOrder?"نمونه: تماس با مشتری":kind==="assign"&&boundOrder?"نمونه: 496346732":kind==="issue"&&boundOrder?"نمونه: کمبود کالا":prompt.example;
    // Plain tracking input in an authorized group belongs to the most recent
    // tracking prompt for this operator and topic.
    if(!group||kind==="track")await db.collection("telegram_callbacks").deleteMany({chat,topicId:topic??null,operator:user,
      action:group?"input:track":{$in:(Object.keys(inputPrompts) as InputKind[]).map(k=>"input:"+k)}});
    await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,operator:user,action:"input:"+kind,...context,expiresAt:new Date(Date.now()+300000)});
    const sent=await telegram<TelegramMessage>(token,"sendMessage",{...target,text:text+"\n"+example+"\n"+(group?(kind==="track"&&boundOrder?"کد را همین‌جا بنویسید یا به این پیام پاسخ دهید.":"به همین پیام پاسخ دهید."):"پاسخ را همین‌جا بنویسید.")+" برای انصراف <code>/cancel</code> را بفرستید.",parse_mode:"HTML",...(group?{reply_markup:{force_reply:true,selective:true,input_field_placeholder:example.slice(0,64)}}:{})});
    await db.collection("telegram_callbacks").updateOne({_id:nonce as never,chat,topicId:topic??null,operator:user},{$set:{promptMessageId:sent.message_id}});
  };
  const sendOrderDetails=async(order:Order,messageId?:number)=>{
    await saveNavigation(db,chat,topic,user,{page:"orders",orderId:order._id});
    const actions:Array<{label:string;action:string}>=[{label:"📦 اقلام و واریانت‌ها",action:"items"},...(order.tapinShipment?[{label:"🚚 مرسوله تاپین",action:"shipment_view"}]:[]),...(settings.fields.campaign&&order.campaignSnapshot?.gifts?.length?[{label:"🎁 هدایا",action:"gifts"}]:[])];
    if(canPack&&order.status==="paid") {
      actions.push({label:"☑️ چک‌لیست",action:"check"});
      if(order.progress?.current!=="in-progress")actions.push({label:"📦 آماده‌سازی",action:"prepare"});
      if(!order.fulfillment?.packingAt&&!order.fulfillment?.packedAt)actions.push({label:"شروع بسته‌بندی",action:"packing"});
      if(order.fulfillment?.packingAt&&!order.fulfillment?.packedAt)actions.push({label:"تکمیل بسته‌بندی",action:"packed"});
      if(order.progress?.current!=="packaged-posted"&&order.progress?.current!=="order-finished")actions.push({label:"🚚 ثبت کد رهگیری",action:"tracking"});
      actions.push({label:"🖼 ارسال تصویر کالاها",action:"images"});
    }
    if(canOperate)actions.push(
      {label:"🕘 تاریخچه و مسئول",action:"history"},
      ...(!order.fulfillment?.confirmedAt&&order.status==="paid"?[{label:"✅ تأیید سفارش",action:"confirm_order"}]:[]),
      {label:"🧾 اسناد سفارش",action:"documents"},
      {label:"📝 یادداشت داخلی",action:"note"},
      {label:"👤 واگذاری سفارش",action:"assign"},
      {label:"⚠️ گزارش مشکل",action:"issue"},
      {label:"❌ درخواست لغو",action:"cancel_request"},
      {label:"↩️ درخواست مرجوعی",action:"return_request"},
    );
    if(canPack&&settings.gallery)actions.push({label:"🖼 گالری تصاویر سفارش",action:"gallery"});
    const rows:Array<Array<{text:string;callback_data?:string;copy_text?:{text:string};url?:string}>>=[];
    for(let index=0;index<actions.length;index+=2) {
      rows.push(await Promise.all(actions.slice(index,index+2).map(async item=>{
        const nonce=randomBytes(16).toString("hex");
        await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,orderId:order._id,action:item.action,version:String(order.updatedAt??""),expiresAt:new Date(Date.now()+86400000)});
        return {text:item.label,callback_data:"act:"+nonce};
      })));
    }
    if(!group||fullGroup) {
      const address=order.addressSnapshot as {phone?:string;postalCode?:string;address?:string;addressLine?:string}|undefined;
      const copies:[string,string|undefined][]=[
        ["کپی شماره سفارش",order.number],
        ...(settings.fields.customer ? [["کپی همراه",normalizeIranMobile(address?.phone??"")??undefined] as [string,string|undefined]] : []),
        ...(settings.fields.customer && settings.fields.location ? [
          ["کپی نشانی",address?.address??address?.addressLine] as [string,string|undefined],
          ["کپی کدپستی",address?.postalCode] as [string,string|undefined],
        ] : []),
        ["کپی رهگیری",order.tapinShipment?.barcode??order.progress?.packagedPostedTrackingNumber],
      ];
      const buttons=copies.filter((c):c is [string,string]=>typeof c[1]==="string"&&c[1].length>0&&c[1].length<=256)
        .map(([text,value])=>({text,copy_text:{text:value}}));
      for(let i=0;i<buttons.length;i+=2)rows.push(buttons.slice(i,i+2));
    }
    const origin=publicShopOrigin(process.env.STORE_PUBLIC_URL);
    if(origin)rows.push([{text:"🌐 مشاهده سفارش در سایت",url:origin+"/admin/orders/"+String(order._id)}]);
    rows.push([{text:"بازگشت به سفارش‌ها",callback_data:"menu:page:orders"},{text:"منوی اصلی",callback_data:"menu:page:home"}]);
    const text=renderOrderSummary(order,settings,fullGroup||(!group&&chat===user));
    await display(boundedTelegramLines(text.split("\n")),{inline_keyboard:rows},messageId);
  };
  const display=async(text:string,markup:Record<string,unknown>,messageId?:number)=>{
    if(messageId) {
      try {
        await telegram(token,"editMessageText",{...target,message_id:messageId,text,parse_mode:"HTML",disable_web_page_preview:true,reply_markup:markup});
        return;
      } catch(error) {
        if(error instanceof Error&&"unchanged" in error&&error.unchanged)return;
        if(!(error instanceof Error&&"code" in error&&error.code===400))throw error;
      }
    }
    await send(text,{reply_markup:markup});
  };
  const sendItems=async(order:Order,page=0,messageId?:number)=>{
    const view=orderItemsPage(order,page,settings);
    const nav:Array<{text:string;callback_data:string}>=[];
    for(const [label,p] of [["◀️ قبل",page-1],["بعد ▶️",page+1]] as const) {
      if(p<0||(p>page&&!view.hasNext))continue;
      const nonce=randomBytes(16).toString("hex");
      await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,orderId:order._id,action:"items",page:p,expiresAt:new Date(Date.now()+86400000)});
      nav.push({text:label,callback_data:"act:"+nonce});
    }
    await display(view.text,{inline_keyboard:[...(nav.length?[nav]:[]),[{text:"🏠 منوی اصلی",callback_data:"menu:page:home"}]]},messageId);
  };
  const sendShipment=async(order:Order,messageId?:number)=>{
    const view=shipmentView(order);
    const actions:Array<{label:string;action:string}>=[{label:"📋 سفارش",action:"details"}];
    if(order.tapinShipment) {
      actions.unshift({label:"🔄 استعلام از تاپین",action:"shipment_refresh"});
      if(canOperate&&view.next)actions.push({label:"➡️ "+view.next.title,action:"shipment_next"});
    }
    const buttons=await Promise.all(actions.map(async item=>{
      const nonce=randomBytes(16).toString("hex");
      await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,orderId:order._id,action:item.action,expiresAt:new Date(Date.now()+86400000)});
      return {text:item.label,callback_data:"act:"+nonce};
    }));
    await display(view.text,{inline_keyboard:[...Array.from({length:Math.ceil(buttons.length/2)},(_,i)=>buttons.slice(i*2,i*2+2)),[{text:"🚚 مرسوله‌ها",callback_data:"menu:page:shipments"},{text:"🏠 منوی اصلی",callback_data:"menu:page:home"}]]},messageId);
  };
  const searchOrders=async(value:string,shipmentsOnly=false)=>{
    const filter=shipmentSearchFilter(value);
    if(!filter) {await send("حداقل دو نویسه برای جست‌وجو وارد کنید.");return;}
    const criteria=shipmentsOnly?{$and:[filter,{"tapinShipment.orderId":{$exists:true}}]}:filter;
    let orders;
    try {
      orders=await InvoiceModel.find(criteria).sort({createdAt:-1}).limit(9).maxTimeMS(5000).select("_id number status progress.current tapinShipment").lean();
    } catch {
      await send("جست‌وجو کامل نشد. شماره دقیق سفارش یا بارکد را وارد کنید.",{reply_markup:returnKeyboard("find")});return;
    }
    if(!orders.length) {await send("نتیجه‌ای پیدا نشد. شناسه یا نام دیگری را امتحان کنید.",{reply_markup:returnKeyboard("find")});return;}
    if(shipmentsOnly&&orders.length===1) {await sendShipment(orders[0] as unknown as Order);return;}
    const rows:Array<Array<{text:string;callback_data:string}>>=[];
    for(const order of orders.slice(0,8)) {
      const nonce=randomBytes(16).toString("hex");
      await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,orderId:order._id,action:shipmentsOnly?"shipment_view":"details",expiresAt:new Date(Date.now()+86400000)});
      rows.push([{text:String(order.number).slice(0,45)+" · "+(orderStatusLabels[String(order.status)]??"نامشخص"),callback_data:"act:"+nonce}]);
    }
    rows.push([{text:"🔎 جست‌وجوی دوباره",callback_data:"menu:page:"+(shipmentsOnly?"shipments":"find")},{text:"🏠 منوی اصلی",callback_data:"menu:page:home"}]);
    await send("🔎 <b>نتایج جست‌وجو</b> · "+new Intl.NumberFormat("fa-IR").format(Math.min(orders.length,8))+(orders.length>8?" به‌علاوه؛ جست‌وجو را دقیق‌تر کنید.":""),{reply_markup:{inline_keyboard:rows}});
  };
  const listShipments=async()=>{
    const orders=await InvoiceModel.find({"tapinShipment.orderId":{$exists:true}}).sort({"tapinShipment.registeredAt":-1}).limit(8).select("_id number status progress.current tapinShipment").lean();
    const rows:Array<Array<{text:string;callback_data:string}>>=[];
    for(const order of orders) {
      const nonce=randomBytes(16).toString("hex");
      await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,orderId:order._id,action:"shipment_view",expiresAt:new Date(Date.now()+86400000)});
      rows.push([{text:"🚚 "+String(order.number).slice(0,45),callback_data:"act:"+nonce}]);
    }
    rows.push([{text:"🔎 استعلام",callback_data:"menu:action:shipment"},{text:"🏠 منوی اصلی",callback_data:"menu:page:home"}]);
    await send("🚚 <b>آخرین مرسوله‌ها</b>"+(orders.length?"":"\nمرسوله‌ای ثبت نشده است."),{reply_markup:{inline_keyboard:rows}});
  };
  const sendOrderList=async(filter:OrderListFilter,pageNumber=0,messageId?:number)=>{
    const page=Math.min(Math.max(0,pageNumber),9999),pageSize=8;
    const fetched=await InvoiceModel.find(orderListFilters[filter]).sort({createdAt:-1}).skip(page*pageSize).limit(pageSize+1).select("_id number status progress.current createdAt fulfillment").lean();
    const hasNext=fetched.length>pageSize,orders=fetched.slice(0,pageSize);
    const lines=["<b>"+orderListTitles[filter]+" · صفحه "+new Intl.NumberFormat("fa-IR").format(page+1)+"</b>"];
    if(orders.length===0)lines.push("در این فهرست سفارشی پیدا نشد.");
    const rows:Array<Array<{text:string;callback_data:string}>>=[];
    for(const order of orders) {
      lines.push("• "+escapeHtml(order.number)+" — "+escapeHtml(orderStateLabel(order)));
      const nonce=randomBytes(16).toString("hex");
      await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,orderId:order._id,action:"details",expiresAt:new Date(Date.now()+86400000)});
      rows.push([{text:(String(order.number).slice(0,34)+" · "+(orderStatusLabels[String(order.status)]??"وضعیت نامشخص")).slice(0,64),callback_data:"act:"+nonce}]);
    }
    const navigation:Array<{text:string;callback_data:string}> = [];
    if(page>0)navigation.push({text:"صفحه قبل",callback_data:"menu:list:"+filter+":"+(page-1)});
    if(hasNext)navigation.push({text:"صفحه بعد",callback_data:"menu:list:"+filter+":"+(page+1)});
    if(navigation.length)rows.push(navigation);
    rows.push([{text:filter==="packing"||filter==="shipped"?"بازگشت به آماده‌سازی":"بازگشت به سفارش‌ها",callback_data:"menu:page:"+(filter==="packing"||filter==="shipped"?"fulfillment":"orders")},{text:"منوی اصلی",callback_data:"menu:page:home"}]);
    const body={...target,...(messageId?{message_id:messageId}:{}),text:lines.join("\n"),parse_mode:"HTML",reply_markup:{inline_keyboard:rows}};
    if(messageId) {
      try {await telegram(token,"editMessageText",body);}
      catch(error) {
        if(error instanceof Error&&"unchanged" in error&&error.unchanged)return;
        if(!(error instanceof Error&&"code" in error&&error.code===400))throw error;
        await send(lines.join("\n"),{reply_markup:{inline_keyboard:rows}});
      }
    } else await send(lines.join("\n"),{reply_markup:{inline_keyboard:rows}});
  };
  // Telegram may redeliver updates. Callback tokens are consumed atomically.
  if(cb) {
    if(/^checkpage:[a-f0-9]{32}$/.test(cb.data??"")) {
      if(!canPack||!groupOperations||privateOnlyGroup) {await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"دسترسی لازم است.",show_alert:true});return;}
      const ref=await db.collection("telegram_callbacks").findOne({_id:cb.data!.slice(10) as never,chat,topicId:topic??null,operator:user,
        action:"check_page",expiresAt:{$gt:new Date()}});
      const order=ref?await InvoiceModel.findById(ref.orderId).lean():null;
      if(!order){await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"صفحه منقضی شده است.",show_alert:true});return;}
      const view=await checklistView(db,token,chat,topic,user,order as unknown as Order,Number(ref?.page??0));
      await display(view.text,view.reply_markup,cb.message?.message_id);
      await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});return;
    }
    if(/^evidence:[a-f0-9]{32}$/.test(cb.data??"")) {
      if(!canPack||!groupOperations||privateOnlyGroup) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"این بررسی را در گفت‌وگوی خصوصی با نقش بسته‌بند انجام دهید.",show_alert:true});return;
      }
      const ref=await db.collection("telegram_callbacks").findOne({
        _id:cb.data!.slice(9) as never,chat,topicId:topic??null,operator:user,expiresAt:{$gt:new Date()},
        action:{$in:["packing_evidence","package_weight"]},
      });
      if(!ref){await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"گزینه منقضی شده است.",show_alert:true});return;}
      const nonce=randomBytes(16).toString("hex");
      await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,operator:user,
        orderId:ref.orderId,labelsHash:ref.labelsHash,index:ref.index,action:"input:packing_evidence",
        weightOnly:ref.action==="package_weight",expiresAt:new Date(Date.now()+300000)});
      const prompt=await telegram<TelegramMessage>(token,"sendMessage",{...target,
        text:ref.action==="package_weight"?"وزن بسته را به گرم در پاسخ بفرستید.":
          "در پاسخ، تعداد، وزن هر واحد، تأیید واریانت (بله/خیر) و مشکل (none/damaged/shortage/wrong_variant) را با فاصله بفرستید.",
        reply_markup:{force_reply:true}});
      await db.collection("telegram_callbacks").updateOne({_id:nonce as never},{$set:{promptMessageId:prompt.message_id}});
      await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});return;
    }
    if((cb.data??"").startsWith("menu:")) {
      const menu=parseMenuCallback(cb.data??"");
      if(!menu) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"این گزینه معتبر نیست",show_alert:true});return;
      }
      if("guide" in menu) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:menuGuides[menu.guide],show_alert:true});
        return;
      }
      if("action" in menu && isGroupMutation(menu.action) && fullGroup && !groupOperations) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"عملیات مدیریتی در این مقصد غیرفعال است.",show_alert:true});return;
      }
      if(("page" in menu && menu.page==="reports" && !canOperate) ||
         ("command" in menu && ["stats","report"].includes(menu.command) && !canOperate)) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"دسترسی گزارش مالی لازم است.",show_alert:true});return;
      }
      if("page" in menu) {
        try {await editMenu(menu.page);}
        catch {
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"نمایش منو ناموفق بود. دوباره تلاش کنید.",show_alert:true});
          return;
        }
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});return;
      }
      if("list" in menu) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});
        await sendOrderList(menu.list,menu.pageNumber,cb.message?.message_id);return;
      }
      if("command" in menu) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});
        if(menu.command==="shipments"&&privateOnlyGroup) {
          const url=await botPrivateLink("shipment",{shipmentList:true});
          await send("برای مشاهده مرسوله‌ها گفت‌وگوی خصوصی را باز کنید.",{reply_markup:{inline_keyboard:[[{text:"🔎 استعلام خصوصی",url}]]}});
        } else if(menu.command==="shipments")await listShipments();
        else if(menu.command==="stats"||menu.command==="report") {
          if(group&&(!fullGroup||!groupOperations))await privateReport();
          else await send(await buildReport(new Date(Date.now()-86400000),new Date(),settings.reportFields),{reply_markup:returnKeyboard("reports")});
        }
        else if(menu.command==="status")await send("اتصال ربات فعال است. نقش شما: "+(role==="admin"?"مدیر":role==="operator"?"اپراتور":role==="packer"?"بسته‌بند":"مشاهده‌گر")+".",{reply_markup:returnKeyboard("reports")});
        else await sendOrderList(menu.command as OrderListFilter,0);
        return;
      }
      if(menu.action==="help") {
        await editMenu("help");
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});return;
      }
      if(menu.action==="last"||menu.action==="resume") {
        const nav=await readNavigation(db,chat,topic,user);
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});
        if(menu.action==="resume"&&nav?.page) {await editMenu(nav.page);return;}
        const order=nav?.orderId?await InvoiceModel.findById(nav.orderId).lean():null;
        if(order&&privateOnlyGroup) {
          const url=await botPrivateLink("order",{orderId:order._id,orderNumber:String(order.number)});
          await send("برای مشاهده سفارش گفت‌وگوی خصوصی را باز کنید.",{reply_markup:{inline_keyboard:[[{text:"ادامه خصوصی",url}]]}});return;
        }
        if(order)await sendOrderDetails(order as unknown as Order);
        else await send("مسیر یا سفارش قبلی در دسترس نیست.",{reply_markup:returnKeyboard("home")});
        return;
      }
      if(menu.action==="settings") {
        const base=(process.env.STORE_PUBLIC_URL??"").replace(/\/$/,"");
        if(/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(base)) {
          const text="تنظیمات اتصال و نقش‌های ربات در پنل مدیریت نگهداری می‌شوند.";
          await telegram(token,"editMessageText",{...target,message_id:cb.message?.message_id,text,reply_markup:{inline_keyboard:[[{text:"بازکردن پنل مدیریت",url:base+"/admin/telegram"}],[{text:"بازگشت",callback_data:"menu:page:help"}]]}});
        } else await send("تنظیمات ربات از پنل مدیریت انجام می‌شود.");
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});return;
      }
      const kind=menu.action as InputKind;
      const required=commandRole["/"+kind];
      if(required&&roleRank[role]<roleRank[required]) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"نقش شما اجازه این عملیات را نمی‌دهد",show_alert:true});return;
      }
      if(privateOnlyGroup) {
        const url=await botPrivateLink(kind);
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,url});return;
      }
      await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});
      await promptPrivate(kind);return;
    }
    if(/^doc:[a-f0-9]{32}$/.test(cb.data??"")) {
      if(!canOperate) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"برای ارسال سند دسترسی مدیر لازم است",show_alert:true});return;
      }
      const query={_id:cb.data!.slice(4) as never,chat,topicId:topic??null,operator:user,expiresAt:{$gt:new Date()}};
      const available=await db.collection("telegram_callbacks").findOne(query);
      if(!available) {
        await clearExpiredPrompt(token,chat,cb.message?.message_id,!group);
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"این گزینه منقضی یا قبلاً استفاده شده است",show_alert:true});return;
      }
      const action=await db.collection("telegram_callbacks").findOneAndDelete(query);
      if(!action) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"این گزینه قبلاً استفاده شده است",show_alert:true});return;
      }
      const kind=String(action.action).replace(/^doc_/,"") as DocumentKind;
      const index=settings.destinations.indexOf(destination!);
      if(!documentKinds.includes(kind)) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"مقصد ارسال سند در دسترس نیست",show_alert:true});return;
      }
      if(group&&(!fullGroup||!groupOperations)) {
        const url=await privateAttachmentLink(action.orderId,kind);
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,url});return;
      }
      if(!group)await enqueuePrivateAttachment(db,String(action.orderId),user,settings,kind);
      else if(index>=0)await enqueueManual(db,String(action.orderId),"created",settings,index,false,kind);
      else {await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"مقصد ارسال سند در دسترس نیست",show_alert:true});return;}
      await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"سند در صف ارسال است"});return;
    }
    if(/^shipconfirm:[a-f0-9]{32}$/.test(cb.data??"")) {
      if(!canOperate||privateOnlyGroup||!groupOperations) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"دسترسی اپراتور در مقصد مجاز لازم است",show_alert:true});return;
      }
      const action=await db.collection("telegram_callbacks").findOneAndDelete({_id:cb.data!.slice(12) as never,chat,topicId:topic??null,operator:user,action:"shipment_confirm",expiresAt:{$gt:new Date()}});
      if(!action) {
        await clearExpiredPrompt(token,chat,cb.message?.message_id,!group);
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"درخواست منقضی یا قبلاً ثبت شده است",show_alert:true});return;
      }
      await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"در حال ثبت وضعیت"});
      const {changeTelegramShipment}=await import("./shipment-service");
      const result=await changeTelegramShipment(String(action.orderId),Number(action.next),String(action.version??""));
      await writeTelegramAudit(db,{action:"shipment_status",orderId:action.orderId,user,chat,ok:result.ok,at:new Date()});
      if(result.ok)await sendShipment(result.order as unknown as Order);
      else await send(result.message,{reply_markup:returnKeyboard("shipments")});
      return;
    }
    if(/^confirm:[a-f0-9]{32}$/.test(cb.data??"")) {
      if(!canOperate||privateOnlyGroup||(fullGroup&&!groupOperations)) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"این تأیید فقط برای مدیر مجاز است",show_alert:true});return;
      }
      const query={_id:cb.data!.slice(8) as never,chat,topicId:topic??null,operator:user,expiresAt:{$gt:new Date()}};
      const available=await db.collection("telegram_callbacks").findOne(query);
      if(!available) {
        await clearExpiredPrompt(token,chat,cb.message?.message_id,!group);
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"این درخواست منقضی یا قبلاً ثبت شده است",show_alert:true});return;
      }
      const action=await db.collection("telegram_callbacks").findOneAndDelete(query);
      if(!action) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"این درخواست قبلاً ثبت شده است",show_alert:true});return;
      }
      const kinds:Record<string,string>={cancel_request:"cancellation_requested",return_request:"return_requested",issue:"processing_error"};
      const kind=kinds[action.action];
      if(!kind)return;
      await db.collection("telegram_requests").insertOne({orderId:action.orderId,kind,actor:user,chat,state:"pending",createdAt:new Date()});
      await InvoiceModel.updateOne({_id:action.orderId},{$push:{telegramEvents:{id:randomUUID(),kind,at:new Date()}}});
      await writeTelegramAudit(db,{action:kind,orderId:action.orderId,user,chat,at:new Date()});
      await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"درخواست ثبت شد"});return;
    }
    if(/^act:[a-f0-9]{32}$/.test(cb.data??"")) {
      const query={_id:cb.data!.slice(4) as never,chat,topicId:topic??null,expiresAt:{$gt:new Date()}};
      const available=await db.collection("telegram_callbacks").findOne(query);
      if(!available) {
        await clearExpiredPrompt(token,chat,cb.message?.message_id,!group);
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"این گزینه منقضی یا قبلاً استفاده شده است",show_alert:true});return;
      }
      const knownActions=new Set(["documents","images","gallery","tracking","cancel_request","return_request","issue","note","assign","check","packing","packed","confirm_order","prepare","details","gifts","shipment_view","shipment_refresh","shipment_next","items","history"]);
      if(!knownActions.has(String(available.action))) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"نوع این عملیات شناخته‌شده نیست",show_alert:true});return;
      }
      const required:Record<string,TelegramRole>={history:"operator",shipment_next:"operator",documents:"operator",images:"packer",gallery:"packer",tracking:"packer",cancel_request:"operator",return_request:"operator",issue:"operator",note:"operator",assign:"operator",check:"packer",packing:"packer",packed:"packer",confirm_order:"operator",prepare:"packer"};
      const minimum=required[String(available.action)];
      if(fullGroup&&!groupOperations&&isGroupMutation(String(available.action))) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"عملیات مدیریتی در این مقصد غیرفعال است.",show_alert:true});return;
      }
      if(minimum&&roleRank[role]<roleRank[minimum]) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:minimum==="operator"?"این عملیات فقط برای مدیر مجاز است":"این عملیات برای بسته‌بند یا مدیر مجاز است",show_alert:true});return;
      }
      if(privateOnlyGroup&&isGroupMutation(String(available.action))) {
        const kinds:Record<string,InputKind>={tracking:"track",confirm_order:"confirm",packing:"pack",packed:"packed",prepare:"prepare",check:"check",note:"note",assign:"assign",issue:"issue"};
        const kind=kinds[String(available.action)];
        if(kind) {
          const order=await InvoiceModel.findById(available.orderId).lean();
          if(!order) {
            await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"سفارش دیگر در دسترس نیست",show_alert:true});return;
          }
          const url=await botPrivateLink(kind,{orderId:order._id,orderNumber:String(order.number)});
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,url});return;
        }
      }
      if(privateOnlyGroup&&available.action==="details") {
        const order=await InvoiceModel.findById(available.orderId).lean();
        if(!order) {
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"سفارش دیگر در دسترس نیست",show_alert:true});return;
        }
        const url=await botPrivateLink("order",{orderId:order._id,orderNumber:String(order.number)});
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,url});return;
      }
      const action=["details","items","shipment_view","shipment_refresh","gifts","history"].includes(String(available.action))
        ?available:await db.collection("telegram_callbacks").findOneAndDelete(query);
      if(!action) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"این گزینه قبلاً استفاده شده است",show_alert:true});return;
      }
      const order=await InvoiceModel.findById(action.orderId).lean();
      if(!order) {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"سفارش دیگر در دسترس نیست",show_alert:true});return;
      }
      const orderContext:InputContext={orderId:order._id,orderNumber:String(order.number)};
      if(action.action==="history") {
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});
        if(group) {
          await send("تاریخچه داخلی فقط در گفت‌وگوی خصوصی اپراتور در دسترس است.");return;
        }
        const [audit,assignment]=await Promise.all([
          db.collection("telegram_audit").find({orderId:order._id}).sort({at:-1}).limit(500).toArray(),
          db.collection("telegram_assignments").findOne({_id:String(order._id) as never}),
        ]);
        const page=Number.isSafeInteger(action.page)&&action.page>=0?action.page:0;
        const history=renderTelegramOrderHistory(String(order.number),
          order as unknown as Parameters<typeof renderTelegramOrderHistory>[1],
          audit as Parameters<typeof renderTelegramOrderHistory>[2],assignment?.user,page);
        const historyButton=async(nextPage:number,text:string)=>{
          const nonce=randomBytes(16).toString("hex");
          await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,
            orderId:order._id,action:"history",page:nextPage,expiresAt:new Date(Date.now()+86400000)});
          return {text,callback_data:"act:"+nonce};
        };
        const pages=[];
        if(page>0)pages.push(await historyButton(page-1,"صفحه قبل"));
        if(history.hasNext)pages.push(await historyButton(page+1,"صفحه بعد"));
        await display(history.text,{inline_keyboard:[...(pages.length?[pages]:[]),[{text:"بازگشت به سفارش‌ها",callback_data:"menu:page:orders"},{text:"منوی اصلی",callback_data:"menu:page:home"}]]},cb.message?.message_id);
        return;
      }
      if(action.action==="items") {
        if(privateOnlyGroup) {
          const url=await botPrivateLink("order",orderContext);
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,url});return;
        }
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});
        await sendItems(order as unknown as Order,Number.isInteger(action.page)&&action.page>=0?Math.min(action.page,10000):0,fullGroup?undefined:cb.message?.message_id);
        return;
      }
      if(["shipment_view","shipment_refresh","shipment_next"].includes(action.action)) {
        if(privateOnlyGroup) {
          const url=await botPrivateLink("shipment",orderContext);
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,url});return;
        }
        if(action.action==="shipment_refresh") {
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"در حال استعلام"});
          const {refreshTelegramShipment}=await import("./shipment-service");
          const result=await refreshTelegramShipment(String(order._id),order.tapinShipment?{...order.tapinShipment,shopId:order.tapinShipment.shopId??undefined}:undefined);
          if(!result.ok) {
            await send(result.message,{reply_markup:returnKeyboard("shipments")});return;
          }
          await sendShipment(result.order as unknown as Order,fullGroup?undefined:cb.message?.message_id);
          return;
        } else if(action.action==="shipment_next") {
          if(!canOperate) {
            await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"دسترسی اپراتور لازم است",show_alert:true});return;
          }
          const next=shipmentView(order as unknown as Order).next;
          if(!next) {
            await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"مرحله قابل ثبت نیست",show_alert:true});return;
          }
          const nonce=randomBytes(16).toString("hex");
          await db.collection("telegram_callbacks").insertOne({_id:nonce as never,chat,topicId:topic??null,operator:user,orderId:order._id,action:"shipment_confirm",next:next.status,version:String(order.updatedAt??""),expiresAt:new Date(Date.now()+300000)});
          await send("ثبت «"+escapeHtml(next.title)+"» برای سفارش <code>"+escapeHtml(order.number)+"</code> در تاپین؟",{reply_markup:{inline_keyboard:[[{text:"✅ تأیید ثبت در تاپین",callback_data:"shipconfirm:"+nonce}],[{text:"انصراف",callback_data:"menu:page:shipments"}]]}});
        } else await sendShipment(order as unknown as Order,fullGroup?undefined:cb.message?.message_id);
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});return;
      }
      if(action.action==="documents") {
        if(group&&(privateOnlyGroup||!groupOperations)) {
          const url=await privateAttachmentLink(order._id,undefined,false,true);
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,url});return;
        }
        await showDocumentMenu(order._id);
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});return;
      }
      if(["cancel_request","return_request","issue"].includes(action.action)) {
        if(!canOperate)return;
        if(privateOnlyGroup&&(action.action==="cancel_request"||action.action==="return_request")) {
          const url=await privateRequestLink(order._id,action.action);
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,url});return;
        }
        if(action.action==="issue") {
          if(privateOnlyGroup) {
            const url=await botPrivateLink("issue",orderContext);
            await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,url});return;
          }
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});
          await promptPrivate("issue",orderContext);return;
        }
        await requestConfirmation(order._id,action.action);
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
        if(privateOnlyGroup) {
          const url=await botPrivateLink("track",orderContext);
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,url});return;
        }
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});
        await promptPrivate("track",orderContext);return;
      }
      if(action.action==="check") {
        if(order.status!=="paid") {
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"چک‌لیست فقط برای سفارش پرداخت‌شده در دسترس است",show_alert:true});return;
        }
        if(privateOnlyGroup) {
          const url=await botPrivateLink("check",orderContext);
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,url});return;
        }
        const view=await checklistView(db,token,chat,topic,user,order as unknown as Order);
        await send(view.text,{reply_markup:view.reply_markup});
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});return;
      }
      if(action.action==="note"||action.action==="assign") {
        const kind=action.action;
        if(privateOnlyGroup) {
          const url=await botPrivateLink(kind,orderContext);
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,url});return;
        }
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});
        await promptPrivate(kind,orderContext);return;
      }
      if(action.action==="prepare") {
        if(!canPack)return;
        if(String(order.updatedAt??"")!==String(action.version??"")) {
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"سفارش تغییر کرده است"});return;
        }
        const result=await updateInvoiceProgress(String(order._id),"in-progress",{
          expectedVersion:order.updatedAt?new Date(order.updatedAt).toISOString():undefined,audit:{actor:"telegram:"+user,reason:"شروع آماده‌سازی از ربات"},
        });
        await writeTelegramAudit(db,{action:"prepare",orderId:order._id,user,chat,ok:result.ok,at:new Date()});
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:result.ok?"ثبت شد":"عملیات مجاز نیست"});return;
      }
      if(action.action==="details") {
        if(privateOnlyGroup) {
          const url=await botPrivateLink("order",orderContext);
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,url});return;
        }
        await sendOrderDetails(order as unknown as Order,fullGroup?undefined:cb.message?.message_id);
      } else if(action.action==="gifts") {
        if(!settings.fields.campaign) {
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"نمایش اطلاعات جشنواره در تنظیمات غیرفعال است",show_alert:true});return;
        }
        const gifts=(order.campaignSnapshot?.gifts??[]) as Array<{title?:string;sku?:string}>;
        if(privateOnlyGroup) {
          const url=await botPrivateLink("order",orderContext);
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,url});return;
        }
        await telegram(token,"sendMessage",{...target,text:gifts.map(g=>String(g.title??"")+" | "+String(g.sku??"")).join("\n")||"هدیه ثبت نشده"});
      } else if(action.action==="images"||action.action==="gallery") {
        if(privateOnlyGroup || (group && !groupOperations)) {
          const url=await privateAttachmentLink(order._id,undefined,action.action==="gallery"&&settings.gallery);
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,url});return;
        }
        if(!group) {
          await enqueuePrivateAttachment(db,String(order._id),user,settings,undefined,action.action==="gallery"&&settings.gallery);
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"در صف ارسال تصاویر ثبت شد"});return;
        }
        const index=settings.destinations.indexOf(destination!);
        if(index<0) {
          await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"مقصد ارسال تصاویر در دسترس نیست",show_alert:true});return;
        }
        await enqueueManual(db,String(order._id),"created",settings,index,true,undefined,action.action==="gallery"&&settings.gallery);
        await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"در صف ارسال تصاویر ثبت شد"});return;
      }
      await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id});
      return;
    }
    if(!/^pack:[a-f0-9]{32}$/.test(cb.data??"")) {
      await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"این گزینه معتبر نیست",show_alert:true});return;
    }
    if(!canPack||!groupOperations) {
      await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"نقش شما اجازه ثبت چک‌لیست را نمی‌دهد",show_alert:true});return;
    }
    const action=await db.collection("telegram_callbacks").findOneAndDelete({
      _id:cb.data!.slice(5) as never,chat,topicId:topic??null,operator:user,expiresAt:{$gt:new Date()},
    });
    if(!action) {
      await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"این گزینه دیگر فعال نیست",show_alert:true});return;
    }
    const order=await InvoiceModel.findById(action.orderId).lean();
    if(!order||action.action!=="check"||typeof action.index!=="number"||checklistHash(checklistLabels(order as unknown as Order))!==action.labelsHash) {
      await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"سفارش تغییر کرده است؛ چک‌لیست را دوباره باز کنید",show_alert:true});return;
    }
    const changed=await db.collection("telegram_checklists").updateOne({_id:String(action.orderId) as never,labelsHash:action.labelsHash,["items."+action.index+".done"]:{$ne:true}},{
      $set:{["items."+action.index]:{done:true,user,at:new Date()},updatedAt:new Date()},
    });
    if(!changed.matchedCount) {
      await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"این مورد قبلاً ثبت شده است"});return;
    }
    await writeTelegramAudit(db,{action:"check",orderId:action.orderId,index:action.index,user,chat,at:new Date()});
    if(cb.message?.message_id) {
      const view=await checklistView(db,token,chat,topic,user,order as unknown as Order);
      await telegram(token,"editMessageText",{...target,message_id:cb.message.message_id,text:view.text,parse_mode:"HTML",reply_markup:view.reply_markup});
    }
    await telegram(token,"answerCallbackQuery",{callback_query_id:cb.id,text:"ثبت شد"});
    return;
  }
  if(!msg?.text)return;
  if(msg.reply_to_message&&canPack&&groupOperations&&!privateOnlyGroup) {
    const ref=await db.collection("telegram_callbacks").findOne({chat,topicId:topic??null,operator:user,
      action:"input:packing_evidence",promptMessageId:msg.reply_to_message.message_id,expiresAt:{$gt:new Date()}});
    if(ref) {
      const parts=normalizeDigits(msg.text).trim().split(/\s+/);
      const input=ref.weightOnly?Number(parts[0]):{
        quantity:Number(parts[0]),unitWeightGrams:Number(parts[1]),variantConfirmed:parts[2]==="بله",
        issue:parts[3],note:parts.slice(4).join(" "),
      };
      const order=await InvoiceModel.findById(ref.orderId).lean();
      const ok=order&&(ref.weightOnly
        ?await savePackageWeight(db,order as unknown as Order,String(ref.labelsHash),Number(input),"telegram:"+user)
        :await savePackingEvidence(db,order as unknown as Order,String(ref.labelsHash),Number(ref.index),input,"telegram:"+user));
      if(ok) {
        await db.collection("telegram_callbacks").deleteOne({_id:ref._id});
        await writeTelegramAudit(db,{action:ref.weightOnly?"package_weight":"packing_evidence",orderId:ref.orderId,user,chat,at:new Date()});
      }
      await send(ok?"بررسی ثبت شد.":"اطلاعات معتبر نیست یا سفارش تغییر کرده است. چک‌لیست را دوباره باز کنید.");return;
    }
  }
  let commandText=msg.text.trim();
  if(commandText.split(/\s+/)[0].split("@")[0].toLowerCase()==="/cancel") {
    await db.collection("telegram_callbacks").deleteMany({
      chat,topicId:topic??null,operator:user,action:{$in:(Object.keys(inputPrompts) as InputKind[]).map(kind=>"input:"+kind)},
    });
    await send("ورودی جاری لغو شد.",{reply_markup:menuKeyboard(role,"home",group)});return;
  }
  let boundOrder:InputContext|undefined;
  const normalizedTracking=normalizeDigits(commandText);
  // Telegram may deliver a typed barcode without a reply reference. Only
  // accept it for an authorized packer in an explicitly enabled group.
  const plainGroupTracking=fullGroup&&canPack&&!msg.reply_to_message&&/^\d{4,80}$/.test(normalizedTracking);
  if((msg.reply_to_message||plainAdminInput||plainGroupTracking)&&!commandText.startsWith("/")) {
    const replyQuery={chat,topicId:topic??null,operator:user,...(msg.reply_to_message?{promptMessageId:msg.reply_to_message.message_id}:{}),action:plainGroupTracking?"input:track":{$in:(Object.keys(inputPrompts) as InputKind[]).map(kind=>"input:"+kind)},expiresAt:{$gt:new Date()}};
    const pending=await db.collection("telegram_callbacks").findOne(replyQuery);
    if(!pending)return;
    const kind=String(pending.action).slice("input:".length) as InputKind;
    const input=kind==="track"?normalizedTracking:msg.text;
    const context:InputContext={orderId:pending.orderId,orderNumber:typeof pending.orderNumber==="string"?pending.orderNumber:undefined};
    const hasBoundOrder=Boolean(context.orderId||context.orderNumber);
    if(!validInput(kind,input,settings.users,hasBoundOrder)) {
      const example=kind==="track"&&hasBoundOrder?"نمونه: 0451234567":kind==="assign"&&hasBoundOrder?"نمونه: 496346732":kind==="note"&&hasBoundOrder?"نمونه: تماس با مشتری":kind==="issue"&&hasBoundOrder?"نمونه: کمبود کالا":inputPrompts[kind].example;
      await send("قالب ورودی درست نیست. "+example);
      return;
    }
    const consumed=await db.collection("telegram_callbacks").findOneAndDelete({_id:pending._id,...replyQuery});
    if(!consumed)return;
    boundOrder=context;
    const number=context.orderNumber??"";
    commandText="/"+kind+" "+(hasBoundOrder&&kind!=="order"&&kind!=="check"&&kind!=="prepare"&&kind!=="pack"&&kind!=="packed"&&kind!=="confirm"?number+" ":"")+msg.text.trim();
  }
  const [command,...args]=commandText.split(/\s+/);
  const cmd=command.split("@")[0].toLowerCase(), query=args.join(" ").slice(0,100);
  if(fullGroup&&!groupOperations&&(isGroupMutation(cmd)||(!command.startsWith("/")&&/^\d{4,80}$/.test(normalizeDigits(commandText))))) {
    await send("عملیات مدیریتی در این مقصد غیرفعال است. از گفت‌وگوی خصوصی استفاده کنید.");return;
  }
  if(cmd==="/track"&&args.length===2)args[1]=normalizeDigits(args[1]);
  if(cmd==="/start"&&/^p_[a-f0-9]{32}$/.test(args[0]??"")) {
    if(!group&&chat===user) {
      const continuation=await db.collection("telegram_callbacks").findOneAndDelete({_id:args[0].slice(2) as never,operator:user,action:{$in:[...(Object.keys(inputPrompts) as InputKind[]).map(kind=>"continue:"+kind),"continue:report","continue:attachment","continue:documents","continue:cancel_request","continue:return_request"]},expiresAt:{$gt:new Date()}});
      if(continuation) {
        if(continuation.action==="continue:cancel_request"||continuation.action==="continue:return_request") {
          if(!canOperate) {await send("دسترسی اپراتور لازم است.");return;}
          const order=await InvoiceModel.findById(continuation.orderId).lean();
          if(!order) {await send("سفارش یافت نشد.");return;}
          await requestConfirmation(order._id,String(continuation.action).slice("continue:".length));return;
        }
        if(continuation.action==="continue:documents") {
          if(!canOperate) {await send("دسترسی لازم است.");return;}
          await showDocumentMenu(continuation.orderId);return;
        }
        if(continuation.action==="continue:attachment") {
          const kind=continuation.documentKind as DocumentKind|undefined;
          if(!canPack||(kind&&(!canOperate||!documentKinds.includes(kind)))) {await send("دسترسی لازم است.");return;}
          await enqueuePrivateAttachment(db,String(continuation.orderId),user,settings,kind,continuation.gallery===true&&settings.gallery);
          await send("در صف ارسال ثبت شد.");return;
        }
        if(continuation.action==="continue:report") {
          if(!canOperate) {await send("دسترسی گزارش مالی لازم است.");return;}
          await send(await buildReport(new Date(Date.now()-86400000),new Date(),settings.reportFields),{reply_markup:returnKeyboard("reports")});return;
        }
        const kind=String(continuation.action).slice("continue:".length) as InputKind;
        const minimum=commandRole["/"+kind];
        if(minimum&&roleRank[role]<roleRank[minimum]) {
          await send("نقش فعلی شما اجازه ادامه این عملیات را نمی‌دهد.");return;
        }
        const context:InputContext={orderId:continuation.orderId,orderNumber:typeof continuation.orderNumber==="string"?continuation.orderNumber:undefined};
        if(kind==="shipment"&&continuation.shipmentList===true) {await listShipments();return;}
        const order=context.orderId
          ?await InvoiceModel.findById(context.orderId).lean()
          :context.orderNumber?await InvoiceModel.findOne({number:context.orderNumber}).lean():null;
        if((context.orderId||context.orderNumber)&&!order) {await send("سفارش یافت نشد");return;}
        if(order&&kind==="shipment") {await sendShipment(order as unknown as Order);return;}
        if(order&&kind==="check") {
          const view=await checklistView(db,token,chat,topic,user,order as unknown as Order);
          await send(view.text,{reply_markup:view.reply_markup});return;
        }
        if(order&&["track","note","issue","assign"].includes(kind)) {
          await promptPrivate(kind,{orderId:order._id,orderNumber:String(order.number)});return;
        }
        if(order&&(kind==="order"||context.orderNumber)) {
          await sendOrderDetails(order as unknown as Order);return;
        }
        if(kind!=="order"&&kind!=="check"&&context.orderNumber) {
          await promptPrivate(kind,context);return;
        }
        if(kind==="order"||kind==="check") {await send("سفارش یافت نشد");return;}
        await promptPrivate(kind,context);return;
      }
    }
    await send(menuPageText.home,{reply_markup:menuKeyboard(role,"home",group)});return;
  }
  if(cmd==="/help") {await send(menuPageText.help,{reply_markup:menuKeyboard(role,"help",group)});return;}
  if(cmd==="/start"||cmd==="/menu") {
    await send(menuPageText.home,{reply_markup:await homeKeyboard()});
    return;
  }
  const inputCommand=cmd.slice(1) as InputKind;
  if(Object.hasOwn(inputPrompts,inputCommand)) {
    const required=commandRole[cmd];
    if(required&&roleRank[role]<roleRank[required]) {
      await send("نقش شما اجازه این عملیات را نمی‌دهد.");return;
    }
    if(privateOnlyGroup) {
      const context:InputContext={...(args[0]&&!["search","find","shipment"].includes(inputCommand)?{orderNumber:args[0]}:{})};
      const url=await botPrivateLink(inputCommand,context);
      await send("برای حفظ حریم خصوصی، ادامهٔ این عملیات را در گفت‌وگوی خصوصی انجام دهید.",{reply_markup:{inline_keyboard:[[{text:"ادامه در گفت‌وگوی خصوصی",url}]]}});
      return;
    }
    if(!args.length) {
      await promptPrivate(inputCommand);return;
    }
    if(!validInput(inputCommand,args.join(" "),settings.users)) {
      await send("قالب فرمان درست نیست. "+inputPrompts[inputCommand].example);return;
    }
  }
  if(cmd==="/track"&&args.length===2&&/^[a-zA-Z0-9-]{4,80}$/.test(args[1])) {
    const order=boundOrder?.orderId?{_id:boundOrder.orderId}:await InvoiceModel.findOne({number:args[0]}).select("_id").lean();
    if(!order){await send("سفارش یافت نشد");return;}
    const result=await updateInvoiceProgress(String(order._id),"packaged-posted",{trackingCode:args[1],
      audit:{actor:"telegram:"+user,reason:"ثبت رهگیری از ربات"}});
    await writeTelegramAudit(db,{action:"tracking",orderId:order._id,user,chat,ok:result.ok,at:new Date()});
    const reasons:Record<string,string>={packing_checklist_incomplete:"چک‌لیست بسته‌بندی کامل نشده است. ابتدا آن را تکمیل کنید.",status_not_paid:"سفارش پرداخت نشده است.",invoice_frozen:"سفارش برای بررسی مسدود است.",invalid_progress_transition:"مرحله فعلی سفارش اجازه ثبت ارسال را نمی‌دهد.",tracking_code_required:"کد رهگیری معتبر وارد کنید."};
    await send(result.ok?"رهگیری ثبت شد":(reasons[(result as {reason?:string}).reason??""]??"ثبت رهگیری مجاز نیست؛ وضعیت سفارش را بررسی کنید."));return;
  }
  if(cmd==="/check") {
    const order=boundOrder?.orderId?await InvoiceModel.findById(boundOrder.orderId).lean():await InvoiceModel.findOne({number:args[0]}).lean();
    if(!order||order.status!=="paid") {await send("سفارش پرداخت‌شده یافت نشد");return;}
    const view=await checklistView(db,token,chat,topic,user,order as unknown as Order);
    await telegram(token,"sendMessage",{...target,text:view.text,parse_mode:"HTML",reply_markup:view.reply_markup});return;
  }
  if(cmd==="/confirm"&&query&&canOperate) {
    const order=await InvoiceModel.findOne({number:query}).select("_id").lean();
    if(!order){await send("سفارش یافت نشد");return;}
    const ok=await recordFulfillment(String(order._id),"confirmed","telegram:"+user);
    await send(ok?"سفارش تأیید شد":"تأیید مجاز نیست یا وضعیت سفارش تغییر کرده است");return;
  }
  if(cmd==="/prepare"&&query&&canPack) {
    const order=await InvoiceModel.findOne({number:query}).select("_id status").lean();
    if(!order){await send("سفارش یافت نشد");return;}
    if(order.status!=="paid"){await send("برای شروع آماده‌سازی، سفارش باید پرداخت‌شده باشد.");return;}
    const result=await updateInvoiceProgress(String(order._id),"in-progress",{
      expectedVersion:order.updatedAt?new Date(order.updatedAt).toISOString():undefined,
      audit:{actor:"telegram:"+user,reason:"شروع آماده‌سازی از ربات"},
    });
    await writeTelegramAudit(db,{action:"prepare",orderId:order._id,user,chat,ok:result.ok,at:new Date()});
    await send(result.ok?"آماده‌سازی سفارش شروع شد":"شروع آماده‌سازی مجاز نیست یا وضعیت سفارش تغییر کرده است");return;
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
    const order=boundOrder?.orderId?{_id:boundOrder.orderId}:await InvoiceModel.findOne({number:args[0]}).select("_id").lean();
    if(!order){await send("سفارش یافت نشد");return;}
    await InvoiceModel.updateOne({_id:order._id},{$push:{telegramEvents:{id:randomUUID(),kind:"processing_error",at:new Date()}}});
    await writeTelegramAudit(db,{action:"issue",orderId:order._id,user,chat,note:args.slice(1).join(" ").slice(0,250),at:new Date()});
    await send("گزارش مشکل ثبت شد");return;
  }
  if(cmd==="/note"&&args.length>1) {
    const order=boundOrder?.orderId?{_id:boundOrder.orderId}:await InvoiceModel.findOne({number:args[0]}).select("_id").lean();
    if(!order){await send("سفارش یافت نشد");return;}
    await writeTelegramAudit(db,{action:"note",orderId:order._id,user,chat,note:args.slice(1).join(" ").slice(0,250),at:new Date()});
    await send("یادداشت داخلی ثبت شد");return;
  }
  if(cmd==="/assign"&&args.length===2&&settings.users.includes(args[1])) {
    const order=boundOrder?.orderId?{_id:boundOrder.orderId}:await InvoiceModel.findOne({number:args[0]}).select("_id").lean();
    if(!order){await send("سفارش یافت نشد");return;}
    await db.collection("telegram_assignments").updateOne({_id:String(order._id) as never},{$set:{user:args[1],assignedBy:user,at:new Date()}},{upsert:true});
    await writeTelegramAudit(db,{action:"assign",orderId:order._id,user,assignee:args[1],chat,at:new Date()});
    await send("مسئول سفارش ثبت شد");return;
  }
  if(cmd==="/status"||cmd==="/settings") {
    if(cmd==="/settings") {
      const base=(process.env.STORE_PUBLIC_URL??"").replace(/\/$/,"");
      if(/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(base)) {
        await send("تنظیمات اتصال و نقش‌های ربات در پنل مدیریت نگهداری می‌شوند.",{reply_markup:{inline_keyboard:[[{text:"بازکردن پنل مدیریت",url:base+"/admin/telegram"}],[{text:"بازگشت به راهنما",callback_data:"menu:page:help"},{text:"منوی اصلی",callback_data:"menu:page:home"}]]}});return;
      }
    }
    await send(cmd==="/status"?"اتصال ربات فعال است. نقش شما: "+(role==="admin"?"مدیر":role==="operator"?"اپراتور":role==="packer"?"بسته‌بند":"مشاهده‌گر")+".":"اتصال فعال است. تنظیمات از پنل مدیریت انجام می‌شود.",{reply_markup:returnKeyboard("reports")});return;
  }
  if(cmd==="/stats"||cmd==="/report") {
    if(!canOperate) {await send("دسترسی گزارش مالی لازم است.");return;}
    if(group&&(!fullGroup||!groupOperations)) {await privateReport();return;}
    const start=new Date(Date.now()-86400000);
    await send(await buildReport(start,new Date(),settings.reportFields),{reply_markup:returnKeyboard("reports")});
    return;
  }
  if(cmd==="/order"&&query) {
    const order=await InvoiceModel.findOne({number:query}).lean();
    if(!order){await send("سفارش یافت نشد");return;}
    await sendOrderDetails(order as unknown as Order);return;
  }
  if((cmd==="/find"||cmd==="/shipment")&&query) {
    await searchOrders(normalizeTelegramQuery(query),cmd==="/shipment");return;
  }
  if(cmd==="/shipments") {
    if(privateOnlyGroup) {
      const url=await botPrivateLink("shipment",{shipmentList:true});
      await send("برای مشاهده مرسوله‌ها گفت‌وگوی خصوصی را باز کنید.",{reply_markup:{inline_keyboard:[[{text:"🚚 مرسوله‌های اخیر",url}]]}});return;
    }
    await listShipments();return;
  }
  if(cmd==="/search"&&query) {
    const escaped=normalizeTelegramQuery(query).replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
    const products=await ProductModel.find({$or:[{title:{$regex:escaped,$options:"i"}},{"variants.sku":{$regex:escaped,$options:"i"}},{"variants.barcode":{$regex:escaped,$options:"i"}}]}).select("title slug variants.sku").limit(10).lean();
    const lines=products.map(p=>"• <b>"+escapeHtml(p.title)+"</b>\n  "+escapeHtml(p.variants?.map(v=>v.sku).filter(Boolean).slice(0,3).join("، ")||p.slug));
    await send("🛍 <b>نتایج کالا</b>\n"+(lines.join("\n")||"کالایی پیدا نشد."),{reply_markup:returnKeyboard("find")});return;
  }
  const filters:Record<string,OrderListFilter>={"/orders":"orders","/pending":"pending","/paid":"paid","/packing":"packing","/shipped":"shipped","/delivered":"delivered","/canceled":"canceled","/refunded":"refunded"};
  if(Object.hasOwn(filters,cmd)) {await sendOrderList(filters[cmd]!);return;}
  if(cmd.startsWith("/"))await send("این فرمان شناخته‌شده نیست. برای دیدن فرمان‌ها /help را بفرستید.");
}
