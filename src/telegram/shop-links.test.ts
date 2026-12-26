import {beforeEach,describe,expect,it,vi} from "vitest";
import {newShopToken,shopTokenHash} from "./shop-domain";
const mocks=vi.hoisted(()=>({resolve:vi.fn(),insert:vi.fn(),find:vi.fn()}));
vi.mock("./shop-catalog",()=>({resolveShopSelections:mocks.resolve}));
import {createShopLink,readShopLink} from "./shop-links";
const db={collection:()=>({insertOne:mocks.insert,findOne:mocks.find})} as unknown as Parameters<typeof createShopLink>[0];
const selections=[{productId:"p",variantId:"v",qty:2}];
describe("Telegram order links",()=>{
  beforeEach(()=>{mocks.resolve.mockReset();mocks.insert.mockReset();mocks.find.mockReset();});
  it("only creates a link for currently available selections and stores a hash",async()=>{
    mocks.resolve.mockResolvedValue(null);
    expect(await createShopLink(db,selections,"https://example.com","42","operator")).toBeNull();
    expect(mocks.insert).not.toHaveBeenCalled();
    mocks.resolve.mockResolvedValue([{line:{},qty:2}]);
    const url=await createShopLink(db,selections,"https://example.com","42","operator");
    const token=new URL(url!).searchParams.get("tg_order")!;
    expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({_id:shopTokenHash(token),lines:selections,mode:"operator"}));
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
});
