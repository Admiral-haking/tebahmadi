import {beforeEach,describe,expect,it,vi} from "vitest";
import {newShopToken,shopTokenHash} from "./shop-domain";
const mocks=vi.hoisted(()=>({resolve:vi.fn(),insert:vi.fn(),attribution:vi.fn(),find:vi.fn()}));
vi.mock("./shop-catalog",()=>({resolveShopSelections:mocks.resolve}));
import {createShopLink,readShopLink} from "./shop-links";
const db={collection:(name:string)=>({insertOne:name==="telegram_shop_link_attribution"?mocks.attribution:mocks.insert,findOne:mocks.find,updateOne:async()=>({})})} as unknown as Parameters<typeof createShopLink>[0];
const selections=[{productId:"p",variantId:"v",qty:2}];
describe("Telegram order links",()=>{
  beforeEach(()=>{mocks.resolve.mockReset();mocks.insert.mockReset();mocks.attribution.mockReset();mocks.find.mockReset();});
  it("only creates a link for currently available selections and stores a hash",async()=>{
    mocks.resolve.mockResolvedValue(null);
    expect(await createShopLink(db,selections,"https://example.com","42","operator")).toBeNull();
    expect(mocks.insert).not.toHaveBeenCalled();
    mocks.resolve.mockResolvedValue([{line:{},qty:2}]);
    const url=await createShopLink(db,selections,"https://example.com","42","operator");
    const token=new URL(url!).searchParams.get("tg_order")!;
    expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({_id:shopTokenHash(token),lines:selections,mode:"operator"}));
    expect(mocks.attribution).toHaveBeenCalledWith(expect.objectContaining({createdBy:"42",reference:mocks.insert.mock.calls[0][0].reference}));
    expect(JSON.stringify(mocks.insert.mock.calls)).not.toContain(token);
  });
  it("rejects malformed, expired or revoked links and rechecks stock on read",async()=>{
    expect((await readShopLink(db,"bad")).status).toBe(400);
    expect(mocks.find).not.toHaveBeenCalled();
    const token=newShopToken();
    mocks.find.mockResolvedValue(null);
    expect((await readShopLink(db,token)).status).toBe(404);
    expect(mocks.find).toHaveBeenCalledWith(expect.objectContaining({_id:shopTokenHash(token),expiresAt:{$gt:expect.any(Date)},revokedAt:{$exists:false}}));
    mocks.find.mockResolvedValue({lines:selections});
    mocks.resolve.mockResolvedValue(null);
    expect((await readShopLink(db,token)).status).toBe(409);
    mocks.resolve.mockResolvedValue([{line:{title:"روغن"},qty:2}]);
    expect((await readShopLink(db,token)).status).toBe(200);
  });
  it("reports changed prices while retaining distinct selected variants",async()=>{
    const token=newShopToken();
    const lines=[{productId:"p",variantId:"v1",qty:1},{productId:"p",variantId:"v2",qty:2}];
    mocks.find.mockResolvedValue({lines,quotedPrices:[{variantId:"v1",unitPrice:100},{variantId:"v2",unitPrice:200}]});
    mocks.resolve.mockResolvedValue([
      {line:{variantId:"v1",unitPriceBase:100,variantOfferAmount:0},qty:1},
      {line:{variantId:"v2",unitPriceBase:250,variantOfferAmount:20},qty:2},
    ]);
    const result=await readShopLink(db,token);
    expect(result).toMatchObject({status:200,priceChanged:true});
    expect(mocks.resolve).toHaveBeenCalledWith(lines);
    mocks.resolve.mockResolvedValue(null);
    expect((await readShopLink(db,token)).status).toBe(409);
  });
});
