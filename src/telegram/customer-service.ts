import { createHash, randomBytes } from 'node:crypto';
import type { Db } from 'mongodb';
import { Types } from 'mongoose';
import { InvoiceModel } from '@/orders/models/Invoice';
import UserModel from '@/models/User';
import { createSupportTicket } from '@/support/services/ticket-service';
import { tapinOperationalStatus } from '@/services/tapin/operational-status';
import { tapinStatusLabel } from '@/services/tapin/statuses';
import { postalTrackingUrl } from '@/services/tapin/tracking-link';
import { createCustomerLink, linkedCustomerId, confirmCustomerLink } from './customer-link';
import { escapeHtml, type Order } from './order';
import { orderItemsPage } from './order-presentation';
import { customerTrackingPage } from './customer-tracking';
import { telegram } from './api';
import { publicShopOrigin } from './shop-domain';

type Context = { db: Db; token: string; user: string; chat: string; text?: string; messageId?:number; callback?: { id: string; data?: string; message?:{message_id?:number} } };
const commands = new Set(['/connect', '/connectconfirm', '/myorders', '/myorder', '/trackorder', '/support', '/cancelorder', '/returnorder', '/notifications']);
const number = (value: string) => value.trim().replace(/[۰-۹٠-٩]/g, c => String(c.charCodeAt(0) - (c >= '۰' ? 0x6f0 : 0x660))).toUpperCase();

export async function handleCustomerService(ctx: Context) {
  const [command = '', ...args] = (ctx.text ?? '').trim().split(/\s+/);
  const callback = ctx.callback?.data?.match(/^customer:([a-f0-9]{32})$/);
  if (!commands.has(command) && !callback) return false;
  const send = (text: string, extra: Record<string, unknown> = {}) => telegram(ctx.token, 'sendMessage', {
    chat_id: ctx.chat, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra,
  });
  const display = async (text:string, extra:Record<string,unknown>={}) => {
    const messageId=ctx.messageId??ctx.callback?.message?.message_id;
    if(messageId) {
      try {
        return await telegram(ctx.token,'editMessageText',{chat_id:ctx.chat,message_id:messageId,text,
          parse_mode:'HTML',disable_web_page_preview:true,reply_markup:{inline_keyboard:[]},...extra});
      } catch(error) {
        const failure=error as {code?:number;unchanged?:boolean};
        if(failure.unchanged)return;
        // A network error may have applied the edit. Avoid a duplicate message.
        if(failure.code!==400)throw error;
      }
    }
    return send(text,extra);
  };
  if (ctx.chat !== ctx.user || !/^\d{1,20}$/.test(ctx.user)) return true;
  const answer = async (text?: string) => {
    if (ctx.callback) await telegram(ctx.token, 'answerCallbackQuery', { callback_query_id: ctx.callback.id, ...(text ? { text, show_alert: true } : {}) });
  };
  if (command === '/connect') {
    const origin = publicShopOrigin(process.env.STORE_PUBLIC_URL);
    if (!origin) { await send('نشانی اتصال فروشگاه تنظیم نشده است. با پشتیبانی تماس بگیرید.'); return true; }
    const token = await createCustomerLink(ctx.db, ctx.user);
    await display('برای مشاهده سفارش‌های خود، وارد حساب فروشگاه شوید و اتصال تلگرام را تأیید کنید. برای دریافت پیام وضعیت پرداخت و ارسال، <code>/notifications on</code> را بفرستید. پیوند تا ۱۰ دقیقه معتبر است.', {
      reply_markup: { inline_keyboard: [[{ text: 'اتصال به حساب فروشگاه', url: origin + '/telegram/connect?token=' + token }]] },
    });
    return true;
  }
  if (command === '/connectconfirm') {
    const ok = await confirmCustomerLink(ctx.db, ctx.user, args[0] ?? '');
    await send(ok ? 'حساب متصل شد. برای دیدن سفارش‌ها /myorders را بفرستید.' : 'برای اتصال دوباره /connect را بفرستید.');
    return true;
  }
  const userId = await linkedCustomerId(ctx.db, ctx.user);
  if (!userId || !await UserModel.exists({ _id: userId })) {
    await answer('ابتدا حساب فروشگاه را متصل کنید.');
    await send('برای حفظ حریم خصوصی، ابتدا با <code>/connect</code> حساب فروشگاه را متصل کنید.');
    return true;
  }
  if(command==='/notifications') {
    const enabled=args[0]?.toLowerCase();
    if(enabled!=='on'&&enabled!=='off') {
      await send('برای تغییر پیام‌های وضعیت، <code>/notifications on</code> یا <code>/notifications off</code> را بفرستید.');
    } else {
      await ctx.db.collection('telegram_customer_links').updateOne({_id:ctx.user as never,userId},
        {$set:{notificationsEnabled:enabled==='on',notificationsChangedAt:new Date()}});
      await send(enabled==='on'?'پیام‌های وضعیت فعال شدند.':'پیام‌های وضعیت غیرفعال شدند.');
    }
    return true;
  }
  const makeButton=async(action:string,extra:Record<string,unknown>,label:string)=>{
    const nonce=randomBytes(16).toString('hex');
    await ctx.db.collection('telegram_callbacks').insertOne({
      _id:nonce as never,action,operator:ctx.user,chat:ctx.chat,...extra,expiresAt:new Date(Date.now()+3600000),
    });
    return {text:label,callback_data:'customer:'+nonce};
  };
  const showOrders=async(page:number)=>{
    const found=await InvoiceModel.find({userId}).sort({createdAt:-1,_id:-1}).skip(page*10).limit(11).select('number status').lean();
    const orders=found.slice(0,10);
    const rows: Array<Array<{ text: string; callback_data: string }>> = [];
    for (const order of orders) {
      rows.push([await makeButton('customer_order',{orderId:order._id},String(order.number))]);
    }
    const nav=[];
    if(page>0)nav.push(await makeButton('customer_page',{page:page-1},'قبلی'));
    if(found.length>10)nav.push(await makeButton('customer_page',{page:page+1},'بعدی'));
    if(nav.length)rows.push(nav);
    await display(orders.length ? 'آخرین سفارش‌های حساب شما را انتخاب کنید.' : 'هنوز سفارشی برای این حساب ثبت نشده است.',
      { reply_markup: { inline_keyboard: rows } });
  };
  if (command === '/myorders') {
    await showOrders(0);
    return true;
  }
  let orderId: unknown;
  let action:string|undefined;
  let itemPage=0;
  if (callback) {
    const ref = await ctx.db.collection('telegram_callbacks').findOne({
      _id: callback[1] as never, action:{$in:['customer_order','customer_page','customer_items','customer_tracking','customer_cancel','customer_return','customer_cancel_confirm','customer_return_confirm']},
      operator: ctx.user, chat: ctx.chat, expiresAt: { $gt: new Date() },
    });
    if (!ref) { await answer('این گزینه منقضی شده است.'); return true; }
    if(ref.action==='customer_page') {
      await answer();
      await showOrders(Number.isInteger(ref.page)&&ref.page>=0&&ref.page<=10000?ref.page:0);
      return true;
    }
    orderId = ref.orderId;
    action=String(ref.action);
    if(Number.isInteger(ref.page)&&ref.page>=0&&ref.page<10000)itemPage=Number(ref.page);
    await answer();
  }
  if (command === '/support' && !args.length) {
    await display('برای ثبت درخواست، <code>/support متن درخواست</code> را بفرستید.');
    return true;
  }
  if (command === '/support') {
    const message = args.join(' ').slice(0, 1000);
    if (message.length < 10) { await send('شرح درخواست را با حداقل ۱۰ نویسه بفرستید.'); return true; }
    const user = await UserModel.findById(userId).select('phone fname lname').lean();
    if (!user) return true;
    const ticket = await createSupportTicket({ title: 'درخواست از تلگرام', message, category: 'general', priority: 'normal',
      userId: new Types.ObjectId(userId), contactPhone: user.phone, requesterName: [user.fname, user.lname].filter(Boolean).join(' ') });
    await send('درخواست پشتیبانی ثبت شد. شماره پیگیری <code>' + escapeHtml(ticket.ticketNumber) + '</code>');
    return true;
  }
  const orderNumber = number(args[0] ?? '');
  if (!orderId && !/^INV-[A-Z0-9-]{3,80}$/.test(orderNumber)) {
    await send('شماره سفارش را پس از فرمان بفرستید یا <code>/myorders</code> را باز کنید.');
    return true;
  }
  // Every lookup includes the linked website user, including old callback buttons.
  const order = await InvoiceModel.findOne({ userId, ...(orderId ? { _id: orderId } : { number: orderNumber }) })
    .select('number status progress tapinShipment lines').lean();
  if (!order) { await send('سفارش در حساب شما پیدا نشد.'); return true; }
  if(action==='customer_tracking') {
    const view=customerTrackingPage(order as unknown as Order,itemPage);
    const nav=[];
    if(view.page>0)nav.push(await makeButton('customer_tracking',{orderId:order._id,page:view.page-1},'قبلی'));
    if(view.hasNext)nav.push(await makeButton('customer_tracking',{orderId:order._id,page:view.page+1},'بعدی'));
    await display(view.text,{reply_markup:{inline_keyboard:[...(nav.length?[nav]:[]),
      [await makeButton('customer_order',{orderId:order._id},'بازگشت به سفارش')]]}});
    return true;
  }
  if(action==='customer_items') {
    const current=itemPage;
    const view=orderItemsPage(order as unknown as Order,current);
    const nav=[];
    if(current>0)nav.push(await makeButton('customer_items',{orderId:order._id,page:current-1},'قبلی'));
    if(view.hasNext)nav.push(await makeButton('customer_items',{orderId:order._id,page:current+1},'بعدی'));
    await display(view.text,{reply_markup:{inline_keyboard:[...(nav.length?[nav]:[]),
      [await makeButton('customer_order',{orderId:order._id},'بازگشت به سفارش')]]}});
    return true;
  }
  if(action==='customer_cancel'||action==='customer_return') {
    const cancel=action==='customer_cancel';
    const button=await makeButton(cancel?'customer_cancel_confirm':'customer_return_confirm',{orderId:order._id},'تأیید ثبت درخواست');
    await send('درخواست برای بررسی ثبت شود؟',{reply_markup:{inline_keyboard:[[button]]}});
    return true;
  }
  if (command === '/cancelorder' || command === '/returnorder' || action==='customer_cancel_confirm'||action==='customer_return_confirm') {
    const cancel=command==='/cancelorder'||action==='customer_cancel_confirm';
    const kind = cancel ? 'cancellation_requested' : 'return_requested';
    const allowed = cancel
      ? ['draft', 'pending', 'paid'].includes(order.status) && !['packaged-posted', 'order-finished'].includes(order.progress?.current ?? '')
      : order.status === 'paid' && order.progress?.current === 'order-finished';
    if (!allowed) { await send('در وضعیت فعلی سفارش، این درخواست قابل ثبت نیست.'); return true; }
    const requestId = new Types.ObjectId(createHash('sha256').update(String(order._id) + ':' + kind).digest('hex').slice(0, 24));
    const result = await ctx.db.collection('telegram_requests').updateOne(
      { _id: requestId as never },
      { $setOnInsert: { orderId: order._id, userId, actor: ctx.user, source: 'customer', kind, state: 'pending', createdAt: new Date() } }, { upsert: true },
    );
    const eventId = 'customer:' + kind + ':' + String(order._id);
    await InvoiceModel.updateOne({ _id: order._id, userId, 'telegramEvents.id': { $ne: eventId } }, {
      $push: { telegramEvents: { id: eventId, kind, at: new Date() } },
    });
    await send(result.upsertedCount ? 'درخواست برای بررسی ثبت شد.' : 'این درخواست قبلاً ثبت شده است.');
    return true;
  }
  const shipment = order.tapinShipment;
  const postal = shipment ? tapinOperationalStatus(shipment.status, shipment.statusHistory ?? []) : null;
  const code = shipment?.barcode || order.progress?.packagedPostedTrackingNumber;
  const lines = ['🛍 <b>سفارش <code>' + escapeHtml(order.number) + '</code></b>',
    'پرداخت · ' + escapeHtml(({ paid: 'پرداخت‌شده', pending: 'در انتظار پرداخت', canceled: 'لغوشده', refunded: 'بازپرداخت‌شده', draft: 'پیش‌نویس' } as Record<string, string>)[order.status] ?? 'نامشخص')];
  if (postal !== null) lines.push('وضعیت پستی · ' + escapeHtml(tapinStatusLabel(postal)));
  else lines.push('آماده‌سازی · ' + escapeHtml(({ 'in-progress': 'در حال آماده‌سازی', 'packaged-posted': 'ارسال‌شده', 'order-finished': 'تحویل‌شده' } as Record<string, string>)[order.progress?.current ?? ''] ?? 'در انتظار آماده‌سازی'));
  if (code) lines.push('کد رهگیری · <code>' + escapeHtml(code) + '</code>');
  if (shipment?.syncedAt) lines.push('آخرین همگام‌سازی · ' + escapeHtml(new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'short', timeStyle: 'short' }).format(new Date(shipment.syncedAt))));
  const buttons=[];
  buttons.push(await makeButton('customer_items',{orderId:order._id,page:0},'مشاهده اقلام سفارش'));
  buttons.push(await makeButton('customer_tracking',{orderId:order._id,page:0},'مراحل ارسال'));
  if(['draft','pending','paid'].includes(order.status)&&!['packaged-posted','order-finished'].includes(order.progress?.current??''))
    buttons.push(await makeButton('customer_cancel',{orderId:order._id},'درخواست لغو'));
  if(order.status==='paid'&&order.progress?.current==='order-finished')
    buttons.push(await makeButton('customer_return',{orderId:order._id},'درخواست مرجوعی'));
  if(code&&code.length<=256) {
    await display(lines.join('\n'),{reply_markup:{inline_keyboard:[
      [{text:'کپی کد رهگیری',copy_text:{text:code}}],
      ...(postalTrackingUrl(code)?[[{text:'سامانه رهگیری پست',url:postalTrackingUrl(code)}]]:[]),
      ...(buttons.length?[buttons]:[]),
    ]}});
  } else await display(lines.join('\n'),{reply_markup:{inline_keyboard:buttons.length?[buttons]:[]}});
  return true;
}
