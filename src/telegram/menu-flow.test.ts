import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks=vi.hoisted(()=>({
  config:{settings:{enabled:true,destinations:[{chatId:"42"},{chatId:"77"},{chatId:"-123"}],users:["42","77"],roles:{"42":"operator","77":"viewer"},fields:{customer:true,location:true,financial:true,campaign:true},checklistRequired:true},token:"123:test"},
  api:vi.fn(),invoiceFindOne:vi.fn(),invoiceFind:vi.fn(),orderList:[] as Array<Record<string,unknown>>,progress:vi.fn(),fulfillment:vi.fn(),audit:vi.fn(),report:vi.fn(),attachment:vi.fn(),
  order:{_id:"65f000000000000000000001",number:"INV-TEST-1",status:"paid",createdAt:new Date("2026-01-01T00:00:00Z"),lines:[{title:"روغن",qty:1,unitPriceEffective:500000,lineTotal:500000}],grandTotal:500000},
}));

vi.mock("./config",()=>({getConfig:async()=>mocks.config}));
vi.mock("./api",()=>({telegram:mocks.api}));
vi.mock("@/orders/models/Invoice",()=>({InvoiceModel:{findOne:mocks.invoiceFindOne,find:mocks.invoiceFind,findById:vi.fn(()=>({lean:async()=>mocks.order}))}}));
vi.mock("@/catalog/models/Product",()=>({default:{find:vi.fn()}}));
vi.mock("@/orders/services/invoiceService",()=>({updateInvoiceProgress:mocks.progress}));
vi.mock("./queue",()=>({enqueueManual:vi.fn(),enqueuePrivateAttachment:mocks.attachment}));
vi.mock("./limits",()=>({allowOperatorRequest:async()=>true,allowGroupRequest:async()=>true}));
vi.mock("./audit",()=>({writeTelegramAudit:mocks.audit}));
vi.mock("./fulfillment",()=>({recordFulfillment:mocks.fulfillment}));
vi.mock("./reports",()=>({buildReport:mocks.report}));

import { handleUpdate } from "./webhook";
import type { Db } from "mongodb";

type Doc=Record<string,unknown>;
type ApiBody={chat_id?:string;text?:unknown;reply_markup?:{force_reply?:boolean;inline_keyboard?:Array<Array<{text?:string;callback_data?:string;url?:string}>>};show_alert?:boolean;url?:string};
type ApiCall=[string,string,ApiBody];
const apiCalls=()=>mocks.api.mock.calls as ApiCall[];
const apiBody=(method:string):ApiBody=>{
  const call=apiCalls().find(item=>item[1]===method);
  if(!call)throw new Error("Expected Telegram API call: "+method);
  return call[2]!;
};
const stores=new Map<string,Doc[]>();
function valueAt(doc:Doc,key:string) {return key.split(".").reduce<unknown>((value,part)=>value&&typeof value==="object"?(value as Record<string,unknown>)[part]:undefined,doc);}
function matches(doc:Doc,query:Doc) {
  return Object.entries(query).every(([key,wanted])=>{
    const actual=valueAt(doc,key);
    if(wanted&&typeof wanted==="object"&&!Array.isArray(wanted)) {
      const op=wanted as Record<string,unknown>;
      if("$gt" in op)return actual instanceof Date&&op.$gt instanceof Date&&actual>op.$gt;
      if("$in" in op)return Array.isArray(op.$in)&&op.$in.includes(actual);
      if("$ne" in op)return actual!==op.$ne;
    }
    return actual===wanted;
  });
}
function testDb() {
  return {collection(name:string) {
    const rows=stores.get(name)??[];stores.set(name,rows);
    return {
      deleteMany:async(query:Doc)=>{for(let i=rows.length-1;i>=0;i--)if(matches(rows[i],query))rows.splice(i,1);},
      insertOne:async(doc:Doc)=>{rows.push(structuredClone(doc));return {insertedId:doc._id};},
      findOne:async(query:Doc)=>rows.find(doc=>matches(doc,query))??null,
      findOneAndDelete:async(query:Doc)=>{const index=rows.findIndex(doc=>matches(doc,query));return index<0?null:rows.splice(index,1)[0];},
      updateOne:async(query:Doc,update:Doc,options?:{upsert?:boolean})=>{
        let doc=rows.find(row=>matches(row,query));
        if(!doc&&options?.upsert) {
          doc={_id:query._id};rows.push(doc);
        }
        if(!doc)return {matchedCount:0,modifiedCount:0};
        for(const [key,value] of Object.entries((update.$set??{}) as Doc)) {
          const parts=key.split(".");let target=doc;
          for(const part of parts.slice(0,-1))target=(target[part]??={}) as Doc;
          target[parts.at(-1)!]=value;
        }
        return {matchedCount:1,modifiedCount:1};
      },
    };
  }} as unknown as Db;
}
const msg=(chat:number,user:number,text:string,extra:Doc={})=>({message:{chat:{id:chat,...(chat<0?{type:"supergroup"}:{type:"private"})},from:{id:user},text,...extra}});
const callback=(chat:number,user:number,data:string,messageId=10,topic?:number)=>({callback_query:{id:"cb-1",from:{id:user},message:{chat:{id:chat,type:chat<0?"supergroup":"private"},message_id:messageId,...(topic?{message_thread_id:topic}:{})},data}});

describe("Telegram menu and private input flow",()=>{
  beforeEach(()=>{
    stores.clear();
    mocks.attachment.mockReset();
    mocks.config.settings.destinations=[{chatId:"42"},{chatId:"77"},{chatId:"-123"}];
    mocks.order={_id:"65f000000000000000000001",number:"INV-TEST-1",status:"paid",createdAt:new Date("2026-01-01T00:00:00Z"),lines:[{title:"روغن",qty:1,unitPriceEffective:500000,lineTotal:500000}],grandTotal:500000};
    mocks.config.settings.roles={"42":"operator","77":"viewer"};
    mocks.api.mockReset().mockImplementation(async(_token:string,method:string,body:Doc)=>{
      if(method==="getMe")return {id:123,username:"tebahmadi_bot"};
      if(method==="sendMessage")return {message_id:501};
      return {ok:true,result:true};
    });
    mocks.invoiceFindOne.mockReset().mockImplementation(()=>({lean:async()=>mocks.order,select(){return this;}}));
    mocks.orderList=[];
    mocks.invoiceFind.mockReset().mockImplementation(()=>{
      let skip=0,limit=10;
      const query={sort(){return query;},skip(value:number){skip=value;return query;},limit(value:number){limit=value;return query;},maxTimeMS(){return query;},select(){return query;},lean:async()=>mocks.orderList.slice(skip,skip+limit)};
      return query;
    });
    mocks.progress.mockReset().mockResolvedValue({ok:true});
    mocks.fulfillment.mockReset().mockResolvedValue(true);
    mocks.audit.mockReset().mockResolvedValue(undefined);
    mocks.report.mockReset().mockResolvedValue("گزارش");
  });

  it("moves a cancellation request from a limited group to private confirmation",async()=>{
    const db=testDb();
    stores.set("telegram_callbacks",[{_id:"a".repeat(32),chat:"-123",topicId:null,
      orderId:mocks.order._id,action:"cancel_request",expiresAt:new Date(Date.now()+60000)}]);
    await handleUpdate(db,callback(-123,42,"act:"+"a".repeat(32)));
    const url=String(apiBody("answerCallbackQuery").url);
    expect(url).toMatch(/^https:\/\/t\.me\/tebahmadi_bot\?start=p_/);
    expect(apiCalls().some(call=>call[1]==="sendMessage"&&call[2]!.chat_id==="-123")).toBe(false);
    await handleUpdate(db,msg(42,42,"/start p_"+url.split("start=p_")[1]));
    const confirm=apiCalls().filter(call=>call[1]==="sendMessage").at(-1)?.[2];
    expect(confirm?.chat_id).toBe("42");
    expect(confirm?.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data).toMatch(/^confirm:/);
  });

  it("blocks management commands in a group with details enabled but operations disabled",async()=>{
    (mocks.config.settings.destinations as Array<{chatId:string;showCustomerDetails?:boolean;allowOperations?:boolean}>)
      .push({chatId:"-1234",showCustomerDetails:true,allowOperations:false});
    await handleUpdate(testDb(),msg(-1234,42,"/track INV-TEST-1 0451234567"));
    expect(mocks.progress).not.toHaveBeenCalled();
    expect(apiBody("sendMessage").text).toContain("غیرفعال");
  });

  it("shows full order details and accepts commands and replies in an opted-in management group",async()=>{
    const db=testDb();
    (mocks.config.settings.destinations as Array<{chatId:string;showCustomerDetails?:boolean}>).push({chatId:"-1006015183896",showCustomerDetails:true});
    Object.assign(mocks.order,{addressSnapshot:{fname:"فاطمه",lname:"مظفری",phone:"+989123456789",address:"خیابان نمونه",postalCode:"1234567890",state:"اصفهان",city:"شاهین شهر"}});
    await handleUpdate(db,msg(-1006015183896,42,"/order@tebahmadi_bot INV-TEST-1"));
    const detail=apiBody("sendMessage");
    expect(detail.text).toContain("09123456789");
    expect(detail.text).toContain("خیابان نمونه");
    expect(detail.text).toContain("1234567890");
    await handleUpdate(db,callback(-1006015183896,42,"menu:action:track"));
    expect(stores.get("telegram_callbacks")?.some(record=>record.action==="input:track")).toBe(true);
    await handleUpdate(db,msg(-1006015183896,42,"INV-TEST-1 0451234567",{reply_to_message:{message_id:501}}));
    expect(mocks.progress).toHaveBeenCalledWith(mocks.order._id,"packaged-posted",{trackingCode:"0451234567",audit:{actor:"telegram:42",reason:"ثبت رهگیری از ربات"}});
  });

  it("replies to the originating order message in a management group",async()=>{
    (mocks.config.settings.destinations as Array<{chatId:string;showCustomerDetails?:boolean}>).push({chatId:"-1234",showCustomerDetails:true});
    await handleUpdate(testDb(),msg(-1234,42,"/order INV-TEST-1",{reply_to_message:{message_id:123}}));
    expect(apiBody("sendMessage")).toMatchObject({chat_id:"-1234",reply_parameters:{message_id:123,allow_sending_without_reply:true}});
  });

  it("opens group order buttons in the group and keeps shared read-only buttons usable",async()=>{
    const db=testDb();
    (mocks.config.settings.destinations as Array<{chatId:string;showCustomerDetails?:boolean}>).push({chatId:"-1006015183896",showCustomerDetails:true});
    mocks.orderList=[mocks.order];
    await handleUpdate(db,msg(-1006015183896,42,"/orders"));
    const button=apiBody("sendMessage").reply_markup?.inline_keyboard?.flat().find(b=>b.callback_data?.startsWith("act:"));
    expect(button?.callback_data).toBeTruthy();
    await handleUpdate(db,callback(-1006015183896,42,button!.callback_data!));
    await handleUpdate(db,callback(-1006015183896,77,button!.callback_data!));
    const details=apiCalls().filter(c=>c[1]==="sendMessage"&&c[2].chat_id==="-1006015183896"&&String(c[2].text).includes("INV-TEST-1"));
    expect(details.length).toBeGreaterThanOrEqual(2);
  });

  it("does not expose hidden customer fields through copy buttons",async()=>{
    mocks.config.settings.fields.customer=false;
    Object.assign(mocks.order,{addressSnapshot:{phone:"09123456789",address:"نشانی خصوصی",postalCode:"1234567890"}});
    await handleUpdate(testDb(),msg(42,42,"/order INV-TEST-1"));
    const markup=apiBody("sendMessage").reply_markup as unknown as {inline_keyboard:Array<Array<{text:string}>>};
    const labels=markup.inline_keyboard.flat().map(button=>button.text);
    expect(labels).toContain("کپی شماره سفارش");
    expect(labels).not.toContain("کپی همراه");
    expect(labels).not.toContain("کپی نشانی");
    expect(labels).not.toContain("کپی کدپستی");
    mocks.config.settings.fields.customer=true;
  });

  it("accepts commands in forum topics when the whole management group is configured",async()=>{
    (mocks.config.settings.destinations as Array<{chatId:string;showCustomerDetails?:boolean}>).push({chatId:"-1006015183896",showCustomerDetails:true});
    await handleUpdate(testDb(),msg(-1006015183896,42,"/order INV-TEST-1",{message_thread_id:9}));
    const sent=apiBody("sendMessage");
    expect(sent.text).toContain("INV-TEST-1");
    expect(mocks.api).toHaveBeenCalledWith("123:test","sendMessage",expect.objectContaining({chat_id:"-1006015183896",message_thread_id:9}));
  });

  it("sends General forum replies without an invalid thread identifier",async()=>{
    (mocks.config.settings.destinations as Array<{chatId:string;showCustomerDetails?:boolean}>).push({chatId:"-1006015183896",showCustomerDetails:true});
    await handleUpdate(testDb(),msg(-1006015183896,42,"/status",{message_thread_id:1}));
    const sent=mocks.api.mock.calls.find(c=>c[1]==="sendMessage")?.[2];
    expect(sent).toMatchObject({chat_id:"-1006015183896"});
    expect(sent).not.toHaveProperty("message_thread_id");
  });

  it("does not reveal order data to unregistered groups or unauthorized users",async()=>{
    await handleUpdate(testDb(),msg(-1006015183896,42,"/order INV-TEST-1"));
    expect(mocks.api).not.toHaveBeenCalled();
    (mocks.config.settings.destinations as Array<{chatId:string;showCustomerDetails?:boolean}>).push({chatId:"-1006015183896",showCustomerDetails:true});
    await handleUpdate(testDb(),msg(-1006015183896,999,"/order INV-TEST-1"));
    expect(mocks.api).not.toHaveBeenCalled();
  });

  it("shows the same Persian home menu in private chats and registered groups",async()=>{
    const db=testDb();
    await handleUpdate(db,msg(42,42,"/start"));
    await handleUpdate(db,msg(-123,42,"/start"));
    const calls=apiCalls().filter(call=>call[1]==="sendMessage");
    expect(calls).toHaveLength(2);
    expect(calls[0]![2]!.reply_markup?.inline_keyboard).toEqual(calls[1]![2]!.reply_markup?.inline_keyboard);
    const texts=(calls[0]![2]!.reply_markup?.inline_keyboard??[]).flatMap(row=>row.flatMap(button=>button?.text?[button.text]:[]));
    expect(texts).toContain("🛍 سفارش‌ها");
  });

  it("opens the menu for Telegram commands addressed to the bot username",async()=>{
    await handleUpdate(testDb(),msg(42,42,"/menu@tebahmadi_bot"));
    expect(mocks.api).toHaveBeenCalledWith("123:test","sendMessage",expect.objectContaining({chat_id:"42",reply_markup:expect.any(Object)}));
  });

  it("shows paginated order results with Persian status and private detail buttons",async()=>{
    const db=testDb();
    mocks.orderList=Array.from({length:9},(_,index)=>({_id:"65f00000000000000000000"+index,number:"INV-TEST-"+(index+1),status:"paid",progress:{current:"in-progress"}}));
    await handleUpdate(db,msg(42,42,"/orders"));
    const list=apiBody("sendMessage");
    expect(list.text).toContain("آخرین سفارش‌ها");
    expect(list.text).toContain("پرداخت‌شده");
    expect(list.reply_markup?.inline_keyboard?.flat().some(button=>button.callback_data?.startsWith("act:"))).toBe(true);
    expect(list.reply_markup?.inline_keyboard?.flat().some(button=>button.callback_data==="menu:list:orders:1")).toBe(true);
    expect(list.text).not.toContain("paid");
  });

  it("pages through results and returns to the order menu",async()=>{
    const db=testDb();
    mocks.orderList=Array.from({length:9},(_,index)=>({_id:"65f00000000000000000000"+index,number:"INV-TEST-"+(index+1),status:"pending"}));
    await handleUpdate(db,callback(42,42,"menu:list:orders:1"));
    const list=apiBody("editMessageText");
    expect(list.text).toContain("صفحه ۲");
    expect(list.reply_markup?.inline_keyboard?.flat().some(button=>button.callback_data==="menu:page:orders")).toBe(true);
    expect(list.reply_markup?.inline_keyboard?.flat().some(button=>button.callback_data==="menu:list:orders:0")).toBe(true);
  });

  it.each([
    ["/delivered",{"progress.current":"order-finished"},"سفارش‌های تحویل‌شده"],
    ["/canceled",{status:"canceled"},"سفارش‌های لغوشده"],
    ["/refunded",{status:"refunded"},"سفارش‌های بازپرداخت‌شده"],
  ] as const)("shows the %s status queue with Persian labels",async(command,filter,title)=>{
    await handleUpdate(testDb(),msg(42,42,command));
    expect(mocks.invoiceFind).toHaveBeenCalledWith(filter);
    expect(apiBody("sendMessage").text).toContain(title);
  });

  it("opens a group list selection through private chat without posting order details to the group",async()=>{
    const db=testDb();
    mocks.orderList=[mocks.order];
    await handleUpdate(db,msg(-123,42,"/orders"));
    const list=apiBody("sendMessage");
    const detailButton=list.reply_markup?.inline_keyboard?.flat().find(button=>button.callback_data?.startsWith("act:"));
    expect(detailButton).toBeDefined();
    await handleUpdate(db,callback(-123,42,detailButton!.callback_data!));
    const link=String(apiBody("answerCallbackQuery").url);
    expect(link).toMatch(/^https:\/\/t\.me\/tebahmadi_bot\?start=p_[a-f0-9]{32}$/);
    expect(apiCalls().filter(call=>call[1]==="sendMessage"&&call[2]!.chat_id==="-123")).toHaveLength(1);
    await handleUpdate(db,msg(42,42,"/start p_"+link.split("start=p_")[1]));
    const privateDetail=apiCalls().filter(call=>call[1]==="sendMessage"&&call[2]!.chat_id==="42").at(-1)?.[2];
    expect(privateDetail?.text).toContain("INV-TEST-1");
    expect(privateDetail?.reply_markup?.inline_keyboard?.flat().some(button=>button.text?.includes("ثبت کد رهگیری"))).toBe(true);
  });

  it("keeps shared group detail buttons available for each authorized user",async()=>{
    const db=testDb();
    const nonce="c".repeat(32);
    stores.set("telegram_callbacks",[{_id:nonce,chat:"-123",topicId:null,orderId:mocks.order._id,action:"details",expiresAt:new Date(Date.now()+60_000)}]);
    await handleUpdate(db,callback(-123,42,"act:"+nonce,21));
    await handleUpdate(db,callback(-123,77,"act:"+nonce,21));
    const links=apiCalls().filter(call=>call[1]==="answerCallbackQuery").map(call=>call[2]!.url);
    expect(links).toHaveLength(2);
    expect(links[0]).toMatch(/^https:\/\/t\.me\/tebahmadi_bot\?start=p_/);
    expect(links[1]).toMatch(/^https:\/\/t\.me\/tebahmadi_bot\?start=p_/);
    expect(links[0]).not.toBe(links[1]);
    expect(stores.get("telegram_callbacks")?.some(record=>record._id===nonce)).toBe(true);
  });

  it("opens an order selected in a group directly in private chat without repeating its number",async()=>{
    const db=testDb();
    const nonce="b".repeat(32);
    stores.set("telegram_callbacks",[{_id:nonce,chat:"-123",topicId:null,orderId:mocks.order._id,action:"details",expiresAt:new Date(Date.now()+60_000)}]);
    await handleUpdate(db,callback(-123,42,"act:"+nonce));
    const answer=apiBody("answerCallbackQuery");
    const link=String(answer.url);
    expect(link).toMatch(/^https:\/\/t\.me\/tebahmadi_bot\?start=p_[a-f0-9]{32}$/);
    const continuation=link.split("start=p_")[1]!;
    await handleUpdate(db,msg(42,42,"/start p_"+continuation));
    expect(apiCalls().some(call=>call[1]==="sendMessage"&&call[2]!.chat_id==="-123"&&String(call[2]!.text).includes("INV-TEST-1"))).toBe(false);
    const privateDetail=apiCalls().filter(call=>call[1]==="sendMessage"&&call[2]!.chat_id==="42").at(-1)?.[2];
    expect(privateDetail?.text).toContain("INV-TEST-1");
    expect(privateDetail?.reply_markup?.inline_keyboard?.flat().some(button=>button.callback_data?.startsWith("act:"))).toBe(true);
  });

  it("starts preparation with the dedicated command and updates the order workflow",async()=>{
    await handleUpdate(testDb(),msg(42,42,"/prepare INV-TEST-1"));
    expect(mocks.progress).toHaveBeenCalledWith(mocks.order._id,"in-progress",expect.objectContaining({audit:{actor:"telegram:42",reason:"شروع آماده‌سازی از ربات"}}));
    expect(apiBody("sendMessage").text).toContain("آماده‌سازی");
  });

  it.each(["menu:cmd:stats","menu:cmd:status"])("keeps report navigation available after %s",async data=>{
    await handleUpdate(testDb(),callback(42,42,data));
    const sent=apiBody("sendMessage");
    expect(sent.reply_markup?.inline_keyboard?.flat().some(button=>button.callback_data==="menu:page:reports")).toBe(true);
    expect(sent.reply_markup?.inline_keyboard?.flat().some(button=>button.callback_data==="menu:page:home")).toBe(true);
  });

  it("keeps financial reports out of limited groups and opens them privately",async()=>{
    const db=testDb();
    await handleUpdate(db,msg(-123,42,"/stats"));
    expect(mocks.report).not.toHaveBeenCalled();
    const sent=apiBody("sendMessage");
    const nonce=String(sent.reply_markup?.inline_keyboard?.[0]?.[0]?.url).split("start=p_")[1];
    expect(nonce).toMatch(/^[a-f0-9]{32}$/);
    await handleUpdate(db,msg(42,42,"/start p_"+nonce));
    expect(mocks.report).toHaveBeenCalledOnce();
    expect(apiCalls().filter(call=>call[1]==="sendMessage").at(-1)?.[2].chat_id).toBe("42");
  });

  it("denies financial reports to viewers even with a direct command",async()=>{
    await handleUpdate(testDb(),msg(77,77,"/stats"));
    expect(mocks.report).not.toHaveBeenCalled();
    expect(apiBody("sendMessage").text).toContain("دسترسی");
  });

  it("sends a private document to the requesting operator without a configured group destination",async()=>{
    const db=testDb();
    const nonce="a".repeat(32);
    stores.set("telegram_callbacks",[{_id:nonce,chat:"42",topicId:null,operator:"42",orderId:mocks.order._id,action:"doc_invoice",expiresAt:new Date(Date.now()+60000)}]);
    await handleUpdate(db,callback(42,42,"doc:"+nonce));
    expect(mocks.attachment).toHaveBeenCalledWith(db,mocks.order._id,"42",expect.any(Object),"invoice");
  });

  it("moves document selection from a limited group into the operator's private chat",async()=>{
    const db=testDb(),nonce="b".repeat(32);
    stores.set("telegram_callbacks",[{_id:nonce,chat:"-123",topicId:null,operator:"42",orderId:mocks.order._id,action:"doc_invoice",expiresAt:new Date(Date.now()+60000)}]);
    await handleUpdate(db,callback(-123,42,"doc:"+nonce));
    expect(mocks.attachment).not.toHaveBeenCalled();
    expect(apiBody("answerCallbackQuery").url).toMatch(/^https:\/\/t\.me\/tebahmadi_bot\?start=p_/);
    expect(stores.get("telegram_callbacks")?.some(record=>record.action==="continue:attachment"&&record.documentKind==="invoice")).toBe(true);
  });

  it("starts preparation from the order card when the invoice has no updatedAt field",async()=>{
    const db=testDb();
    await handleUpdate(db,msg(42,42,"/order INV-TEST-1"));
    const button=apiBody("sendMessage").reply_markup?.inline_keyboard?.flat().find(item=>item.text?.includes("آماده‌سازی"));
    expect(button?.callback_data).toMatch(/^act:/);
    await handleUpdate(db,callback(42,42,button!.callback_data!));
    expect(mocks.progress).toHaveBeenCalledWith(mocks.order._id,"in-progress",expect.objectContaining({audit:{actor:"telegram:42",reason:"شروع آماده‌سازی از ربات"}}));
    expect(apiBody("answerCallbackQuery").text).toBe("ثبت شد");
  });

  it("carries the selected order into the private tracking prompt and saves its code",async()=>{
    const db=testDb();
    await handleUpdate(db,msg(42,42,"/order INV-TEST-1"));
    const detail=apiBody("sendMessage");
    const track=detail.reply_markup?.inline_keyboard?.flat().find(button=>button.text?.includes("ثبت کد رهگیری"));
    expect(track?.callback_data).toMatch(/^act:/);
    await handleUpdate(db,callback(42,42,track!.callback_data!));
    const prompt=apiCalls().filter(call=>call[1]==="sendMessage").at(-1)?.[2];
    expect(prompt?.text).toContain("INV-TEST-1");
    expect(prompt?.reply_markup?.force_reply).not.toBe(true);
    expect(stores.get("telegram_callbacks")?.some(record=>record.action==="input:track"&&record.orderId===mocks.order._id)).toBe(true);
    await handleUpdate(db,msg(42,42,"0451234567",{reply_to_message:{message_id:501}}));
    expect(mocks.progress).toHaveBeenCalledWith(mocks.order._id,"packaged-posted",{trackingCode:"0451234567",audit:{actor:"telegram:42",reason:"ثبت رهگیری از ربات"}});
    expect(apiCalls().filter(call=>call[1]==="sendMessage").at(-1)?.[2]?.text).toContain("رهگیری ثبت شد");
  });

  it("accepts a plain tracking number after a group prompt for the same operator and topic",async()=>{
    const db=testDb();
    (mocks.config.settings.destinations as Array<{chatId:string;showCustomerDetails?:boolean}>).push({chatId:"-1006015183896",showCustomerDetails:true});
    await handleUpdate(db,msg(-1006015183896,42,"/order INV-TEST-1",{message_thread_id:9}));
    const track=apiBody("sendMessage").reply_markup?.inline_keyboard?.flat().find(b=>b.text?.includes("ثبت کد رهگیری"));
    await handleUpdate(db,callback(-1006015183896,42,track!.callback_data!,15,9));
    await handleUpdate(db,msg(-1006015183896,42,"۰۴۵۱۵۰۵۲۸۲۰۴۵۲۸۶۳۰۰۷۵۱۴۷",{message_thread_id:9}));
    expect(mocks.progress).toHaveBeenCalledWith(mocks.order._id,"packaged-posted",{trackingCode:"045150528204528630075147",audit:{actor:"telegram:42",reason:"ثبت رهگیری از ربات"}});
    expect(apiCalls().filter(c=>c[1]==="sendMessage").at(-1)?.[2].text).toContain("رهگیری ثبت شد");
  });

  it("does not consume group tracking from another user or topic",async()=>{
    const db=testDb();
    (mocks.config.settings.destinations as Array<{chatId:string;showCustomerDetails?:boolean}>).push({chatId:"-1006015183896",showCustomerDetails:true});
    stores.set("telegram_callbacks",[{_id:"a".repeat(32),chat:"-1006015183896",topicId:9,operator:"42",action:"input:track",orderId:mocks.order._id,orderNumber:"INV-TEST-1",expiresAt:new Date(Date.now()+60000)}]);
    await handleUpdate(db,msg(-1006015183896,77,"045150528204528630075147",{message_thread_id:9}));
    await handleUpdate(db,msg(-1006015183896,42,"045150528204528630075147",{message_thread_id:8}));
    expect(mocks.progress).not.toHaveBeenCalled();
    expect(stores.get("telegram_callbacks")).toHaveLength(1);
  });

  it("continues a group tracking command privately with the order already selected",async()=>{
    const db=testDb();
    await handleUpdate(db,msg(-123,42,"/track INV-TEST-1"));
    const groupReply=apiBody("sendMessage");
    expect(groupReply.text).not.toContain("INV-TEST-1");
    const url=String(groupReply.reply_markup?.inline_keyboard?.[0]?.[0]?.url);
    await handleUpdate(db,msg(42,42,"/start p_"+url.split("start=p_")[1]));
    const privatePrompt=apiCalls().filter(call=>call[1]==="sendMessage"&&call[2]!.chat_id==="42").at(-1)?.[2];
    expect(privatePrompt?.text).toContain("INV-TEST-1");
    expect(privatePrompt?.reply_markup?.force_reply).not.toBe(true);
    expect(privatePrompt?.text).toContain("کد رهگیری");
  });

  it("reports a missing order before asking for a tracking code in private chat",async()=>{
    const db=testDb();
    mocks.invoiceFindOne.mockReturnValue({lean:async()=>null,select(){return this;}});
    await handleUpdate(db,msg(-123,42,"/track INV-MISSING"));
    const url=String(apiBody("sendMessage").reply_markup?.inline_keyboard?.[0]?.[0]?.url);
    await handleUpdate(db,msg(42,42,"/start p_"+url.split("start=p_")[1]));
    expect(apiCalls().filter(call=>call[1]==="sendMessage"&&call[2]!.chat_id==="42").at(-1)?.[2]?.text).toContain("سفارش یافت نشد");
  });

  it("keeps the selected order bound to private note and checklist actions",async()=>{
    const db=testDb();
    await handleUpdate(db,msg(42,42,"/order INV-TEST-1"));
    const detail=apiBody("sendMessage");
    const note=detail.reply_markup?.inline_keyboard?.flat().find(button=>button.text?.includes("یادداشت داخلی"));
    const check=detail.reply_markup?.inline_keyboard?.flat().find(button=>button.text?.includes("چک‌لیست"));
    expect(note?.callback_data).toMatch(/^act:/);
    expect(check?.callback_data).toMatch(/^act:/);
    await handleUpdate(db,callback(42,42,note!.callback_data!));
    const prompt=apiCalls().filter(call=>call[1]==="sendMessage").at(-1)?.[2];
    expect(prompt?.text).toContain("INV-TEST-1");
    expect(stores.get("telegram_callbacks")?.some(record=>record.action==="input:note"&&record.orderId===mocks.order._id)).toBe(true);
    await handleUpdate(db,msg(42,42,"تماس با مشتری",{reply_to_message:{message_id:501}}));
    expect(mocks.audit).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({action:"note",orderId:mocks.order._id,note:"تماس با مشتری"}));
    await handleUpdate(db,callback(42,42,check!.callback_data!));
    expect(apiCalls().filter(call=>call[1]==="sendMessage").at(-1)?.[2]?.text).toContain("چک‌لیست بسته‌بندی");
  });

  it("rejects an old checklist action after the order is no longer paid",async()=>{
    const db=testDb();
    await handleUpdate(db,msg(42,42,"/order INV-TEST-1"));
    const button=apiBody("sendMessage").reply_markup?.inline_keyboard?.flat().find(item=>item.text?.includes("چک‌لیست"));
    mocks.order.status="pending";
    await handleUpdate(db,callback(42,42,button!.callback_data!));
    expect(apiCalls().some(call=>call[1]==="answerCallbackQuery"&&call[2]!.show_alert===true)).toBe(true);
    expect(stores.get("telegram_checklists")).toBeUndefined();
  });

  it.each(["/issue INV-MISSING مشکل","/note INV-MISSING یادداشت","/assign INV-MISSING 77"])("returns clear feedback when an operator action targets a missing order: %s",async command=>{
    mocks.invoiceFindOne.mockReturnValue({lean:async()=>null,select(){return this;}});
    await handleUpdate(testDb(),msg(42,42,command));
    expect(apiBody("sendMessage").text).toContain("سفارش یافت نشد");
  });

  it("keeps private menu actions role-filtered and alerts a viewer who invokes a hidden action",async()=>{
    const db=testDb();
    await handleUpdate(db,callback(77,77,"menu:page:fulfillment"));
    const edit=apiBody("editMessageText");
    expect(JSON.stringify(edit.reply_markup)).not.toContain("menu:action:check");
    await handleUpdate(db,callback(77,77,"menu:action:check"));
    expect(apiCalls().some(call=>call[1]==="answerCallbackQuery"&&call[2]!.show_alert===true)).toBe(true);
  });

  it("prompts privately without forcing a reply when a detail action needs an order number",async()=>{
    const db=testDb();
    await handleUpdate(db,callback(42,42,"menu:action:order"));
    const sent=apiBody("sendMessage");
    expect(sent.reply_markup?.force_reply).not.toBe(true);
    expect(stores.get("telegram_callbacks")?.[0]).toMatchObject({chat:"42",operator:"42",action:"input:order",promptMessageId:501});
  });

  it.each(["order","check","pack","packed","track","confirm","issue","note","assign"] as const)("creates a private prompt for the %s menu action",async kind=>{
    await handleUpdate(testDb(),callback(42,42,"menu:action:"+kind));
    expect(apiBody("sendMessage").reply_markup?.force_reply).not.toBe(true);
    expect(stores.get("telegram_callbacks")?.some(record=>record.action==="input:"+kind)).toBe(true);
  });

  it("gives a Persian example for malformed command input instead of silently ignoring it",async()=>{
    await handleUpdate(testDb(),msg(42,42,"/track INV-TEST-1 invalid code"));
    expect(apiBody("sendMessage").text).toContain("قالب فرمان درست نیست");
    expect(apiBody("sendMessage").text).toContain("نمونه:");
  });

  it("accepts a plain private input without trapping the user in reply mode",async()=>{
    const db=testDb();
    await handleUpdate(db,callback(42,42,"menu:action:order"));
    await handleUpdate(db,msg(42,42,"INV-TEST-1"));
    expect(mocks.invoiceFindOne).toHaveBeenCalledWith({number:"INV-TEST-1"});
    expect(stores.get("telegram_callbacks")?.some(record=>record.action==="input:order")).toBe(false);
  });

  it("does not consume a prompt when the reply message id is different",async()=>{
    const db=testDb();
    await handleUpdate(db,callback(42,42,"menu:action:order"));
    await handleUpdate(db,msg(42,42,"INV-TEST-1",{reply_to_message:{message_id:999}}));
    expect(stores.get("telegram_callbacks")).toHaveLength(1);
    expect(mocks.invoiceFindOne).not.toHaveBeenCalled();
  });

  it("consumes only a matching private reply and returns the order details there",async()=>{
    const db=testDb();
    await handleUpdate(db,callback(42,42,"menu:action:order"));
    await handleUpdate(db,msg(42,42,"INV-TEST-1",{reply_to_message:{message_id:501}}));
    expect(stores.get("telegram_callbacks")?.some(record=>record.action==="input:order")).toBe(false);
    expect(mocks.invoiceFindOne).toHaveBeenCalledWith({number:"INV-TEST-1"});
    expect(apiCalls().some(call=>call[1]==="sendMessage"&&String(call[2]!.text).includes("INV-TEST-1"))).toBe(true);
  });

  it("redirects a group detail command to a one-use private link without echoing its argument",async()=>{
    const db=testDb();
    await handleUpdate(db,msg(-123,42,"/order INV-PRIVATE-ONLY"));
    const sent=apiBody("sendMessage");
    expect(sent.text).not.toContain("INV-PRIVATE-ONLY");
    expect(sent.reply_markup!.inline_keyboard![0]![0]!.url).toMatch(/^https:\/\/t\.me\/tebahmadi_bot\?start=p_[a-f0-9]{32}$/);
    expect(stores.get("telegram_callbacks")?.[0]).toMatchObject({operator:"42",action:"continue:order"});
  });

  it("opens a group menu action through a private deep link without posting a second group message",async()=>{
    await handleUpdate(testDb(),callback(-123,42,"menu:action:order",15));
    const answer=apiBody("answerCallbackQuery");
    expect(answer.url).toMatch(/^https:\/\/t\.me\/tebahmadi_bot\?start=p_[a-f0-9]{32}$/);
    expect(apiCalls().some(call=>call[1]==="sendMessage")).toBe(false);
  });

  it("keeps registered group topic context on menu callbacks and private continuations",async()=>{
    const db=testDb();
    (mocks.config.settings.destinations as Array<{chatId:string;topicId?:number}>).push({chatId:"-123",topicId:9});
    await handleUpdate(db,callback(-123,42,"menu:action:order",15,9));
    const answer=apiBody("answerCallbackQuery");
    expect(answer.url).toMatch(/^https:\/\/t\.me\/tebahmadi_bot\?start=p_[a-f0-9]{32}$/);
    expect(stores.get("telegram_callbacks")?.[0]).toMatchObject({chat:"-123",topicId:9,operator:"42",action:"continue:order"});
    expect(apiCalls().some(call=>call[1]==="sendMessage")).toBe(false);
  });

  it("continues a group order request in private chat and opens its details without repeating the number",async()=>{
    const db=testDb();
    await handleUpdate(db,msg(-123,42,"/order INV-PRIVATE-ONLY"));
    const sent=apiBody("sendMessage");
    const nonce=String(sent.reply_markup!.inline_keyboard![0]![0]!.url).split("start=p_")[1];
    await handleUpdate(db,msg(42,42,"/start p_"+nonce));
    expect(stores.get("telegram_callbacks")?.some(record=>record.action==="continue:order")).toBe(false);
    const privateDetail=apiCalls().filter(call=>call[1]==="sendMessage"&&call[2]!.chat_id==="42").at(-1)?.[2];
    expect(privateDetail?.text).toContain("INV-TEST-1");
    expect(privateDetail?.reply_markup?.inline_keyboard?.flat().some(button=>button.text?.includes("ثبت کد رهگیری"))).toBe(true);
  });

  it("does not consume a prompt when a different authorized user replies",async()=>{
    const db=testDb();
    await handleUpdate(db,callback(42,42,"menu:action:order"));
    await handleUpdate(db,msg(42,77,"INV-TEST-1",{reply_to_message:{message_id:501}}));
    expect(stores.get("telegram_callbacks")).toHaveLength(1);
    expect(mocks.invoiceFindOne).not.toHaveBeenCalled();
  });

  it("does not consume a prompt from a different registered chat",async()=>{
    const db=testDb();
    await handleUpdate(db,callback(42,42,"menu:action:order"));
    await handleUpdate(db,msg(-123,42,"INV-TEST-1",{reply_to_message:{message_id:501}}));
    expect(stores.get("telegram_callbacks")).toHaveLength(1);
    expect(mocks.invoiceFindOne).not.toHaveBeenCalled();
  });

  it("rejects an expired or wrong-topic reply without executing its pending operation",async()=>{
    const db=testDb();
    const rows=stores.get("telegram_callbacks")??[];stores.set("telegram_callbacks",rows);
    rows.push({_id:"expired",chat:"42",topicId:null,operator:"42",action:"input:order",promptMessageId:301,expiresAt:new Date(Date.now()-1000)});
    rows.push({_id:"topic-bound",chat:"-123",topicId:5,operator:"42",action:"input:order",promptMessageId:302,expiresAt:new Date(Date.now()+60000)});
    await handleUpdate(db,msg(42,42,"INV-TEST-1",{reply_to_message:{message_id:301}}));
    await handleUpdate(db,msg(-123,42,"INV-TEST-1",{message_thread_id:6,reply_to_message:{message_id:302}}));
    expect(mocks.invoiceFindOne).not.toHaveBeenCalled();
    expect(rows).toHaveLength(2);
  });

  it("does not allow another user to consume a private continuation nonce",async()=>{
    const db=testDb();
    stores.set("telegram_callbacks",[{_id:"a".repeat(32),chat:"-123",topicId:null,operator:"42",action:"continue:order",expiresAt:new Date(Date.now()+60000)}]);
    await handleUpdate(db,msg(77,77,"/start p_"+"a".repeat(32)));
    expect(stores.get("telegram_callbacks")).toHaveLength(1);
    expect(apiCalls().some(call=>call[1]==="sendMessage"&&call[2]!.reply_markup?.force_reply===true)).toBe(false);
  });

  it("continues shipment lookup privately from a group for the authorized user",async()=>{
    const db=testDb();
    await handleUpdate(db,callback(-123,42,"menu:action:shipment"));
    const link=String(apiBody("answerCallbackQuery").url);
    expect(link).toMatch(/^https:\/\/t\.me\/tebahmadi_bot\?start=p_[a-f0-9]{32}$/);
    const nonce=link.split("start=p_")[1];
    await handleUpdate(db,msg(42,42,"/start p_"+nonce));
    expect(apiCalls().filter(call=>call[1]==="sendMessage").at(-1)?.[2]?.reply_markup?.force_reply).not.toBe(true);
    expect(apiCalls().filter(call=>call[1]==="sendMessage"&&call[2]!.chat_id==="-123")).toHaveLength(0);
  });

  it("searches shipments by normalized identifiers and opens their result",async()=>{
    const db=testDb();
    mocks.orderList=[{...mocks.order,tapinShipment:{orderId:42,status:1,barcode:"0451234567"}}];
    await handleUpdate(db,msg(42,42,"/shipment ۰۴۵۱۲۳۴۵۶۷"));
    expect(mocks.invoiceFind).toHaveBeenCalledWith(expect.objectContaining({$and:expect.any(Array)}));
    const view=apiBody("sendMessage");
    expect(view.text).toContain("0451234567");
    expect(view.reply_markup?.inline_keyboard?.flat().some(b=>b.text?.includes("استعلام"))).toBe(true);
  });

  it("shows a compact shipment view and restricts status changes to operators",async()=>{
    const db=testDb();
    Object.assign(mocks.order,{tapinShipment:{orderId:42,status:1,barcode:"0451234567"}});
    await handleUpdate(db,msg(77,77,"/order INV-TEST-1"));
    const detail=apiBody("sendMessage");
    const shipment=detail.reply_markup!.inline_keyboard!.flat().find(b=>b.text?.includes("مرسوله تاپین"));
    await handleUpdate(db,callback(77,77,shipment!.callback_data!));
    const view=apiCalls().filter(call=>call[1]==="sendMessage").at(-1)![2]!;
    expect(view.text).toContain("0451234567");
    expect(view.reply_markup?.inline_keyboard?.flat().some(b=>b.text?.includes("آمادهٔ تحویل"))).toBe(false);
  });

  it("builds a current checklist and refreshes the checked button after a valid tap",async()=>{
    const db=testDb();
    await handleUpdate(db,msg(42,42,"/check INV-TEST-1"));
    const sent=apiBody("sendMessage");
    expect(sent.text).toContain("روغن × 1");
    const button=sent.reply_markup!.inline_keyboard![0]![0]!;
    expect(button.callback_data).toMatch(/^pack:[a-f0-9]{32}$/);
    await handleUpdate(db,callback(42,42,button.callback_data!,501));
    expect(apiCalls().some(call=>call[1]==="editMessageText"&&String(call[2]!.text).includes("✅"))).toBe(true);
  });

  it("reuses pending checklist callbacks instead of creating duplicates on each refresh",async()=>{
    const db=testDb();
    await handleUpdate(db,msg(42,42,"/check INV-TEST-1"));
    const pending=stores.get("telegram_callbacks")!.filter(record=>record.action==="check").length;
    const button=apiBody("sendMessage").reply_markup!.inline_keyboard![0]![0]!;
    await handleUpdate(db,callback(42,42,button.callback_data!,501));
    const remaining=stores.get("telegram_callbacks")!.filter(record=>record.action==="check").length;
    expect(remaining).toBe(pending-1);
  });

  it("rejects checklist callbacks after order contents change",async()=>{
    const db=testDb();
    await handleUpdate(db,msg(42,42,"/check INV-TEST-1"));
    const button=apiBody("sendMessage").reply_markup!.inline_keyboard![0]![0]!;
    mocks.order.lines=[{title:"کالای تغییرکرده",qty:2,unitPriceEffective:1,lineTotal:2}];
    await handleUpdate(db,callback(42,42,button.callback_data!,501));
    expect(apiCalls().some(call=>call[1]==="answerCallbackQuery"&&call[2]!.show_alert===true)).toBe(true);
    expect(Object.keys(stores.get("telegram_checklists")?.[0]?.items as Record<string,unknown>??{})).toHaveLength(0);
  });
});
