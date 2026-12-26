import type { Db } from "mongodb";
import { isShopToken, newShopToken, shopTokenHash, SHOP_LINK_TTL_MS, type ShopSelection } from "./shop-domain";
import { resolveShopSelections } from "./shop-catalog";

export async function createShopLink(db:Db,lines:ShopSelection[],origin:string,actor:string,mode:"operator"|"customer") {
  if(!await resolveShopSelections(lines))return null;
  const token=newShopToken(), now=new Date();
  await db.collection("telegram_shop_links").insertOne({
    _id:shopTokenHash(token) as never,lines,createdBy:actor,mode,createdAt:now,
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
  return {lines,status:200} as const;
}
