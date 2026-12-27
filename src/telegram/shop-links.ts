import type { Db } from "mongodb";
import { randomBytes } from "node:crypto";
import { isShopToken, newShopToken, shopTokenHash, SHOP_LINK_TTL_MS, type ShopSelection } from "./shop-domain";
import { resolveShopSelections } from "./shop-catalog";

export async function createShopLink(db:Db,lines:ShopSelection[],origin:string,actor:string,mode:"operator"|"customer",
  selection?:{context:string;ids:string[]}) {
  const resolved=await resolveShopSelections(lines);
  if(!resolved)return null;
  const token=newShopToken(), now=new Date();
  const reference=randomBytes(12).toString("hex");
  if(mode==="operator")await db.collection("telegram_shop_link_attribution").insertOne({
    reference,createdBy:actor,createdAt:now,
  });
  await db.collection("telegram_shop_links").insertOne({
    _id:shopTokenHash(token) as never,reference,lines,createdBy:actor,mode,createdAt:now,
    ...(selection?{selection}:{}),
    quotedPrices:resolved.map(row=>({variantId:row.line.variantId,unitPrice:row.line.unitPriceBase-(row.line.variantOfferAmount??0)})),
    expiresAt:new Date(now.getTime()+SHOP_LINK_TTL_MS),
  });
  return origin+"/cart?tg_order="+token;
}
export async function readShopLink(db:Db,token:string) {
  if(!isShopToken(token))return {error:"لینک معتبر نیست.",status:400} as const;
  const doc=await db.collection("telegram_shop_links").findOne({
    _id:shopTokenHash(token) as never,expiresAt:{$gt:new Date()},revokedAt:{$exists:false},
  });
  if(!doc||!Array.isArray(doc.lines))return {error:"لینک منقضی یا غیرفعال شده است.",status:404} as const;
  const lines=await resolveShopSelections(doc.lines as ShopSelection[]);
  if(!lines)return {error:"قیمت یا موجودی کالاها تغییر کرده است. سبد را در فروشگاه بررسی کنید.",status:409} as const;
  const quoted=new Map<string,number>(Array.isArray(doc.quotedPrices)
    ? doc.quotedPrices.filter((p:{variantId?:unknown;unitPrice?:unknown})=>typeof p?.variantId==='string'&&typeof p?.unitPrice==='number')
      .map((p:{variantId:string;unitPrice:number})=>[p.variantId,p.unitPrice] as const) : []);
  const priceChanged=lines.some(({line})=>quoted.has(line.variantId)&&
    quoted.get(line.variantId)!==line.unitPriceBase-(line.variantOfferAmount??0));
  await db.collection("telegram_shop_links").updateOne({_id:shopTokenHash(token) as never},{$set:{lastViewedAt:new Date()},$inc:{views:1}});
  const saved=doc.selection;
  const selection=saved&&typeof saved.context==='string'&&saved.context.length<=1000&&Array.isArray(saved.ids)&&
    saved.ids.length<=100&&saved.ids.every((id:unknown)=>typeof id==='string'&&/^[a-z0-9_~-]{1,140}$/.test(id))
    ?{context:saved.context,ids:saved.ids as string[]}:undefined;
  return {lines,priceChanged,selection,attribution:{source:"telegram",medium:"shop_link",campaign:String(doc.reference??"").slice(0,120)},status:200} as const;
}

export async function listOperatorLinks(db:Db,actor:string) {
  return db.collection("telegram_shop_links").find({createdBy:actor,mode:"operator",reference:{$type:"string"}},
    {projection:{reference:1,lines:1,createdAt:1,expiresAt:1,revokedAt:1,views:1,customerLabel:1,createdBy:1}}).sort({createdAt:-1}).limit(10).toArray();
}
export async function listAllOperatorLinks(db:Db) {
  return db.collection("telegram_shop_links").find({mode:"operator",reference:{$type:"string"}},
    {projection:{reference:1,createdBy:1,createdAt:1,expiresAt:1,revokedAt:1,views:1,customerLabel:1}})
    .sort({createdAt:-1}).limit(30).toArray();
}
export async function labelOperatorLink(db:Db,actor:string,reference:string,name:string) {
  if(!/^[a-f0-9]{24}$/.test(reference)||name.length<2||name.length>80||/[\r\n]/.test(name))return false;
  const result=await db.collection("telegram_shop_links").updateOne(
    {createdBy:actor,mode:"operator",reference,revokedAt:{$exists:false},expiresAt:{$gt:new Date()}},
    {$set:{customerLabel:name,customerConsentAt:new Date()}});
  return result.matchedCount===1;
}
export async function revokeOperatorLink(db:Db,actor:string,reference:string) {
  if(!/^[a-f0-9]{24}$/.test(reference))return false;
  const result=await db.collection("telegram_shop_links").updateOne(
    {createdBy:actor,mode:"operator",reference,revokedAt:{$exists:false}},{$set:{revokedAt:new Date()}});
  return result.matchedCount===1;
}
export async function recreateOperatorLink(db:Db,actor:string,reference:string,origin:string) {
  if(!/^[a-f0-9]{24}$/.test(reference))return null;
  const doc=await db.collection("telegram_shop_links").findOne({createdBy:actor,mode:"operator",reference});
  if(!doc||!Array.isArray(doc.lines))return null;
  return createShopLink(db,doc.lines as ShopSelection[],origin,actor,"operator");
}
