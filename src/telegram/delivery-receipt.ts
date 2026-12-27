import type { Db } from "mongodb";
import { telegram, TelegramError } from "./api";

type ReceiptMessage={message_id:number;photo?:Array<{file_id:string}>};
type JobId=unknown;

// Telegram does not accept idempotency keys. A pending attempt after a crash
// has an unknown outcome and must be reviewed before it can be sent again.
export async function sendWithReceipt<T extends ReceiptMessage|ReceiptMessage[]>(
  db:Db,jobId:JobId,key:string,token:string,method:string,body:Record<string,unknown>|FormData,
  collection:"telegram_outbox"|"telegram_reports"|"telegram_customer_outbox"="telegram_outbox",
):Promise<T> {
  if(!/^[a-z0-9_]+$/.test(key))throw Error("Invalid receipt key");
  const jobs=db.collection(collection);
  const existing=await jobs.findOne({_id:jobId as never},{projection:{deliveryReceipts:1,deliveryPending:1}});
  const receipt=existing?.deliveryReceipts?.[key];
  if(receipt)return receipt as T;
  if(existing?.deliveryPending?.[key])throw new TelegramError(409);
  const marked=await jobs.updateOne({_id:jobId as never,["deliveryPending."+key]:{$exists:false}},
    {$set:{["deliveryPending."+key]:new Date()}});
  if(!marked.matchedCount)throw new TelegramError(409);
  let result:T;
  try {result=await telegram<T>(token,method,body);}
  catch(error) {
    // Explicit API rejection means no message was accepted. Network and
    // server failures remain uncertain, including a timeout after acceptance.
    if(error instanceof TelegramError&&error.code>=400&&error.code<500)
      await jobs.updateOne({_id:jobId as never},{$unset:{["deliveryPending."+key]:""}});
    throw error;
  }
  const minimal=(message:ReceiptMessage):ReceiptMessage=>({
    message_id:message.message_id,...(message.photo?{photo:message.photo.map(p=>({file_id:p.file_id}))}:{}),
  });
  const saved=Array.isArray(result)?result.map(minimal):minimal(result);
  await jobs.updateOne({_id:jobId as never},{$set:{["deliveryReceipts."+key]:saved},$unset:{["deliveryPending."+key]:""}});
  return result;
}
