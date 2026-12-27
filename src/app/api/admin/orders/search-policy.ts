import { normalizeDigits } from '@/lib/format';

export function orderSearchPattern(value:string):RegExp|null {
  const clean=normalizeDigits(value.trim()).replace(/\s+/g,' ');
  if(!clean||clean.length>200)return null;
  const pattern=Array.from(clean,char=>{
    if(char==='ی'||char==='ي')return '[یي]';
    if(char==='ک'||char==='ك')return '[کك]';
    if(/[0-9]/.test(char))return '['+char+String.fromCharCode(0x6f0+Number(char))+String.fromCharCode(0x660+Number(char))+']';
    if(char===' ')return '[\\s\\u200c]+';
    return char.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  }).join('');
  return new RegExp(pattern,'i');
}
