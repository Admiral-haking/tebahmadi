import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks=vi.hoisted(()=>({send:vi.fn(),find:vi.fn(),linked:vi.fn(),exists:vi.fn()}));
vi.mock('./api',()=>({telegram:mocks.send}));
vi.mock('./customer-link',()=>({linkedCustomerId:mocks.linked,createCustomerLink:vi.fn(),confirmCustomerLink:vi.fn()}));
vi.mock('@/orders/models/Invoice',()=>({InvoiceModel:{findOne:mocks.find}}));
vi.mock('@/models/User',()=>({default:{exists:mocks.exists}}));
import { handleCustomerService } from './customer-service';

describe('customer Telegram order items',()=>{
  beforeEach(()=>{vi.clearAllMocks();mocks.linked.mockResolvedValue('65f000000000000000000001');mocks.exists.mockResolvedValue(true);});
  it('uses the verified customer and paginates items from an owned order',async()=>{
    const callbacks:Record<string,unknown>[]=[];
    const db={collection:()=>({findOne:async()=>({action:'customer_items',orderId:'order-id',page:1}),
      insertOne:async(row:Record<string,unknown>)=>{callbacks.push(row);}})} as unknown as Parameters<typeof handleCustomerService>[0]['db'];
    mocks.find.mockReturnValue({select:()=>({lean:async()=>({number:'INV-1',lines:Array.from({length:7},(_,i)=>({title:'کالا '+i,qty:1}))})})});
    await handleCustomerService({db,token:'test',chat:'42',user:'42',callback:{id:'cb',data:'customer:'+'a'.repeat(32)}});
    expect(mocks.find).toHaveBeenCalledWith({userId:'65f000000000000000000001',_id:'order-id'});
    expect(mocks.send).toHaveBeenCalledWith('test','sendMessage',expect.objectContaining({text:expect.stringContaining('کالا 5')}));
    expect(callbacks).toEqual(expect.arrayContaining([expect.objectContaining({action:'customer_items',page:0})]));
  });
  it('never reads an order for an unlinked Telegram account',async()=>{
    mocks.linked.mockResolvedValue(null);
    await handleCustomerService({db:{} as never,token:'test',chat:'42',user:'42',text:'/myorder INV-123'});
    expect(mocks.find).not.toHaveBeenCalled();
  });
  it('edits the existing message when navigating customer help',async()=>{
    await handleCustomerService({db:{} as never,token:'test',chat:'42',user:'42',text:'/support',messageId:17});
    expect(mocks.send).toHaveBeenCalledWith('test','editMessageText',expect.objectContaining({chat_id:'42',message_id:17}));
    expect(mocks.send).not.toHaveBeenCalledWith('test','sendMessage',expect.anything());
  });
});
