import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks=vi.hoisted(()=>({
  config:{settings:{enabled:true,destinations:[{chatId:"-123"}] as Array<{chatId:string;showCustomerDetails?:boolean;allowOperations?:boolean}>,users:["42","77"],roles:{},fields:{customer:true,location:true,financial:true,campaign:true}},token:"123:test"},
  send:vi.fn(),consume:vi.fn(),lookup:vi.fn(),insert:vi.fn(),findById:vi.fn(),fulfill:vi.fn(),records:[] as Record<string,unknown>[],
}));
vi.mock("./config",()=>({getConfig:async()=>mocks.config}));
vi.mock("./api",()=>({telegram:mocks.send}));
vi.mock("@/orders/models/Invoice",()=>({InvoiceModel:{findById:mocks.findById}}));
vi.mock("@/catalog/models/Product",()=>({default:{}}));
vi.mock("@/orders/services/invoiceService",()=>({updateInvoiceProgress:vi.fn()}));
vi.mock("./queue",()=>({enqueueManual:vi.fn()}));
vi.mock("./limits",()=>({allowOperatorRequest:async()=>true,allowGroupRequest:async()=>true}));
vi.mock("./audit",()=>({writeTelegramAudit:vi.fn()}));
vi.mock("./fulfillment",()=>({recordFulfillment:mocks.fulfill}));
import { handleUpdate } from "./webhook";

const matches=(doc:Record<string,unknown>,query:Record<string,unknown>)=>Object.entries(query).every(([key,wanted])=>{
  const actual=doc[key];
  if(wanted&&typeof wanted==="object"&&"$gt" in wanted)return actual instanceof Date&&wanted.$gt instanceof Date&&actual>wanted.$gt;
  return actual===wanted;
});
const db=()=>({collection:()=>({
  findOne:(query:Record<string,unknown>)=>mocks.lookup(query),
  findOneAndDelete:(query:Record<string,unknown>)=>mocks.consume(query),
  insertOne:(doc:Record<string,unknown>)=>mocks.insert(doc),
})}) as unknown as Parameters<typeof handleUpdate>[0];
const action=(id:string,kind:string)=>({_id:id,chat:"-123",topicId:null,orderId:"65f000000000000000000001",action:kind,expiresAt:new Date(Date.now()+60_000)});
type TelegramCall=[string,string,Record<string,unknown>];
const telegramCalls=()=>mocks.send.mock.calls as TelegramCall[];
const click=(user:number,data:string)=>({callback_query:{id:"cb",from:{id:user},message:{chat:{id:-123,type:"supergroup"},message_id:4},data}});

describe("Telegram operator authorization",()=>{
  beforeEach(()=>{
    mocks.config.settings.roles={};
    mocks.config.settings.destinations=[{chatId:"-123"}];
    mocks.records=[];
    mocks.send.mockReset().mockResolvedValue({message_id:5});
    mocks.lookup.mockImplementation((query:Record<string,unknown>)=>mocks.records.find(record=>matches(record,query))??null);
    mocks.consume.mockImplementation((query:Record<string,unknown>)=>{
      const index=mocks.records.findIndex(record=>matches(record,query));
      return index<0?null:mocks.records.splice(index,1)[0];
    });
    mocks.insert.mockImplementation(async(doc:Record<string,unknown>)=>{mocks.records.push(doc);return {insertedId:doc._id};});
    mocks.findById.mockReturnValue({lean:async()=>({_id:"65f000000000000000000001",number:"INV-1",status:"paid"})});
    mocks.fulfill.mockResolvedValue(true);
  });

  it("rejects unknown users and chats before executing commands",async()=>{
    await handleUpdate(db(),{message:{chat:{id:-123},from:{id:99},text:"/stats"}});
    await handleUpdate(db(),{message:{chat:{id:-999},from:{id:42},text:"/stats"}});
    await handleUpdate(db(),click(99,"pack:"+"a".repeat(32)));
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.consume).not.toHaveBeenCalled();
  });

  it("alerts a viewer without consuming a shared operator action",async()=>{
    const nonce="b".repeat(32);mocks.records.push(action(nonce,"confirm_order"));
    await handleUpdate(db(),click(77,"act:"+nonce));
    expect(mocks.records).toHaveLength(1);
    expect(mocks.consume).not.toHaveBeenCalled();
    expect(mocks.send).toHaveBeenCalledWith("123:test","answerCallbackQuery",expect.objectContaining({show_alert:true}));
  });

  it("preserves an operator action for a packer, then lets an operator complete it",async()=>{
    mocks.config.settings.destinations=[{chatId:"-123",showCustomerDetails:true,allowOperations:true}];
    const nonce="c".repeat(32);mocks.records.push(action(nonce,"confirm_order"));
    mocks.config.settings.roles={"77":"packer","42":"operator"};
    await handleUpdate(db(),click(77,"act:"+nonce));
    expect(mocks.records).toHaveLength(1);
    expect(mocks.consume).not.toHaveBeenCalled();
    await handleUpdate(db(),click(42,"act:"+nonce));
    expect(mocks.records.some(record=>record._id===nonce)).toBe(false);
    expect(mocks.fulfill).toHaveBeenCalledWith("65f000000000000000000001","confirmed","telegram:42");
  });

  it("routes order details from a group to the authorized user’s private chat",async()=>{
    const nonce="d".repeat(32);mocks.records.push(action(nonce,"details"));
    mocks.send.mockImplementation(async(_token:string,method:string)=>method==="getMe"?{username:"tebahmadi_bot"}:{message_id:5});
    await handleUpdate(db(),click(77,"act:"+nonce));
    const redirect=telegramCalls().find(call=>call[1]==="answerCallbackQuery")?.[2];
    expect(redirect?.url).toMatch(/^https:\/\/t\.me\/tebahmadi_bot\?start=p_[a-f0-9]{32}$/);
    expect(telegramCalls().some(call=>call[1]==="sendMessage"&&String(call[2].text).includes("INV-1"))).toBe(false);
  });

  it("keeps tracking actions for packers and redirects the allowed user privately",async()=>{
    const nonce="e".repeat(32);mocks.records.push(action(nonce,"tracking"));
    mocks.config.settings.roles={"77":"viewer","42":"packer"};
    mocks.send.mockImplementation(async(_token:string,method:string)=>method==="getMe"?{username:"tebahmadi_bot"}:{message_id:5});
    await handleUpdate(db(),click(77,"act:"+nonce));
    expect(mocks.records).toHaveLength(1);
    expect(mocks.send).toHaveBeenCalledWith("123:test","answerCallbackQuery",expect.objectContaining({show_alert:true}));
    await handleUpdate(db(),click(42,"act:"+nonce));
    const redirect=telegramCalls().find(call=>call[1]==="answerCallbackQuery"&&call[2].url)?.[2];
    expect(redirect?.url).toMatch(/^https:\/\/t\.me\/tebahmadi_bot\?start=p_[a-f0-9]{32}$/);
    expect(telegramCalls().some(call=>call[1]==="sendMessage"&&String(call[2].text).includes("INV-1"))).toBe(false);
  });

  it("only responds to an allowed operator in an allowed chat",async()=>{
    await handleUpdate(db(),{message:{chat:{id:-123},from:{id:42},text:"/status"}});
    expect(mocks.send).toHaveBeenCalledOnce();
  });

  it("answers stale and unknown callback buttons instead of leaving Telegram loading",async()=>{
    await handleUpdate(db(),click(42,"act:"+"f".repeat(32)));
    expect(mocks.send).toHaveBeenCalledWith("123:test","answerCallbackQuery",expect.objectContaining({show_alert:true}));
    mocks.send.mockClear();
    await handleUpdate(db(),click(42,"unknown:button"));
    expect(mocks.send).toHaveBeenCalledWith("123:test","answerCallbackQuery",expect.objectContaining({show_alert:true}));
  });
});
