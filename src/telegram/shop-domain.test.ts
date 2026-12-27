import {describe,expect,it} from "vitest";
import {addShopSelection,isShopToken,newShopToken,parseShopQuantity,publicShopOrigin,shopTokenHash,validShopQuantity} from "./shop-domain";
describe("Telegram shop links",()=>{
  it("uses opaque tokens and only accepts HTTPS storefront origins",()=>{
    const token=newShopToken();
    expect(isShopToken(token)).toBe(true);
    expect(shopTokenHash(token)).toHaveLength(64);
    expect(isShopToken("../bad")).toBe(false);
    expect(publicShopOrigin("https://tebahmadi.ir/path")).toBe("https://tebahmadi.ir");
    expect(publicShopOrigin("http://tebahmadi.ir")).toBeNull();
    expect(publicShopOrigin("https://user:pass@example.com")).toBeNull();
  });
  it("normalizes Persian quantities and enforces limits",()=>{
    expect(parseShopQuantity("۲",false)).toBe(2);
    expect(parseShopQuantity("٠٫٥",true)).toBe(.5);
    expect(parseShopQuantity("1.5",false)).toBeNull();
    expect(parseShopQuantity("1001",true)).toBeNull();
    expect(validShopQuantity(3,{priceModel:"fixed",available:2})).toBe(false);
    expect(validShopQuantity(.5,{priceModel:"per_unit",available:2})).toBe(true);
  });
  it("merges matching variants without changing the original cart",()=>{
    const lines=[{productId:"p",variantId:"v",qty:1}];
    expect(addShopSelection(lines,{...lines[0],qty:2})).toEqual([{...lines[0],qty:3}]);
    expect(lines[0].qty).toBe(1);
  });
  it("keeps different variants of the same product separate",()=>{
    const lines=[{productId:"p",variantId:"small",qty:1}];
    expect(addShopSelection(lines,{productId:"p",variantId:"large",qty:2})).toEqual([
      ...lines,{productId:"p",variantId:"large",qty:2},
    ]);
  });
});
