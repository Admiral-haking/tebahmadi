import type { Db } from "mongodb";

export function auditExpiry(at:Date,days:number) {
  if(!Number.isInteger(days)||days<30||days>3650)return undefined;
  return new Date(at.getTime()+days*86400000);
}

export async function writeTelegramAudit(db:Db,entry:Record<string,unknown>) {
  const config=await db.collection("telegram_settings").findOne({_id:"main" as never},{projection:{"settings.auditRetentionDays":1}});
  const at=entry.at instanceof Date?entry.at:new Date();
  const expiresAt=auditExpiry(at,Number(config?.settings?.auditRetentionDays??0));
  await db.collection("telegram_audit").insertOne({...entry,at,...(expiresAt?{expiresAt}:{})});
}
