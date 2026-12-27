import { Types } from "mongoose";
import ProductModel, { type VariantSchema } from "@/catalog/models/Product";
import CategoryModel from "@/catalog/models/Category";
import { effectiveUnitPrice } from "@/catalog/services/productService";
import { connectMongoose } from "@/lib/mongoose";
import type { CartLine } from "@/features/cart/cart-domain";
import { validShopQuantity, type ShopSelection } from "./shop-domain";
import { shopSearchFilter } from "./shop-search";
export const SHOP_PAGE_SIZE=5;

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
export function shopDescription(value?: string) {
  return String(value??'').replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ')
    .replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;/g,"'")
    .replace(/\s+/g,' ').trim().slice(0,240);
}
function shopProductView(p:{_id:Types.ObjectId;title:string;description?:string;variants:VariantSchema[]}) {
  return {id:String(p._id),title:p.title,description:shopDescription(p.description),variants:p.variants.filter(shopVariantAvailable).map(v=>({
    id:String(v._id),sku:v.sku,summary:summary(v.attributeValues),model:v.price.model,
    price:effectiveUnitPrice(v,new Date()),basePrice:v.price.amount,available:v.inventory.quantity,
    min:v.minimumOrderQuantity,max:v.maximumOrderQuantity,unit:v.price.unitOfMeasure,
    mediaId:v.mediaIds?.[0]?.toString(),
  }))};
}
export async function shopCategories() {
  await connectMongoose();
  const categories=await CategoryModel.find({isActive:true}).select("name position").sort({position:1,_id:1}).lean();
  return categories.map(c=>({id:String(c._id),name:c.name}));
}
export async function searchShopProducts(query:string,page:number,categoryId?:string) {
  await connectMongoose();
  const products=await ProductModel.find({
    status:"active",
    variants:{$elemMatch:{active:{$ne:false},"inventory.frozen":{$ne:true},"inventory.quantity":{$gt:0},"price.amount":{$gt:0}}},
    ...(categoryId&&Types.ObjectId.isValid(categoryId)?{categories:new Types.ObjectId(categoryId)}:{}),
    ...shopSearchFilter(query),
  }).select("title slug description variants").sort({_id:-1}).skip(Math.max(0,page)*SHOP_PAGE_SIZE).limit(SHOP_PAGE_SIZE+1).lean();
  return {products:products.slice(0,SHOP_PAGE_SIZE).filter(p=>p.variants.some(shopVariantAvailable)).map(shopProductView),more:products.length>SHOP_PAGE_SIZE};
}
export async function resolveShopSelections(selections:ShopSelection[]) {
  if(!selections.length||selections.some(x=>!Types.ObjectId.isValid(x.productId)||!Types.ObjectId.isValid(x.variantId)))return null;
  await connectMongoose();
  const products=await ProductModel.find({
    _id:{$in:selections.map(x=>x.productId)},status:"active",
  }).select("title slug description variants").lean();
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
  return (await getShopProducts([id]))[0]??null;
}
export async function getShopProducts(ids:string[]) {
  const valid=[...new Set(ids.filter(id=>Types.ObjectId.isValid(id)))];
  if(!valid.length)return [];
  await connectMongoose();
  const products=await ProductModel.find({_id:{$in:valid},status:"active"}).select("title slug description variants").lean();
  return products.map(shopProductView);
}
