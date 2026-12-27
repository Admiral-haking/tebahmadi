import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";
import type { Db } from "mongodb";
import { eventKinds } from "./order";
import { homeSections } from "./menu";

const destination=z.strictObject({chatId:z.string().regex(/^-?\d+$/),topicId:z.number().int().positive().optional(),showCustomerDetails:z.boolean().optional(),allowOperations:z.boolean().optional(),mirrorNotifications:z.boolean().optional()});
export const reportSections=["orders","financial","products","campaign","operations","stock"] as const;
export type ReportSection=typeof reportSections[number];
export const settingsSchema=z.strictObject({
  enabled:z.boolean().default(false),
  destinations:z.array(destination).max(30).default([]),
  routes:z.record(z.string(),z.number().int().nonnegative()).default({}),
  events:z.array(z.enum(eventKinds)).default([...eventKinds]),
  digestEvents:z.array(z.enum(eventKinds)).default([]),
  digestMinutes:z.number().int().min(15).max(1440).default(60),
  quietHours:z.strictObject({enabled:z.boolean(),start:z.number().int().min(0).max(23),end:z.number().int().min(0).max(23)}).default({enabled:false,start:23,end:8}),
  users:z.array(z.string().regex(/^\d+$/)).max(200).default([]),
  roles:z.record(z.string().regex(/^\d+$/),z.enum(["viewer","packer","operator","admin"])).default({}),
  menuOrder:z.array(z.enum(homeSections)).max(homeSections.length).default([...homeSections]),
  messageTitle:z.string().trim().min(1).max(100).default("سفارش طب احمدی"),
  fields:z.strictObject({customer:z.boolean().default(true),location:z.boolean().default(true),financial:z.boolean().default(true),campaign:z.boolean().default(true)}).default({customer:true,location:true,financial:true,campaign:true}),
  reportDestination:z.number().int().nonnegative().default(0),
  checklistRequired:z.boolean().default(false),
  images:z.boolean().default(true),
  gallery:z.boolean().default(false),
  imageQuality:z.number().int().min(1).max(100).default(85),
  retentionDays:z.number().int().min(7).max(365).default(90),
  auditRetentionDays:z.number().int().min(0).max(3650).refine(n=>n===0||n>=30).default(0),
  reportFields:z.array(z.enum(reportSections)).min(1).default([...reportSections]),
  reportHour:z.number().int().min(0).max(23).default(9),
  reports:z.array(z.enum(["daily","weekly","monthly"])).default([]),
}).superRefine((s,ctx)=>{
  if(Object.keys(s.roles).some(id=>!s.users.includes(id)))ctx.addIssue({code:"custom",message:"Unknown operator",path:["roles"]});
  if(s.destinations.length&&s.reportDestination>=s.destinations.length)ctx.addIssue({code:"custom",message:"Invalid report destination",path:["reportDestination"]});
  if(s.enabled&&!s.destinations.length)ctx.addIssue({code:"custom",message:"Destination required",path:["destinations"]});
  for(const [kind,index] of Object.entries(s.routes))if(!eventKinds.includes(kind as typeof eventKinds[number])||index>=s.destinations.length)ctx.addIssue({code:"custom",message:"Invalid route",path:["routes",kind]});
});
export type Settings=z.infer<typeof settingsSchema>;
export const defaultSettings=()=>settingsSchema.parse({});
function key(value=process.env.TELEGRAM_ENCRYPTION_KEY??"") {
  const b=Buffer.from(value,"base64");
  if(b.length!==32)throw Error("Telegram encryption key is not configured");
  return b;
}
export function encryptToken(token:string) {
  const iv=randomBytes(12), cipher=createCipheriv("aes-256-gcm",key(),iv);
  const data=Buffer.concat([cipher.update(token,"utf8"),cipher.final()]);
  return [iv,cipher.getAuthTag(),data].map(b=>b.toString("base64")).join(".");
}
export function decryptToken(value:string) {
  const [iv,tag,data]=value.split(".").map(x=>Buffer.from(x,"base64"));
  const keys=[process.env.TELEGRAM_ENCRYPTION_KEY,...(process.env.TELEGRAM_PREVIOUS_ENCRYPTION_KEYS??"").split(",")].filter(Boolean) as string[];
  for(const candidate of keys) {
    try {
      const cipher=createDecipheriv("aes-256-gcm",key(candidate.trim()),iv);
      cipher.setAuthTag(tag);
      return Buffer.concat([cipher.update(data),cipher.final()]).toString("utf8");
    } catch { /* Try the next configured key during a rotation. */ }
  }
  throw Error("Telegram token cannot be decrypted");
}
export async function getConfig(db:Db) {
  const doc=await db.collection("telegram_settings").findOne({_id:"main" as never});
  return {settings:settingsSchema.parse(doc?.settings??{}),token:doc?.token?decryptToken(doc.token):"",enabledAt:doc?.enabledAt as Date|undefined,webhookSecret:doc?.webhookSecret as string|undefined};
}
