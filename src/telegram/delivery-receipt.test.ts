import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks=vi.hoisted(()=>({send:vi.fn()}));
vi.mock("./api",()=>({
  telegram:mocks.send,
  TelegramError:class extends Error {constructor(public code:number){super(String(code));}},
}));
import { TelegramError } from "./api";
import { sendWithReceipt } from "./delivery-receipt";

function store() {
  const row:{deliveryPending:Record<string,unknown>;deliveryReceipts:Record<string,unknown>}={deliveryPending:{},deliveryReceipts:{}};
  return {row,db:{collection:()=>({
    findOne:async()=>row,
    updateOne:async(_filter:unknown,update:{$set?:Record<string,unknown>;$unset?:Record<string,unknown>})=>{
      for(const [path,value] of Object.entries(update.$set??{})) {
        const [section,key]=path.split(".");
        (row[section as keyof typeof row] as Record<string,unknown>)[key]=value;
      }
      for(const path of Object.keys(update.$unset??{})) {
        const [section,key]=path.split(".");
        delete (row[section as keyof typeof row] as Record<string,unknown>)[key];
      }
      return {matchedCount:1};
    },
  })} as unknown as Parameters<typeof sendWithReceipt>[0]};
}
describe("Telegram delivery receipts",()=>{
  beforeEach(()=>{mocks.send.mockReset();});
  it("reuses a saved receipt after recovery",async()=>{
    const {db}=store();
    mocks.send.mockResolvedValue({message_id:12,photo:[{file_id:"abc"}]});
    const send=()=>sendWithReceipt(db,"job","photo_0","token","sendPhoto",{});
    expect(await send()).toEqual(await send());
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });
  it("does not resend an unknown outcome after a timeout",async()=>{
    const {db,row}=store();
    mocks.send.mockRejectedValue(new TelegramError(503));
    const send=()=>sendWithReceipt(db,"job","photo_0","token","sendPhoto",{});
    await expect(send()).rejects.toMatchObject({code:503});
    await expect(send()).rejects.toMatchObject({code:409});
    expect(row.deliveryPending.photo_0).toBeTruthy();
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });
  it("allows retry after an explicit API rejection",async()=>{
    const {db,row}=store();
    mocks.send.mockRejectedValue(new TelegramError(429));
    await expect(sendWithReceipt(db,"job","photo_0","token","sendPhoto",{})).rejects.toMatchObject({code:429});
    expect(row.deliveryPending).toEqual({});
  });
});
