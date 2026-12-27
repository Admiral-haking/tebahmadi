import { createHash } from 'node:crypto';
import type { Db } from 'mongodb';
import type { Order, OrderEvent } from './order';
import { escapeHtml } from './order';
import { sendWithReceipt } from './delivery-receipt';
import { TelegramError, retryDelay } from './api';

const labels:Partial<Record<OrderEvent['kind'],string>>={
  paid:'پرداخت سفارش موفق بود', payment_failed:'پرداخت سفارش ناموفق بود',
  shipped:'سفارش به مرحله ارسال رسید', delivered:'سفارش تحویل شد',
};
export function customerNoticeId(orderId:unknown,eventId:string) {
  return createHash('sha256').update(JSON.stringify([String(orderId),eventId,'customer'])).digest('hex');
}
// Only the verified website-to-Telegram link identifies the recipient.
export async function enqueueCustomerNotices(db:Db,order:Order,userId:unknown,events:OrderEvent[]) {
  if(!userId)return;
  const relevant=events.filter(event=>Boolean(labels[event.kind]));
  if(!relevant.length)return;
  const link=await db.collection('telegram_customer_links').findOne({userId:String(userId),notificationsEnabled:true});
  if(!link||!/^\d{1,20}$/.test(String(link._id)))return;
  for(const event of relevant) {
    if(!labels[event.kind])continue;
    if(link.notificationsChangedAt&&new Date(event.at)<new Date(link.notificationsChangedAt))continue;
    await db.collection('telegram_customer_outbox').updateOne({_id:customerNoticeId(order._id,event.id) as never},
      {$setOnInsert:{orderId:order._id,userId:String(userId),chatId:String(link._id),kind:event.kind,
        number:order.number,state:'ready',attempts:0,nextAt:new Date(),createdAt:new Date()}},{upsert:true});
  }
}

export async function deliverCustomerNotices(db:Db,token:string) {
  const jobs=db.collection('telegram_customer_outbox');
  const ready=await jobs.find({state:{$in:['ready','working']},nextAt:{$lte:new Date()}}).sort({createdAt:1}).limit(8).toArray();
  for(const job of ready) {
    const claimed=await jobs.updateOne({_id:job._id,state:job.state,nextAt:job.nextAt},
      {$set:{state:'working',nextAt:new Date(Date.now()+90000)},$inc:{attempts:1}});
    if(!claimed.modifiedCount)continue;
    const link=await db.collection('telegram_customer_links').findOne({
      _id:job.chatId as never,userId:job.userId,notificationsEnabled:true,
    });
    const label=labels[job.kind as OrderEvent['kind']];
    if(!link||!label){await jobs.updateOne({_id:job._id},{$set:{state:'canceled'}});continue;}
    try {
      await sendWithReceipt(db,job._id,'message',token,'sendMessage',{
        chat_id:job.chatId,text:escapeHtml(label)+'\nسفارش <code>'+escapeHtml(job.number)+'</code>\nبرای جزئیات /myorders را بفرستید.',parse_mode:'HTML',
      },'telegram_customer_outbox');
      await jobs.updateOne({_id:job._id},{$set:{state:'sent',sentAt:new Date(),expiresAt:new Date(Date.now()+30*86400000)}});
    } catch(error) {
      const current=await jobs.findOne({_id:job._id},{projection:{deliveryPending:1}});
      const uncertain=Boolean(current?.deliveryPending?.message);
      const code=error instanceof TelegramError?error.code:503;
      const dead=uncertain||(code>=400&&code<500&&code!==429)||Number(job.attempts??0)>=9;
      await jobs.updateOne({_id:job._id},{$set:{state:dead?'dead':'ready',errorCode:code,
        nextAt:new Date(Date.now()+retryDelay(Number(job.attempts??0)+1,error instanceof TelegramError?error.retryAfter:undefined))}});
    }
  }
}
