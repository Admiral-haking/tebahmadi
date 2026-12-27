import { z } from 'zod';
import type { Order } from './order';

export const packingEvidenceInput=z.strictObject({
  quantity:z.number().finite().min(0).max(100000),
  variantConfirmed:z.boolean(),
  unitWeightGrams:z.number().finite().positive().max(100000).nullable(),
  issue:z.enum(['none','damaged','shortage','wrong_variant']),
  note:z.string().trim().max(250),
});
export type PackingEvidence=z.infer<typeof packingEvidenceInput>;
export function packingLineReady(line:NonNullable<Order['lines']>[number],evidence?:PackingEvidence) {
  return Boolean(evidence&&evidence.issue==='none'&&evidence.variantConfirmed&&
    evidence.quantity===(line.qty??line.requestedQty??1)&&evidence.unitWeightGrams!==null&&evidence.unitWeightGrams>0);
}
export function packingEvidenceSummary(order:Order,entries:Record<string,PackingEvidence>={}) {
  const lines=order.lines??[];
  const complete=lines.every((line,index)=>packingLineReady(line,entries[String(index)]));
  const weight=lines.reduce((sum,line,index)=>sum+(entries[String(index)]?.unitWeightGrams??0)*
    (line.priceModel==='per_unit'?1:(line.qty??line.requestedQty??1)),0);
  return {complete,weight};
}
