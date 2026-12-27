import {beforeEach,describe,expect,it,vi} from "vitest";
const mocks=vi.hoisted(()=>({
  api:vi.fn(),search:vi.fn(),categories:vi.fn(),product:vi.fn(),products:vi.fn(),photo:vi.fn(),link:vi.fn(),limit:vi.fn(),quote:vi.fn(),carriers:vi.fn(),sessions:[] as Record<string,unknown>[],drafts:[] as Record<string,unknown>[],
}));
vi.mock("./api",()=>({telegram:mocks.api,TelegramError:class extends Error{}}));
vi.mock("./limits",()=>({allowOperatorRequest:mocks.limit}));
vi.mock("./shop-catalog",()=>({searchShopProducts:mocks.search,shopCategories:mocks.categories,getShopProduct:mocks.product,getShopProducts:mocks.products}));
vi.mock("./shop-photo",()=>({sendShopPhoto:mocks.photo}));
vi.mock("./shop-links",()=>({createShopLink:mocks.link}));
vi.mock("./shop-quote",async importOriginal=>({
  ...await importOriginal<typeof import("./shop-quote")>(),
  quoteTelegramShop:mocks.quote,shopCarriers:mocks.carriers,
}));
import {handleTelegramShop} from "./shop-bot";
const matches=(s:Record<string,unknown>,q:Record<string,unknown>)=>Object.entries(q).every(([k,v])=>{
  if(k==="expiresAt")return true;
  if(v&&typeof v==="object") {
    const op=v as {$in?:unknown[];$ne?:unknown;$lt?:number;$lte?:number};
    if(op.$in)return op.$in.includes(s[k]);
    if("$ne" in op)return s[k]!==op.$ne;
    if(op.$lt!==undefined)return Number(s[k])<op.$lt;
    if(op.$lte!==undefined)return Number(s[k])<=op.$lte;
  }
  return s[k]===v;
});
const db={collection:(name:string)=>{
  const rows=name==="telegram_shop_drafts"?mocks.drafts:mocks.sessions;
  return {
    insertOne:async(doc:Record<string,unknown>)=>{rows.push({...doc});},
    findOne:async(q:Record<string,unknown>)=>rows.find(s=>matches(s,q))??null,
    findOneAndUpdate:async(q:Record<string,unknown>,update:{$set:Record<string,unknown>})=>{
      const row=rows.find(s=>["_id","owner","chat","revision"].every(k=>s[k]===q[k]));
      if(!row)return null;
      Object.assign(row,update.$set);
      for(const k of Object.keys((update as unknown as {$unset?:Record<string,unknown>}).$unset??{}))delete row[k];
      return {...row};
    },
    updateOne:async(q:Record<string,unknown>,u:{$set:Record<string,unknown>},options?:{upsert?:boolean})=>{
      const row=rows.find(s=>matches(s,q));
      if(row)Object.assign(row,u.$set);
      else if(options?.upsert)rows.push({_id:q._id,...u.$set});
      return {};
    },
    deleteOne:async(q:Record<string,unknown>)=>{
      const i=rows.findIndex(s=>matches(s,q));if(i>=0)rows.splice(i,1);return {};
    },
  };
}};
const product={id:"p",title:"روغن",variants:[{id:"v",sku:"sku",model:"fixed",price:500,available:4}]};
const context=(overrides:Record<string,unknown>={})=>({
  db,token:"123:test",settings:{users:["42"],enabled:true,imageQuality:85},chat:"99",user:"99",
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
    mocks.drafts.length=0;
    mocks.api.mockReset().mockResolvedValue({message_id:1});
    mocks.limit.mockReset().mockResolvedValue(true);
    mocks.search.mockReset().mockResolvedValue({products:[product],more:false});
    mocks.categories.mockReset().mockResolvedValue([{id:"cat",name:"روغن‌های طبیعی"}]);
    mocks.product.mockReset().mockResolvedValue(product);
    mocks.products.mockReset().mockResolvedValue([product]);
    mocks.photo.mockReset().mockResolvedValue(undefined);
    mocks.link.mockReset().mockResolvedValue("https://example.com/cart?tg_order=abc");
    mocks.quote.mockReset();
    mocks.carriers.mockReset().mockResolvedValue([{id:"post",name:"پست"}]);
    vi.stubEnv("STORE_PUBLIC_URL","https://example.com");
  });
  it("offers account and support actions in the public menu",async()=>{
    await handleTelegramShop(context({update:msg('/start')}));
    expect(mocks.api).toHaveBeenCalledWith('123:test','sendMessage',expect.objectContaining({
      reply_markup:expect.objectContaining({inline_keyboard:expect.arrayContaining([
        expect.arrayContaining([expect.objectContaining({callback_data:'customer:menu:orders'})]),
        expect.arrayContaining([expect.objectContaining({callback_data:'customer:menu:support'})]),
      ])}),
    }));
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
    expect(mocks.link).toHaveBeenCalledWith(db,[{productId:"p",variantId:"v",qty:2}],"https://example.com","99","customer",undefined);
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
  it("changes quantities in the basket and confirms clearing separately",async()=>{
    await handleTelegramShop(context({update:msg("/shop")}));
    for(const a of ["p0","v0","accept","binc0"])await handleTelegramShop(context({update:click(action(a))}));
    expect(mocks.sessions[0].lines).toEqual([{productId:"p",variantId:"v",qty:2}]);
    await handleTelegramShop(context({update:click(action("bdec0"))}));
    expect(mocks.sessions[0].lines).toEqual([{productId:"p",variantId:"v",qty:1}]);
    await handleTelegramShop(context({update:click(action("clear"))}));
    expect(mocks.sessions[0].lines).toHaveLength(1);
    await handleTelegramShop(context({update:click(action("clear_no"))}));
    await handleTelegramShop(context({update:click(action("clear"))}));
    await handleTelegramShop(context({update:click(action("clear_yes"))}));
    expect(mocks.sessions[0].lines).toEqual([]);
  });
  it("offers a photo only for the selected variant",async()=>{
    mocks.product.mockResolvedValue({...product,variants:[{...product.variants[0],mediaId:"image"}]});
    await handleTelegramShop(context({update:msg("/shop")}));
    for(const a of ["p0","v0","photo"])await handleTelegramShop(context({update:click(action(a))}));
    expect(mocks.photo).toHaveBeenCalledWith(db,"123:test","99","image",85,"روغن");
  });
  it("accepts plain search input and returns to the existing menu",async()=>{
    await handleTelegramShop(context({update:msg("/shop")}));
    await handleTelegramShop(context({update:click(action("search"))}));
    expect(await handleTelegramShop(context({update:msg("روغن نارگیل")}))).toBe(true);
    expect(mocks.sessions[0]).toMatchObject({stage:"products",query:"روغن نارگیل"});
    expect(mocks.sessions).toHaveLength(1);
  });
  it("resumes a basket when /shop is sent during a search instead of creating another session",async()=>{
    await handleTelegramShop(context({update:msg("/shop")}));
    for(const a of ["p0","v0","accept"])await handleTelegramShop(context({update:click(action(a))}));
    await handleTelegramShop(context({update:click(action("browse"))}));
    await handleTelegramShop(context({update:click(action("search"))}));
    await handleTelegramShop(context({update:msg("/shop")}));
    expect(mocks.sessions).toHaveLength(1);
    expect(mocks.sessions[0].lines).toHaveLength(1);
    expect(mocks.sessions[0].stage).toBe("basket");
  });
  it("restores the saved basket after the interactive session expires",async()=>{
    await handleTelegramShop(context({update:msg("/shop")}));
    for(const a of ["p0","v0","accept"])await handleTelegramShop(context({update:click(action(a))}));
    expect(mocks.drafts).toHaveLength(1);
    mocks.sessions.length=0;
    await handleTelegramShop(context({update:msg("/shop")}));
    expect(mocks.sessions[0]).toMatchObject({stage:"basket",lines:[{productId:"p",variantId:"v",qty:1}]});
  });
  it("offers a recovery action for an empty search",async()=>{
    mocks.search.mockResolvedValue({products:[],more:false});
    await handleTelegramShop(context({update:msg("/shop")}));
    const sent=mocks.api.mock.calls.find(([,method])=>method==="sendMessage")?.[2];
    expect(JSON.stringify(sent)).toContain("تغییر جست‌وجو");
  });
  it("uses the current revision for every button after rendering the catalog",async()=>{
    await handleTelegramShop(context({update:msg("/shop")}));
    const body=mocks.api.mock.calls.find(([,method])=>method==="sendMessage")?.[2];
    const buttons=body.reply_markup.inline_keyboard.flat();
    expect(buttons.every((b:{callback_data:string})=>b.callback_data.includes(":"+Number(mocks.sessions[0].revision).toString(36)+":"))).toBe(true);
    await handleTelegramShop(context({update:click(action("basket"))}));
    expect(mocks.sessions[0].stage).toBe("basket");
  });
  it("cancels a prompt without losing the basket and resumes paused sessions",async()=>{
    await handleTelegramShop(context({update:msg("/shop")}));
    for(const a of ["p0","v0","accept","close","resume","browse","search","cancel_input"])
      await handleTelegramShop(context({update:click(action(a))}));
    expect(mocks.sessions[0]).toMatchObject({stage:"products",lines:[{productId:"p",variantId:"v",qty:1}]});
    expect(mocks.sessions).toHaveLength(1);
  });
  it("handles direct search commands for customers and operators",async()=>{
    await handleTelegramShop(context({update:msg("/search روغن نارگیل")}));
    expect(mocks.search).toHaveBeenCalledWith("روغن نارگیل",0,undefined);
    expect(mocks.sessions[0].mode).toBe("customer");
  });
  it("filters by a selected category and resets it for all products",async()=>{
    await handleTelegramShop(context({update:msg("/shop")}));
    for(const a of ["categories","c0"])await handleTelegramShop(context({update:click(action(a))}));
    expect(mocks.search).toHaveBeenLastCalledWith("",0,"cat");
    await handleTelegramShop(context({update:click(action("all"))}));
    expect(mocks.search).toHaveBeenLastCalledWith("",0,undefined);
  });
  it("preserves the basket when link creation fails",async()=>{
    await handleTelegramShop(context({update:msg("/shop")}));
    for(const a of ["p0","v0","accept"])await handleTelegramShop(context({update:click(action(a))}));
    mocks.link.mockRejectedValueOnce(Error("temporary"));
    await handleTelegramShop(context({update:click(action("finish"))}));
    expect(mocks.sessions[0]).toMatchObject({stage:"basket",lines:[{productId:"p",variantId:"v",qty:1}]});
    await handleTelegramShop(context({update:click(action("finish"))}));
    expect(mocks.sessions[0].stage).toBe("done");
  });
  it("carries an explicitly selected campaign gift into the checkout link",async()=>{
    const option={id:"gift-1",group:"g",limit:1,locked:false,confirmed:false,
      replaces:[],excludes:[],requires:[],reason:"",title:"هدیه",gift:"هدیه"};
    mocks.quote.mockResolvedValue({subtotal:500,discount:0,shipping:10,total:510,
      options:[option],gifts:[],requirements:[],context:"campaign:1"});
    await handleTelegramShop(context({update:msg("/shop")}));
    for(const a of ["p0","v0","accept","destination"])
      await handleTelegramShop(context({update:click(action(a))}));
    await handleTelegramShop(context({update:msg("تهران، تهران")}));
    for(const a of ["carrier0","reward0","basket","finish"])
      await handleTelegramShop(context({update:click(action(a))}));
    expect(mocks.link).toHaveBeenCalledWith(db,[{productId:"p",variantId:"v",qty:1}],
      "https://example.com","99","customer",{context:"campaign:1",ids:["gift-1"]});
  });
  it("clears a gift selection when the campaign changes before confirmation",async()=>{
    const option={id:"gift-1",group:"g",limit:1,locked:false,confirmed:false,
      replaces:[],excludes:[],requires:[],reason:"",title:"هدیه"};
    const quote={subtotal:500,discount:0,shipping:10,total:510,options:[option],
      gifts:[],requirements:[],context:"campaign:1"};
    mocks.quote.mockResolvedValue(quote);
    await handleTelegramShop(context({update:msg("/shop")}));
    for(const a of ["p0","v0","accept","destination"])
      await handleTelegramShop(context({update:click(action(a))}));
    await handleTelegramShop(context({update:msg("تهران، تهران")}));
    await handleTelegramShop(context({update:click(action("carrier0"))}));
    mocks.quote.mockResolvedValue({...quote,context:"campaign:2"});
    await handleTelegramShop(context({update:click(action("reward0"))}));
    expect(mocks.sessions[0].rewards).toEqual([]);
  });
  it("opens a cancellable search from the management menu",async()=>{
    await handleTelegramShop(context({user:"42",chat:"42",operator:true,update:click("menu:action:search")}));
    expect(mocks.sessions[0]).toMatchObject({stage:"search",mode:"operator"});
    await handleTelegramShop(context({user:"42",chat:"42",operator:true,update:msg("روغن")}));
    expect(mocks.search).toHaveBeenLastCalledWith("روغن",0,undefined);
  });
});
