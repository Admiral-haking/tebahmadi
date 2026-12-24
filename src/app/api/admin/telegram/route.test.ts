import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks=vi.hoisted(()=>({
  permission:vi.fn(),connect:vi.fn(),getConfig:vi.fn(),telegram:vi.fn(),logAudit:vi.fn(),
}));
vi.mock("@/lib/auth",()=>({requirePermission:mocks.permission,HttpError:class HttpError extends Error{constructor(public status:number){super();}}}));
vi.mock("@/lib/mongoose",()=>({connectMongoose:mocks.connect}));
vi.mock("@/telegram/config",async(importOriginal)=>{
  const actual=await importOriginal<typeof import("@/telegram/config")>();
  return {...actual,encryptToken:vi.fn(),getConfig:mocks.getConfig};
});
vi.mock("@/telegram/queue",()=>({enqueueManual:vi.fn(),runTelegram:vi.fn()}));
vi.mock("@/telegram/api",()=>({telegram:mocks.telegram}));
vi.mock("@/observability/audit-log",()=>({actorFromUser:()=>"admin",logAudit:mocks.logAudit,requestContext:()=>({})}));
vi.mock("@/orders/models/Invoice",()=>({InvoiceModel:{exists:vi.fn()}}));
vi.mock("@/telegram/audit",()=>({writeTelegramAudit:vi.fn()}));

import { POST } from "./route";

type CommandCall=[string,string,{commands?:Array<{command:string;description:string}>;scope?:{type:string}}];

const request=()=>new NextRequest("https://store.test/api/admin/telegram",{
  method:"POST",headers:{"content-type":"application/json","sec-fetch-site":"same-origin"},body:JSON.stringify({action:"webhook"}),
});

describe("Telegram webhook and command-menu registration",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    process.env.STORE_PUBLIC_URL="https://store.test";
    mocks.permission.mockResolvedValue({_id:"admin-1",roles:["admin"]});
    mocks.connect.mockResolvedValue({connection:{db:{}}});
    mocks.getConfig.mockResolvedValue({settings:{},token:"test:token",webhookSecret:"secret"});
    mocks.telegram.mockResolvedValue({});
  });

  it("registers the webhook and Persian commands in private and group scopes",async()=>{
    const response=await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ok:true,webhookConfigured:true,commandsConfigured:true});
    expect(mocks.telegram).toHaveBeenCalledWith("test:token","setWebhook",expect.any(Object));
    const calls=mocks.telegram.mock.calls.filter((call:unknown[])=>call[1]==="setMyCommands") as CommandCall[];
    expect(calls).toHaveLength(2);
    expect(calls.map(call=>call[2].scope)).toEqual([
      {type:"all_private_chats"},{type:"all_group_chats"},
    ]);
    expect(calls[0][2].commands).toEqual(expect.arrayContaining([
      expect.objectContaining({command:"start",description:expect.stringMatching(/[\u0600-\u06FF]/)}),
    ]));
  });

  it("reports command registration failure separately after the webhook succeeds",async()=>{
    mocks.telegram.mockImplementation(async(_token:string,method:string,args:Record<string,unknown>)=>{
      if(method==="setMyCommands"&&(args.scope as {type:string}).type==="all_group_chats")throw Error("provider error");
      return {};
    });
    const response=await POST(request());
    const body=await response.json();
    expect(response.status).toBe(502);
    expect(body).toMatchObject({ok:false,webhookConfigured:true,commandsConfigured:false});
    expect(body.error).toMatch(/فرمان/);
    expect(JSON.stringify(body)).not.toContain("test:token");
  });

  it("reports webhook failure without attempting command registration",async()=>{
    mocks.telegram.mockImplementation(async(_token:string,method:string)=>{
      if(method==="setWebhook")throw Error("provider error");
      return {};
    });
    const response=await POST(request());
    const body=await response.json();
    expect(response.status).toBe(502);
    expect(body).toMatchObject({ok:false,webhookConfigured:false,commandsConfigured:false});
    expect(mocks.telegram).toHaveBeenCalledTimes(1);
    expect(body.error).toMatch(/وب‌هوک/);
    expect(JSON.stringify(body)).not.toContain("test:token");
  });
});
