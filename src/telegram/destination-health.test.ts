import { beforeEach,describe,expect,it,vi } from "vitest";
const mocks=vi.hoisted(()=>({telegram:vi.fn(),findOne:vi.fn(),updateOne:vi.fn(),deleteOne:vi.fn()}));
vi.mock("./api",async(importOriginal)=>({...await importOriginal<typeof import("./api")>(),telegram:mocks.telegram}));
import type { Db } from "mongodb";
import { destinationHealthResult,diagnoseDestination,testDestination } from "./destination-health";
const db={collection:()=>({findOne:mocks.findOne,updateOne:mocks.updateOne,deleteOne:mocks.deleteOne})} as unknown as Db;
describe("destination health",()=>{
  it("distinguishes privacy restrictions from permission to send",()=>{
    const result=destinationHealthResult({id:1},{id:-10,type:"supergroup",is_forum:true},{status:"member"},{chatId:"-10",topicId:4});
    expect(result).toMatchObject({canSend:true,ordinaryMessages:false,topicSupported:true,topicVerified:false});
  });
  it("recognizes administrators and removed bots",()=>{
    const chat={id:-10,type:"supergroup"};
    expect(destinationHealthResult({id:1},chat,{status:"administrator"},{chatId:"-10"}).ordinaryMessages).toBe(true);
    expect(destinationHealthResult({id:1},chat,{status:"kicked"},{chatId:"-10"}).canSend).toBe(false);
  });
});

describe("destination topic test",()=>{
  beforeEach(()=>vi.resetAllMocks());
  it("records proof only when Telegram confirms the requested topic",async()=>{
    mocks.telegram.mockResolvedValue({message_thread_id:4});
    await testDestination(db,"123:secret",{chatId:"-10",topicId:4});
    expect(mocks.updateOne).toHaveBeenCalledOnce();
    expect(JSON.stringify(mocks.updateOne.mock.calls)).not.toContain("secret");
    mocks.telegram.mockReset();
    mocks.telegram.mockResolvedValueOnce({id:123}).mockResolvedValueOnce({id:-10,type:"supergroup",is_forum:true})
      .mockResolvedValueOnce({status:"administrator"});
    mocks.findOne.mockResolvedValue({testedAt:new Date()});
    expect(await diagnoseDestination("123:secret",{chatId:"-10",topicId:4},db)).toMatchObject({topicVerified:true});
  });
  it("removes old proof when the topic is not confirmed or sending fails",async()=>{
    mocks.telegram.mockResolvedValue({message_thread_id:5});
    await expect(testDestination(db,"123:secret",{chatId:"-10",topicId:4})).rejects.toThrow();
    expect(mocks.deleteOne).toHaveBeenCalledOnce();
    expect(mocks.updateOne).not.toHaveBeenCalled();
  });
});
