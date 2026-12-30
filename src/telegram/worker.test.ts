import {beforeEach,describe,expect,it,vi} from "vitest";
const mocks=vi.hoisted(()=>({api:vi.fn(),photo:vi.fn(),invoice:vi.fn(),product:vi.fn(),count:vi.fn()}));
vi.mock("./api",()=>({telegram:mocks.api,TelegramError:class extends Error{code=400;}}));
vi.mock("./photo",()=>({telegramPhotoBuffer:mocks.photo}));
vi.mock("@/orders/models/Invoice",()=>({InvoiceModel:{findById:()=>({lean:mocks.invoice}),countDocuments:mocks.count}}));
vi.mock("@/catalog/models/Product",()=>({default:{findById:()=>({select:()=>({lean:mocks.product})})}}));
vi.mock("./documents",()=>({documentKinds:[],makeDocument:vi.fn(),makeInvoiceImages:vi.fn()}));
import {deliver} from "./worker";
import {settingsSchema} from "./config";

describe("Telegram order delivery",()=>{
  const updates:unknown[]=[];
  const db={collection:()=>({findOne:async()=>null,insertOne:async()=>({}),updateOne:async(...args:unknown[])=>{updates.push(args);return {matchedCount:1};}})} as unknown as Parameters<typeof deliver>[0];
  const settings=settingsSchema.parse({enabled:true,destinations:[{chatId:"42"}],images:true,gallery:true});
  const job={_id:"job",orderId:"order",chatId:"42",kind:"created"};
  beforeEach(()=>{
    updates.length=0;
    mocks.invoice.mockResolvedValue({_id:"order",number:"INV-1",status:"paid",lines:[
      {productId:"p",variantId:"v",mediaId:"a",title:"کالا",qty:4},
    ]});
    mocks.product.mockResolvedValue({variants:[{_id:"v",mediaIds:["a","b","c"]}]});
    mocks.photo.mockReset().mockResolvedValue(null);
    mocks.api.mockReset().mockResolvedValue({message_id:1});
    mocks.count.mockResolvedValue(0);
  });
  it("does not send repeated text when images are unavailable",async()=>{
    await deliver(db,"123:test",settings,job as never);
    expect(mocks.photo).toHaveBeenCalledTimes(1);
    expect(mocks.api.mock.calls.filter(c=>c[1]==="sendMessage")).toHaveLength(1);
    expect(updates.some(x=>JSON.stringify(x).includes("skippedImages"))).toBe(true);
  });
  it("sends a requested gallery without recreating the order message",async()=>{
    await deliver(db,"123:test",settings,{...job,imagesOnly:true,gallery:true} as never);
    expect(mocks.api).not.toHaveBeenCalled();
    expect([...new Set(mocks.photo.mock.calls.map(c=>c[0]))]).toEqual(["a","b","c"]);
  });
  it("only sends the primary photo for a single-image request",async()=>{
    await deliver(db,"123:test",settings,{...job,imagesOnly:true} as never);
    expect(mocks.photo.mock.calls.map(c=>c[0])).toEqual(["a"]);
  });
  it("keeps routine status updates in the order card instead of sending a separate fragment",async()=>{
    await deliver(db,"123:test",settings,{...job,kind:"paid"} as never);
    const messages=mocks.api.mock.calls.filter(call=>call[1]==="sendMessage");
    expect(messages).toHaveLength(1);
    expect(String(messages[0]?.[2]?.text)).toContain("پرداخت موفق");
  });
  it("keeps urgent incidents as a separate alert",async()=>{
    await deliver(db,"123:test",settings,{...job,kind:"payment_failed"} as never);
    const messages=mocks.api.mock.calls.filter(call=>call[1]==="sendMessage");
    expect(messages).toHaveLength(2);
    expect(String(messages[1]?.[2]?.text)).toContain("پرداخت ناموفق");
  });
});
