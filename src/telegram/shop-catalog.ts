import { Types } from "mongoose";
import ProductModel, { type VariantSchema } from "@/catalog/models/Product";
import { effectiveUnitPrice } from "@/catalog/services/productService";
import { connectMongoose } from "@/lib/mongoose";
import type { CartLine } from "@/features/cart/cart-domain";
import { validShopQuantity, type ShopSelection } from "./shop-domain";

const escapeRegex=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
function summary(values:VariantSchema["attributeValues"]) {
  return values?.map(v=>{
    const value=v.value;
    if(typeof value==="string"||typeof value==="number")return v.key+": "+String(value);
    if(value&&typeof value==="object") {
      const o=value as Record<string,unknown>;
      const label=String(o.name??o.label??o.key??"");
      return label?v.key+": "+label:"";
    }
    return "";
  }).filter(Boolean).join(" / ")||undefined;
}
export function shopVariantLine(product:{_id:Types.ObjectId;title:string;slug:string},variant:VariantSchema):CartLine {
  const base=Number(variant.price.amount);
  const effective=effectiveUnitPrice(variant,new Date());
  return {
    productId:String(product._id),productSlug:product.slug,title:product.title,variantId:String(variant._id),
    sku:variant.sku,priceModel:variant.price.model,unitOfMeasure:variant.price.unitOfMeasure,
    requestedUnit:variant.price.unitOfMeasure,unitPriceBase:base,variantOfferAmount:Math.max(0,base-effective),
    mediaThumbId:variant.mediaIds?.[0]?.toString(),attributesSummary:summary(variant.attributeValues),
    minimumOrderQuantity:variant.minimumOrderQuantity,maximumOrderQuantity:variant.maximumOrderQuantity,
  };
}
export function shopVariantAvailable(v:VariantSchema) {
  return v.active!==false&&!v.inventory?.frozen&&Number(v.inventory?.quantity)>0&&Boolean(v._id)&&Number(v.price?.amount)>0;
}
export async function searchShopProducts(query:string,page:number) {
  await connectMongoose();
  const pattern={$regex:escapeRegex(query.trim().slice(0,80)),$options:"i"};
  const products=await ProductModel.find({
    status:"active",showInCart:{$ne:false},
    variants:{$elemMatch:{active:{$ne:false},"inventory.frozen":{$ne:true},"inventory.quantity":{$gt:0},"price.amount":{$gt:0}}},
    ...(query.trim()?{$or:[{title:pattern},{"variants.sku":pattern}]}:{}),
  }).select("title slug variants").sort({_id:-1}).skip(page*6).limit(7).lean();
  return {products:products.slice(0,6).filter(p=>p.variants.some(shopVariantAvailable)).map(p=>({
    id:String(p._id),title:p.title,variants:p.variants.filter(shopVariantAvailable).map(v=>({
      id:String(v._id),sku:v.sku,summary:summary(v.attributeValues),model:v.price.model,
      price:effectiveUnitPrice(v,new Date()),available:v.inventory.quantity,
      min:v.minimumOrderQuantity,max:v.maximumOrderQuantity,unit:v.price.unitOfMeasure,
    })),
  })),more:products.length>6};
}
export async function resolveShopSelections(selections:ShopSelection[]) {
  if(!selections.length||selections.some(x=>!Types.ObjectId.isValid(x.productId)||!Types.ObjectId.isValid(x.variantId)))return null;
  await connectMongoose();
  const products=await ProductModel.find({
    _id:{$in:selections.map(x=>x.productId)},status:"active",showInCart:{$ne:false},
  }).select("title slug variants").lean();
  const result:Array<{line:CartLine;qty:number}>=[];
  for(const selection of selections) {
    const product=products.find(p=>String(p._id)===selection.productId);
    const variant=product?.variants.find(v=>String(v._id)===selection.variantId);
    if(!product||!variant||!shopVariantAvailable(variant)||!validShopQuantity(selection.qty,{
      priceModel:variant.price.model,available:variant.inventory.quantity,
      minimumOrderQuantity:variant.minimumOrderQuantity,maximumOrderQuantity:variant.maximumOrderQuantity,
    }))return null;
    result.push({line:shopVariantLine(product,variant),qty:selection.qty});
  }
  return result;
}

export async function getShopProduct(id:string) {
  if(!Types.ObjectId.isValid(id))return null;
  await connectMongoose();
  const p=await ProductModel.findOne({_id:id,status:"active",showInCart:{$ne:false}}).select("title slug variants").lean();
  if(!p)return null;
  return {id:String(p._id),title:p.title,variants:p.variants.filter(shopVariantAvailable).map(v=>({
    id:String(v._id),sku:v.sku,summary:summary(v.attributeValues),model:v.price.model,
    price:effectiveUnitPrice(v,new Date()),available:v.inventory.quantity,
    min:v.minimumOrderQuantity,max:v.maximumOrderQuantity,unit:v.price.unitOfMeasure,
  }))};
}
