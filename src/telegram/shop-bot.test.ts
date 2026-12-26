import {beforeEach,describe,expect,it,vi} from "vitest";
const mocks=vi.hoisted(()=>({
  api:vi.fn(),search:vi.fn(),product:vi.fn(),link:vi.fn(),limit:vi.fn(),sessions:[] as Record<string,unknown>[],
}));
vi.mock("./api",()=>({telegram:mocks.api,TelegramError:class extends Error{}}));
vi.mock("./limits",()=>({allowOperatorRequest:mocks.limit}));
vi.mock("./shop-catalog",()=>({searchShopProducts:mocks.search,getShopProduct:mocks.product}));
vi.mock("./shop-links",()=>({createShopLink:mocks.link}));
import {handleTelegramShop} from "./shop-bot";
const db={collection:()=>({
  insertOne:async(doc:Record<string,unknown>)=>{mocks.sessions.push({...doc});},
  findOne:async(q:Record<string,unknown>)=>mocks.sessions.find(s=>Object.entries(q).every(([k,v])=>k==="expiresAt"?true:s[k]===v))??null,
  findOneAndUpdate:async(q:Record<string,unknown>,update:{$set:Record<string,unknown>})=>{
    const row=mocks.sessions.find(s=>["_id","owner","chat","revision"].every(k=>s[k]===q[k]));
    if(!row)return null;
    Object.assign(row,update.$set);return {...row};
  },
  updateOne:async()=>({}),
})};
const product={id:"p",title:"روغن",variants:[{id:"v",sku:"sku",model:"fixed",price:500,available:4}]};
const context=(overrides:Record<string,unknown>={})=>({
  db,token:"123:test",settings:{users:["42"],enabled:true},chat:"99",user:"99",
  privateChat:true,groupAllowed:false,operator:false,...overrides,
}) as unknown as Parameters<typeof handleTelegramShop>[0];
const msg=(text:string)=>({message:{text}});
const click=(data:string)=>({callback_query:{id:"cb",data,message:{message_id:1}}});
function action(name:string) {
  const s=mocks.sessions[0];
  return "shop:"+s._id+":"+Number(s.revision).toString(36)+":"+name;
}
describe("Telegram shopping",()=>{
  beforeEach(()=>{
    mocks.sessions.length=0;
    mocks.api.mockReset().mockResolvedValue({message_id:1});
    mocks.limit.mockReset().mockResolvedValue(true);
    mocks.search.mockReset().mockResolvedValue({products:[product],more:false});
    mocks.product.mockReset().mockResolvedValue(product);
    mocks.link.mockReset().mockResolvedValue("https://example.com/cart?tg_order=abc");
    vi.stubEnv("STORE_PUBLIC_URL","https://example.com");
  });
  it("allows a public customer to select a variant and receive a checkout link",async()=>{
    expect(await handleTelegramShop(context({update:msg("/shop")}))).toBe(true);
    await handleTelegramShop(context({update:click(action("p0"))}));
    await handleTelegramShop(context({update:click(action("v0"))}));
    await handleTelegramShop(context({update:click(action("inc"))}));
    const stale=action("accept");
    await handleTelegramShop(context({update:click(stale)}));
    expect(mocks.sessions[0].lines).toEqual([{productId:"p",variantId:"v",qty:2}]);
    await handleTelegramShop(context({update:click(stale)}));
    expect(mocks.sessions[0].lines).toHaveLength(1);
    await handleTelegramShop(context({update:click(action("finish"))}));
    expect(mocks.link).toHaveBeenCalledWith(db,[{productId:"p",variantId:"v",qty:2}],"https://example.com","99","customer");
  });
  it("does not grant customers operator access or allow another user to use a session",async()=>{
    await handleTelegramShop(context({update:msg("/neworder")}));
    expect(mocks.sessions).toHaveLength(0);
    await handleTelegramShop(context({update:msg("/shop")}));
    await handleTelegramShop(context({user:"88",chat:"88",update:click(action("p0"))}));
    expect(mocks.sessions[0].stage).toBe("products");
    expect(mocks.link).not.toHaveBeenCalled();
  });
  it("requires a registered operator for the admin flow and does not expose it in groups",async()=>{
    const operator=context({user:"42",chat:"42",operator:true,update:msg("/neworder")});
    await handleTelegramShop(operator);
    expect(mocks.sessions[0].mode).toBe("operator");
    await handleTelegramShop(context({privateChat:false,groupAllowed:false,update:click("shop:operator")}));
    expect(mocks.sessions).toHaveLength(1);
  });
  it("rejects quantities exceeding current stock",async()=>{
    await handleTelegramShop(context({update:msg("/shop")}));
    await handleTelegramShop(context({update:click(action("p0"))}));
    await handleTelegramShop(context({update:click(action("v0"))}));
    for(let i=0;i<8;i++)await handleTelegramShop(context({update:click(action("inc"))}));
    expect(mocks.sessions[0].draftQty).toBe(4);
    await handleTelegramShop(context({update:click(action("dec"))}));
    await handleTelegramShop(context({update:click(action("accept"))}));
    expect(mocks.sessions[0].lines).toEqual([{productId:"p",variantId:"v",qty:3}]);
  });
});
