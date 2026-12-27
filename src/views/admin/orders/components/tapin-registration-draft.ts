import { z } from 'zod';

const draftSchema=z.object({
  savedAt:z.number(),shopId:z.string().max(100),provinceCode:z.number().int().nonnegative(),
  cityCode:z.number().int().nonnegative(),boxId:z.number().int().nonnegative(),
  packageWeight:z.union([z.number().int().nonnegative(),z.literal('')]),
  orderType:z.union([z.literal(0),z.literal(1),z.literal(3),z.literal('')]),
  registerType:z.union([z.literal(0),z.literal(1),z.literal(2),z.literal('')]),
  payType:z.union([z.literal(0),z.literal(1),z.literal(2),z.literal(3),z.literal('')]),
  contentType:z.union([z.literal(1),z.literal(2),z.literal(3),z.literal(4),z.literal('')]),
  hasInsurance:z.boolean().nullable(),prePaidPriceToman:z.union([z.number().nonnegative(),z.literal('')]),
  employeeCode:z.union([z.number().int(),z.literal('')]),presenterCode:z.string().max(30),
  kioskId:z.union([z.number().int().nonnegative(),z.literal('')]),
  itemWeights:z.record(z.string().max(100),z.number().int().nonnegative()),
});
export function readRegistrationDraft(raw:string|null,now=Date.now()) {
  try {
    const parsed=draftSchema.safeParse(JSON.parse(raw??'null'));
    if(!parsed.success||parsed.data.savedAt>now||now-parsed.data.savedAt>86400000)return null;
    return parsed.data;
  } catch {return null;}
}
export const registrationDraftKey=(invoiceId:string)=>'tapin-registration-draft:'+invoiceId;
