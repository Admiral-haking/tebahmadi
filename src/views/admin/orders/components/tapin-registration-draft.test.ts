import { describe, expect, it } from 'vitest';
import { readRegistrationDraft } from './tapin-registration-draft';

describe('registration draft',()=>{
  const draft={savedAt:100,shopId:'shop',provinceCode:1,cityCode:2,boxId:3,packageWeight:100,
    orderType:0,registerType:1,payType:1,contentType:1,hasInsurance:true,prePaidPriceToman:'',
    employeeCode:'',presenterCode:'',kioskId:'',itemWeights:{sku:20}};
  it('restores valid drafts without restoring a shipping quote',()=>{
    expect(readRegistrationDraft(JSON.stringify({...draft,quote:{total:1}}),101)).toEqual(draft);
  });
  it('rejects expired, future and malformed drafts',()=>{
    expect(readRegistrationDraft(JSON.stringify(draft),86400101)).toBeNull();
    expect(readRegistrationDraft(JSON.stringify(draft),99)).toBeNull();
    expect(readRegistrationDraft('{',100)).toBeNull();
  });
});
