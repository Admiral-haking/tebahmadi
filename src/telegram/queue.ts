import type { Db } from "mongodb";
import { createHash, randomUUID } from "node:crypto";
import { InvoiceModel } from "@/orders/models/Invoice";
import { orderEvents, eventLabels, escapeHtml, type Order, type EventKind } from "./order";
import { telegram } from "./api";
import { getConfig, type Settings } from "./config";
import { deliver } from "./worker";
import { runReports } from "./reports";
import type { DocumentKind } from "./documents";
import { redundantNotification } from "./notification-policy";
import { TelegramError, retryDelay } from "./api";
import { sendWithReceipt } from "./delivery-receipt";
import { canCoalesceNotification, isUrgentNotification, notificationSchedule, uniqueDestinations } from "./delivery-policy";
import { scanOrderIncidents } from '@/orders/services/operational-incidents';
import { scanStalledPaymentRequests } from '@/payments/payment-review';
import { orderCorrelationId } from '@/orders/services/order-correlation';
import { enqueueCustomerNotices, deliverCustomerNotices } from './customer-notifications';
import { groupAllowsOperations } from './group-policy';

export function jobId(orderId:string,eventId:string,destination:number) {
  return createHash("sha256").update(JSON.stringify([orderId,eventId,destination])).digest("hex");
}
// The invoice collection remains the source of truth. Persisted progress history and
// payment timestamps allow repeated scans to recover jobs after an interruption.
export async function reconcile(db:Db,settings:Settings,enabledAt:Date) {
  const started=new Date();
  const checkpoint=await db.collection("telegram_settings").findOne({_id:"main" as never},{projection:{scanAt:1}});
  const since=new Date(Math.max(enabledAt.getTime(),new Date(checkpoint?.scanAt??enabledAt).getTime()-120000));
  const jobs=db.collection("telegram_outbox");
  const cursor=InvoiceModel.find({updatedAt:{$gte:since}}).sort({_id:1}).lean().cursor();
  let count=0;
  for await (const raw of cursor) {
    const o=raw as unknown as Order;
    const events=orderEvents(o);
    await enqueueCustomerNotices(db,o,raw.userId,events.filter(e=>new Date(e.at)>=enabledAt&&new Date(e.at).getTime()>=started.getTime()-settings.retentionDays*86400000));
    for(const [sequence,ev] of events.entries()) {
      if(!settings.events.includes(ev.kind)||new Date(ev.at)<enabledAt||new Date(ev.at).getTime()<started.getTime()-settings.retentionDays*86400000)continue;
      if(redundantNotification(ev.kind,ev.at,events,settings.events,settings.routes)) {
        // Also cancel unsent jobs created by an older worker.
        for(let destination=0;destination<settings.destinations.length;destination++) {
          const id=jobId(String(o._id),ev.id,destination);
          await jobs.updateOne({_id:id as never,state:"ready"},{$set:{state:"canceled"}});
        }
        continue;
      }
      const primary=settings.routes[ev.kind]??0;
      const destinations=new Set([primary,...settings.destinations.flatMap((dest,index)=>dest.mirrorNotifications?[index]:[])]);
      for(const destination of uniqueDestinations(settings.destinations,[...destinations])) {
        const dest=settings.destinations[destination];
        if(!dest)continue;
        const id=jobId(String(o._id),ev.id,destination);
        const schedule=notificationSchedule(ev.kind,new Date(),settings);
        const r=await jobs.updateOne({_id:id as never},{$setOnInsert:{orderId:o._id,correlationId:orderCorrelationId(o._id),eventId:ev.id,kind:ev.kind,amount:ev.amount,reason:ev.reason,sequence,eventAt:new Date(ev.at),destination,chatId:dest.chatId,topicId:dest.topicId??null,state:"ready",attempts:0,nextAt:schedule.nextAt,digest:schedule.digest,createdAt:new Date()}},{upsert:true});
        count+=r.upsertedCount;
      }
    }
  }
  await db.collection("telegram_settings").updateOne({_id:"main" as never},{$set:{scanAt:started}});
  return count;
}
export async function enqueueManual(db:Db,orderId:string,kind:EventKind,settings:Settings,overrideDestination?:number,imagesOnly=false,documentKind?:DocumentKind,gallery=false) {
  const destination=overrideDestination??settings.routes[kind]??0, dest=settings.destinations[destination];
  if(!dest)throw Error("No destination");
  const id=jobId(orderId,randomUUID(),destination);
  await db.collection("telegram_outbox").insertOne({_id:id as never,orderId:new (await import("mongodb")).ObjectId(orderId),kind,imagesOnly,gallery,documentKind,manual:true,sequence:999999,eventAt:new Date(),destination,chatId:dest.chatId,topicId:dest.topicId??null,state:"ready",attempts:0,nextAt:new Date(),createdAt:new Date()});
  return id;
}
export async function enqueuePrivateAttachment(db:Db,orderId:string,user:string,settings:Settings,documentKind?:DocumentKind,gallery=false) {
  const allowed=documentKind?['operator','admin']:['packer','operator','admin'];
  if(!settings.users.includes(user)||!allowed.includes(settings.roles[user]??'viewer'))throw Error('Attachment access required');
  const id=jobId(orderId,randomUUID(),-1);
  await db.collection('telegram_outbox').insertOne({_id:id as never,orderId:new (await import('mongodb')).ObjectId(orderId),
    kind:'created',imagesOnly:!documentKind,gallery,documentKind,manual:true,privateOperatorId:user,
    destination:-1,chatId:user,topicId:null,sequence:999999,eventAt:new Date(),state:'ready',attempts:0,nextAt:new Date(),createdAt:new Date()});
  return id;
}
export async function runTelegram(db:Db) {
  const {settings,token,enabledAt}=await getConfig(db);
  if(!settings.enabled||!token||!enabledAt)return {processed:0,queued:0};
  const control=db.collection("telegram_settings");
  const circuit=await control.findOne({_id:"main" as never},{projection:{circuitUntil:1}});
  if(circuit?.circuitUntil&&new Date(circuit.circuitUntil)>new Date())return {processed:0,queued:0,circuitOpen:true};
  const locks=db.collection("telegram_locks"), owner=randomUUID(), now=new Date();
  const lock=await locks.findOneAndUpdate({_id:"worker" as never,$or:[{until:{$lte:now}},{owner}]},{$set:{owner,until:new Date(Date.now()+90000)}},{upsert:true,returnDocument:"after"}).catch((e:unknown)=>{if((e as {code?:number}).code===11000)return null;throw e;});
  if(!lock)return {processed:0,queued:0,busy:true};
  let processed=0,networkFailures=0,failedJobs=0;
  const heartbeat=setInterval(()=>{void locks.updateOne({_id:"worker" as never,owner},{$set:{until:new Date(Date.now()+90000)}}).catch(()=>{});},20000);
  try {
    await scanStalledPaymentRequests();
    await scanOrderIncidents();
    const queued=await reconcile(db,settings,new Date(enabledAt));
    await deliverCustomerNotices(db,token);
    const jobs=db.collection("telegram_outbox");
    for(let i=0;i<8;i++) {
      const renewed=await locks.updateOne({_id:"worker" as never,owner,until:{$gt:new Date()}},{$set:{until:new Date(Date.now()+90000)}});
      if(!renewed.modifiedCount)break;
      // Preserve order for a given invoice even while an earlier job is backing off.
      const candidate=await jobs.find({state:{$in:["ready","working"]},nextAt:{$lte:new Date()}}).sort({eventAt:1,sequence:1,_id:1}).limit(50).toArray();
      let job:typeof candidate[number]|undefined;
      let deferred=0;
      for(const c of candidate) {
        const earlier=await jobs.findOne({orderId:c.orderId,state:{$in:["ready","working"]},
          ...(isUrgentNotification(c.kind as EventKind)?{digest:{$ne:true}}:{}),
          $or:[{eventAt:{$lt:c.eventAt}},{eventAt:c.eventAt,sequence:{$lt:c.sequence}},{eventAt:c.eventAt,sequence:c.sequence,_id:{$lt:c._id}}]},
          {projection:{nextAt:1},sort:{eventAt:1,sequence:1,_id:1}});
        if(!earlier){job=c;break;}
        // A delayed job must not fill the candidate window with its later
        // siblings and starve unrelated orders. Keep the order dependency and
        // make those siblings eligible when their predecessor can be retried.
        const nextAt=new Date(Math.max(Date.now()+1000,new Date(earlier.nextAt??0).getTime()+1000));
        const moved=await jobs.updateOne({_id:c._id,state:c.state,nextAt:{$lte:new Date()}},{$set:{nextAt}});
        deferred+=moved.modifiedCount;
      }
      if(!job) {if(deferred)continue;break;}
      const dest=settings.destinations[job.destination as number];
      const privateOperator=typeof job.privateOperatorId==='string'?job.privateOperatorId:null;
      const privateRoles=job.documentKind?['operator','admin']:['packer','operator','admin'];
      const privateAllowed=privateOperator&&job.manual&&job.chatId===privateOperator&&!job.topicId&&settings.users.includes(privateOperator)&&
        privateRoles.includes(settings.roles[privateOperator]??'viewer');
      const sensitiveGroupAttachment=Number(job.chatId)<0&&(job.documentKind||job.imagesOnly);
      // Never send to a destination removed or changed since enqueueing.
      if((privateOperator?!privateAllowed:!dest||dest.chatId!==job.chatId||(dest.topicId??null)!==job.topicId)||
        (sensitiveGroupAttachment&&(!dest?.showCustomerDetails||!groupAllowsOperations(dest)))||
        (!job.manual&&!settings.events.includes(job.kind))) {
        await jobs.updateOne({_id:job._id},{$set:{state:"canceled"}});continue;
      }
      await jobs.updateOne({_id:job._id},{$set:{state:"working",nextAt:new Date(Date.now()+90000)},$inc:{attempts:1}});
      const deliveryStart=Date.now();
      try {
        const nearby=job.manual||job.digest?[]:await jobs.find({
          orderId:job.orderId,chatId:job.chatId,topicId:job.topicId,manual:{$ne:true},digest:{$ne:true},
          state:"ready",nextAt:{$lte:new Date()},_id:{$ne:job._id},
          eventAt:{$gte:new Date(new Date(job.eventAt).getTime()),$lte:new Date(new Date(job.eventAt).getTime()+15000)},
        }).sort({eventAt:1,sequence:1}).limit(49).toArray();
        const combined=nearby.filter(item=>canCoalesceNotification(
          job as unknown as Parameters<typeof canCoalesceNotification>[0],item as unknown as Parameters<typeof canCoalesceNotification>[1],
        )&&settings.events.includes(item.kind as EventKind)&&
          settings.destinations[item.destination as number]?.chatId===item.chatId);
        const digest=job.digest&&!job.manual
          ? await jobs.find({orderId:job.orderId,chatId:job.chatId,topicId:job.topicId,digest:true,manual:{$ne:true},
              state:{$in:["ready","working"]},nextAt:{$lte:new Date()},_id:{$ne:job._id}}).sort({eventAt:1,sequence:1}).limit(49).toArray()
          : [];
        if(digest.length>0) {
          digest.unshift(job);
          const labels=[...new Set(digest.map(item=>eventLabels[item.kind as EventKind]??String(item.kind)))];
          const invoice=await InvoiceModel.findById(job.orderId).select("number").lean();
          await sendWithReceipt(db,job._id,"digest",token,"sendMessage",{chat_id:job.chatId,...(job.topicId?{message_thread_id:job.topicId}:{}),
            text:"خلاصه تغییرات سفارش <code>"+escapeHtml(invoice?.number??String(job.orderId))+"</code>\n"+labels.join(" · "),parse_mode:"HTML"});
          await jobs.updateMany({_id:{$in:digest.map(item=>item._id)},state:{$in:["ready","working"]}},
            {$set:{state:"sent",sentAt:new Date(),expiresAt:new Date(Date.now()+settings.retentionDays*86400000)}});
        } else {
          await deliver(db,token,settings,{...job,coalescedKinds:combined.map(item=>item.kind)});
          if(combined.length)await jobs.updateMany({_id:{$in:combined.map(item=>item._id)},state:"ready"},
            {$set:{state:"sent",sentAt:new Date(),expiresAt:new Date(Date.now()+settings.retentionDays*86400000),coalescedInto:job._id}});
        }
        networkFailures=0;
        await jobs.updateOne({_id:job._id},{$set:{state:"sent",sentAt:new Date(),durationMs:Date.now()-deliveryStart,expiresAt:new Date(Date.now()+settings.retentionDays*86400000)}});
      } catch(e) {
        failedJobs++;
        const attempts=Number(job.attempts??0)+1;
        const code=e instanceof TelegramError?e.code:503;
        const pending=await jobs.findOne({_id:job._id},{projection:{deliveryPending:1}});
        const uncertain=Boolean(pending?.deliveryPending&&Object.keys(pending.deliveryPending).length);
        const dead=uncertain||attempts>=10||(code>=400&&code<500&&code!==429);
        await jobs.updateOne({_id:job._id},{$set:{state:dead?"dead":"ready",errorCode:code,nextAt:new Date(Date.now()+retryDelay(attempts,e instanceof TelegramError?e.retryAfter:undefined))}});
        if(code>=500)networkFailures++;
        if(code===429||networkFailures>=3) {
          const delay=code===429?retryDelay(1,e instanceof TelegramError?e.retryAfter:undefined):60000;
          await control.updateOne({_id:"main" as never},{$set:{circuitUntil:new Date(Date.now()+delay)}});
          break;
        }
      }
      processed++;
      await new Promise(resolve=>setTimeout(resolve,1100));
    }
    if(networkFailures===0)await runReports(db,token,settings);
    await db.collection("telegram_settings").updateOne({_id:"main" as never},{$set:{lastRun:new Date(),...(networkFailures===0&&failedJobs===0?{lastSuccessAt:new Date()}:{} )}});
    return {processed,queued};
  } finally { clearInterval(heartbeat); await locks.deleteOne({_id:"worker" as never,owner}); }
}
