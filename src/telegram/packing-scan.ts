import { z } from 'zod';
import ProductModel from '@/catalog/models/Product';
import type { Order } from './order';

export function normalizeScan(value:string) {
  return value.trim().replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)-(c>='۰'?0x6f0:0x660)));
}
export function matchOrderScan(order:Order,code:string,barcodes:Map<string,string>) {
  const parsed=z.string().min(2).max(100).regex(/^[a-zA-Z0-9._/-]+$/).safeParse(normalizeScan(code));
  if(!parsed.success)return null;
  const value=parsed.data.toLowerCase();
  const matches=(order.lines??[]).flatMap((line,index)=>{
    const barcode=barcodes.get(String(line.variantId));
    return [line.sku,barcode].some(v=>v?.toLowerCase()===value)?[index]:[];
  });
  return matches.length===1?matches[0]:null;
}
export async function findPackingScan(order:Order,code:string) {
  const ids=(order.lines??[]).map(l=>l.productId).filter(Boolean);
  const products=await ProductModel.find({_id:{$in:ids}}).select('variants._id variants.barcode').lean();
  const barcodes=new Map<string,string>();
  for(const p of products)for(const v of p.variants??[])if(v.barcode)barcodes.set(String(v._id),v.barcode);
  return matchOrderScan(order,code,barcodes);
}
