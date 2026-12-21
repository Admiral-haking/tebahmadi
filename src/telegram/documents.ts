import sharp, { type OverlayOptions } from "sharp";
import path from "node:path";
import { escapeHtml, type Order } from "./order";

export const documentKinds=["invoice","invoice_image","warehouse","packing","receipt","financial"] as const;
export type DocumentKind=typeof documentKinds[number];
export function documentLines(order:Order,kind:DocumentKind) {
  const titles:Record<DocumentKind,string>={invoice:"فاکتور سفارش",invoice_image:"فاکتور سفارش",warehouse:"فهرست انبار",packing:"فهرست بسته‌بندی",receipt:"خلاصه پرداخت",financial:"خلاصه مالی"};
  const money=(n?:number)=>n===undefined?"ثبت نشده":new Intl.NumberFormat("fa-IR").format(n)+" تومان";
  const lines=[`طب احمدی | ${titles[kind]}`,"شماره سفارش: "+(order.number??"")];
  if(["invoice","invoice_image","warehouse","packing"].includes(kind)) {
    for(const l of order.lines??[]) {
      lines.push([l.title,l.sku,"تعداد: "+(l.qty??l.requestedQty??1),l.variantSummary].filter(Boolean).join(" | "));
      if(kind==="invoice"||kind==="invoice_image")lines.push("مبلغ: "+money(l.lineTotal));
    }
    for(const g of order.campaignSnapshot?.gifts??[])lines.push("هدیه | "+(g.title??"")+" | "+(g.sku??""));
  }
  if(["invoice","invoice_image","receipt","financial"].includes(kind)) {
    lines.push("جمع محصولات: "+money(order.subtotal),"تخفیف: "+money(order.discountTotal),"ارسال: "+money(order.shippingTotal),"مبلغ نهایی: "+money(order.grandTotal),"وضعیت: "+(order.status??""),"روش پرداخت: "+(order.paymentMethod??""));
  }
  if(kind==="receipt"&&order.transaction) {
    lines.push("درگاه: "+(order.transaction.gateway??""),"وضعیت تراکنش: "+(order.transaction.status??""));
    if(order.transaction.paidAmount!==undefined)lines.push("پرداخت‌شده: "+money(order.transaction.paidAmount));
    if(order.transaction.refId&&/^[a-zA-Z0-9_-]{1,40}$/.test(order.transaction.refId))lines.push("پیگیری: "+order.transaction.refId);
  }
  if(kind==="packing")lines.push("بررسی فاکتور","بررسی نهایی بسته");
  return lines;
}
async function renderPages(lines:string[]) {
  const pages:Buffer[]=[];
  const fontfile=path.join(process.cwd(),"public/fonts/Peyda-Regular.ttf");
  let overlays:OverlayOptions[]=[],y=70;
  const finish=async()=>{
    pages.push(await sharp({create:{width:1240,height:1754,channels:3,background:"white"}}).composite(overlays).jpeg({quality:85}).toBuffer());
    overlays=[];y=70;
  };
  for(const line of lines) {
    // Limit a single text block so a long product name cannot exceed a page.
    const fragments=(line||" ").match(/[\s\S]{1,160}/g)??[" "];
    for(const fragment of fragments) {
      const png=await sharp({text:{text:escapeHtml(fragment),font:"Peyda 24",fontfile,rgba:true,width:1100,align:"right"}}).png().toBuffer({resolveWithObject:true});
      const {width,height}=png.info;
      if(y+height>1680&&overlays.length)await finish();
      overlays.push({input:png.data,left:1170-width,top:y});
      y+=Math.max(46,height+12);
    }
  }
  if(overlays.length||!pages.length)await finish();
  return pages;
}
// Image-only PDF pages preserve Persian shaping without requiring a browser on the server.
export function jpegPagesToPdf(pages:Buffer[]) {
  const objects:Buffer[]=[];
  const add=(value:string|Buffer)=>objects.push(typeof value==="string"?Buffer.from(value):value);
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add("<< /Type /Pages /Count "+pages.length+" /Kids ["+pages.map((_,i)=>String(3+i*3)+" 0 R").join(" ")+"] >>");
  for(const [i,page] of pages.entries()) {
    const image=4+i*3,content=5+i*3;
    add("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im "+image+" 0 R >> >> /Contents "+content+" 0 R >>");
    add(Buffer.concat([Buffer.from("<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+page.length+" >>\nstream\n"),page,Buffer.from("\nendstream")]));
    const stream="q 595 0 0 842 0 0 cm /Im Do Q";
    add("<< /Length "+stream.length+" >>\nstream\n"+stream+"\nendstream");
  }
  const chunks=[Buffer.from("%PDF-1.4\n")],offsets=[0];let pos=chunks[0].length;
  for(const [i,obj] of objects.entries()) {
    offsets.push(pos);
    const chunk=Buffer.concat([Buffer.from((i+1)+" 0 obj\n"),obj,Buffer.from("\nendobj\n")]);
    chunks.push(chunk);pos+=chunk.length;
  }
  const xref="xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+
    "trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+pos+"\n%%EOF\n";
  return Buffer.concat([...chunks,Buffer.from(xref)]);
}
export async function makeInvoiceImages(order:Order) {
  return renderPages(documentLines(order,"invoice_image"));
}
export async function makeDocument(order:Order,kind:DocumentKind) {
  const pages=await renderPages(documentLines(order,kind));
  return kind==="invoice_image"?pages[0]:jpegPagesToPdf(pages);
}
