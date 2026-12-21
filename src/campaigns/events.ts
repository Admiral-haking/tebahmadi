import { createHash } from "node:crypto";
import type { Db } from "mongodb";
import { activeFilter } from "./catalog";

export const campaignEventTypes = [
  "landing_view",
  "fortune_read",
  "campaign_view",
  "reward_impression",
  "reward_selected",
  "reward_removed",
  "checkout_started",
] as const;
export type CampaignEventType = (typeof campaignEventTypes)[number];

export function visitorDigest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function persistCampaignEvent(
  db: Db,
  input: { slug: string; visitor: string; event: CampaignEventType; reward?: string; pool?: string },
  now = new Date(),
) {
  return persistCampaignEvents(db,{slug:input.slug,visitor:input.visitor,pool:input.pool,events:[{event:input.event,reward:input.reward}]},now);
}

export async function persistCampaignEvents(
  db: Db,
  input: { slug: string; visitor: string; pool?:string; events: Array<{event:CampaignEventType;reward?:string}> },
  now = new Date(),
) {
  if(input.events.length<1||input.events.length>65)return false;
  const campaign = await db.collection<{ _id: string; version: number; data:{groups:Array<{rules:Array<{id:string}>}>} }>("campaign_pools").findOne(
    { ...activeFilter(now), "data.slug": input.slug, ...(input.pool?{_id:input.pool}:{}) },
    { projection: { _id: 1, version: 1, "data.groups.rules.id": 1 } },
  );
  if (!campaign) return false;
  const validRewards=new Set(campaign.data.groups.flatMap(group=>group.rules.map(rule=>rule.id)));
  if(input.events.some(item=>item.reward&&!validRewards.has(item.reward)))return false;
  const retention = Number(process.env.CAMPAIGN_EVENT_RETENTION_DAYS ?? 180);
  const retentionDays = Number.isSafeInteger(retention) && retention >= 93 && retention <= 730 ? retention : 180;
  await db.collection("campaign_events").insertMany(input.events.map(item=>({
      pool: campaign._id,
      version: campaign.version,
      visitor: visitorDigest(input.visitor),
      event: item.event,
      ...(item.reward ? { reward: item.reward } : {}),
      created: now,
      expiresAt: new Date(now.getTime() + retentionDays * 86_400_000),
    })),{ordered:true});
  return true;
}
