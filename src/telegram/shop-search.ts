import { normalizePersianText } from "@/lib/format";
import { shopDigits } from "./shop-domain";

// Each word is matched independently, including common Arabic/Persian spellings.
// Escape every user-supplied character before constructing a MongoDB pattern.
function wordPattern(word:string) {
  return [...word].map(c=>{
    if(c==="ی")return "[یيى]";
    if(c==="ک")return "[کك]";
    if(/[0-9]/.test(c))return "["+c+String.fromCharCode(0x6f0+Number(c))+String.fromCharCode(0x660+Number(c))+"]";
    return c.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  }).join("["+String.fromCharCode(0x200c)+"ـ]*");
}
export function shopSearchFilter(input:string):Record<string,unknown> {
  const words=shopDigits(normalizePersianText(input)).trim().slice(0,80).split(/[\s\u200c]+/).filter(Boolean).slice(0,12);
  if(!words.length)return {};
  return {$and:words.map(word=>{
    const pattern={$regex:wordPattern(word),$options:"i"};
    return {$or:["title","slug","brand","searchableText","variants.sku","variants.barcode"].map(field=>({[field]:pattern}))};
  })};
}
