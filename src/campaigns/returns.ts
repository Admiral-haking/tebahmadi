import { InvoiceModel } from "@/orders/models/Invoice";
import { adjustInventoryForInvoice } from "@/orders/services/invoiceService";
import { syncServiceStock, type SyncStockProps } from "@/sync/service-stock";
import type { MongoClient } from "mongodb";

// A cumulative quantity makes a repeated warehouse acknowledgement harmless.
export async function receiveLine(client: MongoClient, pool:string, order:string,
  index:number, target:number, actor:string) {
  if (!Number.isSafeInteger(index) || index<0 || !Number.isFinite(target) || target<=0)
    throw Error("INVALID_RETURN");
  const payload = await client.withSession(session=>session.withTransaction(async()=>{
    const invoice=await InvoiceModel.findOne({_id:order,status:"paid","campaignSnapshot.pool":pool}).session(session);
    const entry=await client.db().collection("campaign_ledger").findOne({
      order,pool,status:"redeemed",cancellationPending:{$exists:false}
    },{session});
    if(!invoice || !entry || entry.account!==String(invoice.userId) ||
      entry.version!==invoice.campaignSnapshot.version) throw Error("REVIEW");
    const line=invoice.lines[index];
    const previous=line?.receivedQty??0;
    const ordered=line?.priceModel==="fixed"?line.qty:line?.requestedQty;
    if(!line || (line.priceModel==="fixed" && !Number.isSafeInteger(target)) || target>(ordered??0) || target<previous)
      throw Error("INVALID_RETURN");
    const stock:SyncStockProps=[];
    if(target===previous)return stock;
    const copy=invoice.toObject();
    copy.lines=copy.lines.filter((_,i)=>i===index) as typeof copy.lines;
    copy.lines[0].receivedQty=previous;
    if(line.priceModel==="fixed")copy.lines[0].qty=target;
    else copy.lines[0].requestedQty=target;
    await adjustInventoryForInvoice(copy,"restore",session,stock);
    line.receivedQty=target;
    await invoice.save({session});
    await client.db().collection("campaign_returns").insertOne({
      order,pool,index,sku:line.sku,giftRule:line.giftRule,previous,target,actor,created:new Date()
    },{session});
    return stock;
  },{writeConcern:{w:"majority"},readConcern:{level:"snapshot"}}));
  if(payload.length)await syncServiceStock(payload).catch(()=>console.warn("Return stock sync requires review"));
  return {index,target};
}
