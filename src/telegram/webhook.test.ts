import { describe, expect, it, vi } from "vitest";
const mocks=vi.hoisted(()=>({
  config:{settings:{enabled:true,destinations:[{chatId:"-123"}],users:["42"]},token:"123:test"},
  send:vi.fn(),consume:vi.fn(),
}));
vi.mock("./config",()=>({getConfig:async()=>mocks.config}));
vi.mock("./api",()=>({telegram:mocks.send}));
vi.mock("@/orders/models/Invoice",()=>({InvoiceModel:{}}));
vi.mock("@/catalog/models/Product",()=>({default:{}}));
vi.mock("@/orders/services/invoiceService",()=>({updateInvoiceProgress:vi.fn()}));
vi.mock("./queue",()=>({enqueueManual:vi.fn()}));
vi.mock("./limits",()=>({allowOperatorRequest:async()=>true}));
import { handleUpdate } from "./webhook";
describe("Telegram operator authorization",()=>{
  it("rejects unknown users and chats before executing commands",async()=>{
    mocks.send.mockClear();mocks.consume.mockClear();
    const db={collection:()=>({findOneAndDelete:mocks.consume})} as unknown as Parameters<typeof handleUpdate>[0];
    await handleUpdate(db,{message:{chat:{id:-123},from:{id:99},text:"/stats"}});
    await handleUpdate(db,{message:{chat:{id:-999},from:{id:42},text:"/stats"}});
    await handleUpdate(db,{callback_query:{id:"a",from:{id:99},message:{chat:{id:-123}},data:"pack:"+"a".repeat(32)}});
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.consume).not.toHaveBeenCalled();
  });
  it("prevents viewers from issuing packing commands",async()=>{
    mocks.send.mockClear();
    await handleUpdate({} as Parameters<typeof handleUpdate>[0],{message:{chat:{id:-123},from:{id:42},text:"/track 42 ABCD"}});
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it("only responds to an allowed operator in an allowed chat",async()=>{
    mocks.send.mockClear();
    await handleUpdate({} as Parameters<typeof handleUpdate>[0],{message:{chat:{id:-123},from:{id:42},text:"/status"}});
    expect(mocks.send).toHaveBeenCalledOnce();
  });
});
