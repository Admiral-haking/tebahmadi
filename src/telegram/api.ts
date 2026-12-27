import { styleTelegramKeyboard } from "./keyboard-style";
import { timed } from '@/observability/store-timing';
import { recordIntegrationSuccess } from '@/observability/integration-health';
export class TelegramError extends Error {
  constructor(public code:number,public retryAfter?:number,public unchanged=false) { super("Telegram API error "+code); }
}
// Telegram may require the local CONNECT proxy on self-hosted installations.
// Keep the default fetch path for installations with direct connectivity.
let proxy: { url: string; agent: import("undici").ProxyAgent } | undefined;
async function telegramFetch(url:string, options:RequestInit) {
  const proxyUrl=process.env.TELEGRAM_PROXY_URL?.trim();
  if(!proxyUrl)return fetch(url,options);
  const {ProxyAgent,fetch:proxyFetch}=await import("undici");
  if(!proxy||proxy.url!==proxyUrl) {
    if(proxy)void proxy.agent.close().catch(()=>{});
    proxy={url:proxyUrl,agent:new ProxyAgent(proxyUrl)};
  }
  return proxyFetch(url,{...options,body:options.body as import("undici").RequestInit["body"],dispatcher:proxy.agent} as import("undici").RequestInit);
}
// Serialize outgoing chat messages within this process. The durable worker also
// holds a database lease across instances.
const sendSlots=new Map<string,{tail:Promise<void>;next:number}>();
async function reserveSendSlot(token:string,body:Record<string,unknown>|FormData) {
  const chat=body instanceof FormData?body.get("chat_id"):body.chat_id;
  if(chat===undefined||chat===null)return;
  const key=token.split(":")[0]+":"+String(chat);
  let slot=sendSlots.get(key);
  if(!slot){slot={tail:Promise.resolve(),next:0};sendSlots.set(key,slot);}
  const current=slot;
  const wait=current.tail.then(async()=>{
    const delay=Math.max(0,current.next-Date.now());
    if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
    current.next=Date.now()+1050;
  });
  current.tail=wait.catch(()=>{});
  await wait;
  if(sendSlots.size>1000)for(const [id,value] of sendSlots)if(value.next<Date.now()-60000)sendSlots.delete(id);
}
export async function telegram<T>(token:string,method:string,body:Record<string,unknown>|FormData):Promise<T> {
  if(!/^\d+:[A-Za-z0-9_-]+$/.test(token))throw new TelegramError(401);
  await reserveSendSlot(token,body);
  let response:Awaited<ReturnType<typeof telegramFetch>>;
  try {
    response=await timed('telegram.request', () => telegramFetch("https://api.telegram.org/bot"+token+"/"+method,{
      method:"POST",body:body instanceof FormData?body:JSON.stringify(styleTelegramKeyboard(body)),
      ...(body instanceof FormData?{}:{headers:{"Content-Type":"application/json"}}),
      signal:AbortSignal.timeout(20000),cache:"no-store",
    }));
  } catch { throw new TelegramError(503); }
  const data=await response.json().catch(()=>null);
  if(!response.ok||!data?.ok)throw new TelegramError(data?.error_code??response.status, data?.parameters?.retry_after, /message is not modified/i.test(data?.description??""));
  recordIntegrationSuccess('telegram');
  return data.result as T;
}
export function retryDelay(attempt:number,retryAfter?:number) {
  return Math.max(retryAfter??0,Math.min(3600,2**Math.min(attempt,12))) * 1000;
}
