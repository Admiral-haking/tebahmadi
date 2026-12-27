import type { Db } from "mongodb";
import { orderCorrelationId } from '@/orders/services/order-correlation';

export function auditExpiry(at:Date,days:number) {
  if(!Number.isInteger(days)||days<30||days>3650)return undefined;
  return new Date(at.getTime()+days*86400000);
}

export async function writeTelegramAudit(db:Db,entry:Record<string,unknown>) {
  const [config,operator]=await Promise.all([
    db.collection("telegram_settings").findOne({_id:"main" as never},{projection:{"settings.auditRetentionDays":1}}),
    typeof entry.user==="string"
      ? db.collection("telegram_operators").findOne({_id:entry.user as never},{projection:{name:1}})
      : Promise.resolve(null),
  ]);
  const at=entry.at instanceof Date?entry.at:new Date();
  const expiresAt=auditExpiry(at,Number(config?.settings?.auditRetentionDays??0));
  await db.collection("telegram_audit").insertOne({...entry,
    ...(entry.orderId?{correlationId:orderCorrelationId(entry.orderId)}:{}),
    ...(operator?.name?{actorName:operator.name}:{}),at,...(expiresAt?{expiresAt}:{})});
}
