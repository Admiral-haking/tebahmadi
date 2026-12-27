import { describe, expect, it } from 'vitest';
import { canSendReportToDestination } from './report-destination';

describe('report destinations',()=>{
  it('requires an operator or admin for private reports',()=>{
    const config={destinations:[{chatId:'42'},{chatId:'77'}],users:['42','77'],roles:{'42':'operator' as const,'77':'viewer' as const}};
    expect(canSendReportToDestination(config,0)).toBe(true);
    expect(canSendReportToDestination(config,1)).toBe(false);
    expect(canSendReportToDestination(config,2)).toBe(false);
  });
  it('requires both disclosure and operations permission for group reports',()=>{
    const config={destinations:[{chatId:'-1',showCustomerDetails:true,allowOperations:false},
      {chatId:'-2',showCustomerDetails:false,allowOperations:true},
      {chatId:'-3',showCustomerDetails:true,allowOperations:true}],users:[],roles:{}};
    expect(canSendReportToDestination(config,0)).toBe(false);
    expect(canSendReportToDestination(config,1)).toBe(false);
    expect(canSendReportToDestination(config,2)).toBe(true);
  });
});
