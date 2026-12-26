import { createHash, randomBytes } from "node:crypto";

export type ShopSelection = { productId:string; variantId:string; qty:number };
export const SHOP_MAX_LINES=30;
export const SHOP_LINK_TTL_MS=24*60*60*1000;
export const newShopToken=()=>randomBytes(32).toString("base64url");
export const shopTokenHash=(token:string)=>createHash("sha256").update(token).digest("hex");
export const isShopToken=(token:string)=>/^[A-Za-z0-9_-]{43}$/.test(token);
export const shopDigits=(value:string)=>value.replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)-(c>="۰"?0x6f0:0x660)));
export function parseShopQuantity(value:string, measured:boolean):number|null {
  const text=shopDigits(value.trim()).replace("٫",".");
  if(!/^\d{1,4}(?:\.\d{1,3})?$/.test(text))return null;
  const n=Number(text);
  return n>0&&n<=1000&&(measured||Number.isInteger(n))?n:null;
}
export function validShopQuantity(qty:number,variant:{priceModel:string;minimumOrderQuantity?:number;maximumOrderQuantity?:number;available:number}) {
  return Number.isFinite(qty)&&qty>0&&qty<=1000&&
    (variant.priceModel==="per_unit"||Number.isInteger(qty))&&
    qty>=(variant.minimumOrderQuantity|| (variant.priceModel==="per_unit"?0.001:1))&&
    (!variant.maximumOrderQuantity||qty<=variant.maximumOrderQuantity)&&qty<=variant.available;
}
export function addShopSelection(lines:ShopSelection[],line:ShopSelection):ShopSelection[]|null {
  const existing=lines.find(x=>x.variantId===line.variantId);
  if(!existing&&lines.length>=SHOP_MAX_LINES)return null;
  return existing?lines.map(x=>x.variantId===line.variantId?{...x,qty:Math.round((x.qty+line.qty)*1000)/1000}:x):[...lines,line];
}
export function publicShopOrigin(value:string|undefined):string|null {
  try {
    const url=new URL(value??"");
    return url.protocol==="https:"&&!url.username&&!url.password?url.origin:null;
  } catch {return null;}
}
