import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { once } from "node:events";
import { MongoClient, ObjectId } from "mongodb";
import jwt from "jsonwebtoken";

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}
async function freePort() {
  const server = createServer(), port = await listen(server);
  await new Promise(resolve => server.close(resolve));
  return port;
}
async function waitFor(url, child) {
  for (let i=0;i<150;i++) {
    if (child.exitCode !== null) throw new Error("Test service exited");
    try { await fetch(url); return; } catch {}
    await new Promise(resolve => setTimeout(resolve,200));
  }
  throw new Error("Test service did not start");
}
async function stop(child) {
  if (!child || child.exitCode !== null) return;
  child.kill("SIGTERM");
  await once(child,"exit");
}

const directory=await mkdtemp(path.join(tmpdir(),"telegram-e2e-"));
const calls=[];
const mock=createServer(async (req,res)=>{
  const chunks=[];
  for await (const chunk of req) chunks.push(chunk);
  const body=JSON.parse(Buffer.concat(chunks).toString()||"{}");
  calls.push({method:req.url,body});
  res.setHeader("Content-Type","application/json");
  const result=req.url==="/getMe"?{id:123,username:"tebahmadi_bot",can_read_all_group_messages:true}:{message_id:calls.length};
  res.end(JSON.stringify({ok:true,result}));
});
let mongo,web,client;
try {
  const mockPort=await listen(mock),mongoPort=await freePort(),webPort=await freePort();
  const uri="mongodb://127.0.0.1:"+mongoPort+"/telegram_e2e_"+randomUUID().replaceAll("-","");
  const secret=randomBytes(32).toString("hex"),jwtSecret=randomBytes(32).toString("hex");
  const env={
    PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:"production",NEXT_TELEMETRY_DISABLED:"1",
    MONGO_URI:uri,JWT_SECRET:jwtSecret,TELEGRAM_ENCRYPTION_KEY:randomBytes(32).toString("base64"),
    TELEGRAM_WORKER_SECRET:secret,DISABLE_BACKGROUND_JOBS:"1",TELEGRAM_E2E_MOCK_PORT:String(mockPort),
    NODE_OPTIONS:"--require="+path.resolve("scripts/telegram-e2e-fetch.cjs"),
  };
  mongo=spawn("mongod",["--dbpath",directory,"--bind_ip","127.0.0.1","--port",String(mongoPort),"--logpath",directory+"/mongo.log"],{stdio:"ignore"});
  client=new MongoClient(uri,{serverSelectionTimeoutMS:15000});
  await client.connect();
  const db=client.db(),adminId=new ObjectId(),customerId=new ObjectId();
  await db.collection("users").insertMany([
    {_id:adminId,phone:"test-admin",roles:["admin"]},
    {_id:customerId,phone:"test-customer",roles:["customer"]},
  ]);
  const token=jwt.sign({sub:String(adminId),roles:["admin"]},jwtSecret,{expiresIn:300});
  const customer=jwt.sign({sub:String(customerId),roles:["customer"]},jwtSecret,{expiresIn:300});
  web=spawn(process.execPath,["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p",String(webPort)],{env,stdio:"ignore"});
  const base="http://127.0.0.1:"+webPort;
  await waitFor(base+"/api/admin/telegram",web);
  async function request(route,method="GET",body,auth,headers={}) {
    const response=await fetch(base+route,{method,headers:{
      ...(auth?{Cookie:"auth_token="+auth}:{}),...(body?{"Content-Type":"application/json"}:{}),...headers,
    },...(body?{body:JSON.stringify(body)}:{})});
    return response;
  }
  assert.equal((await request("/api/admin/telegram")).status,401);
  assert.equal((await request("/api/admin/telegram","GET",undefined,customer)).status,403);
  const saved=await request("/api/admin/telegram","POST",{
    action:"save",token:"123:test",settings:{enabled:true,destinations:[{chatId:"-123",topicId:2}],
      events:["created"],users:["42"],roles:{"42":"operator"},images:false},
  },token);
  assert.equal(saved.status,200);
  const orderId=new ObjectId(),now=new Date();
  await db.collection("invoices").insertOne({_id:orderId,number:"E2E",userId:customerId,status:"pending",
    createdAt:now,updatedAt:now,lines:[],telegramEvents:[{id:randomUUID(),kind:"created",at:now}]});
  const worker=()=>request("/api/telegram/worker","POST",undefined,undefined,{Authorization:"Bearer "+secret});
  assert.equal((await worker()).status,200);
  assert.equal(calls.filter(c=>c.method==="/sendMessage").length,1);
  const config=await db.collection("telegram_settings").findOne({_id:"main"});
  const webhook=(update,secretValue)=>request("/api/telegram/webhook","POST",update,undefined,
    {"X-Telegram-Bot-Api-Secret-Token":secretValue});
  const groupMessage=(id,user,text)=>({update_id:id,message:{chat:{id:-123,type:"supergroup"},message_thread_id:2,from:{id:user},text}});
  assert.equal((await webhook(groupMessage(101,42,"/order E2E"),"incorrect")).status,401);
  const before=calls.length;
  assert.equal((await webhook(groupMessage(102,99,"/order E2E"),config.webhookSecret)).status,200);
  assert.equal(calls.length,before);
  assert.equal((await webhook(groupMessage(103,42,"/order E2E"),config.webhookSecret)).status,200);
  const groupReply=calls.slice(before).find(call=>call.method==="/sendMessage");
  assert.ok(groupReply);
  assert.equal(groupReply.body.chat_id,"-123");
  assert.ok(!String(groupReply.body.text).includes("E2E"));
  const url=groupReply.body.reply_markup.inline_keyboard[0][0].url;
  const payload=new URL(url).searchParams.get("start");
  assert.equal((await webhook({update_id:104,message:{chat:{id:42,type:"private"},from:{id:42},text:"/start "+payload}},config.webhookSecret)).status,200);
  assert.ok(calls.some(call=>call.method==="/sendMessage"&&call.body.chat_id==="42"&&String(call.body.text).includes("E2E")));
  const after=calls.length;
  assert.equal((await webhook(groupMessage(103,42,"/order E2E"),config.webhookSecret)).status,200);
  assert.equal(calls.length,after);
  assert.equal(calls[0].body.chat_id,"-123");
  assert.equal(calls[0].body.message_thread_id,2);
  assert.equal(await db.collection("telegram_outbox").countDocuments({state:"sent"}),1);
  assert.equal(await db.collection("telegram_messages").countDocuments(),1);
  assert.equal((await worker()).status,200);
  assert.equal(calls.length,after);
  console.log("Telegram HTTP end-to-end test passed with a loopback Bot API mock.");
} finally {
  await stop(web);
  if(client) await client.close();
  await stop(mongo);
  await new Promise(resolve=>mock.close(resolve));
  await rm(directory,{recursive:true,force:true});
}
