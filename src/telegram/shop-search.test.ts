import {describe,expect,it} from "vitest";
import {shopSearchFilter} from "./shop-search";

describe("Telegram catalog search",()=>{
  it("matches Arabic/Persian letters, digits and half spaces safely",()=>{
    const filter=shopSearchFilter("روغن نارگيل ۶۰");
    const clauses=filter.$and as Array<{$or:Array<Record<string,{$regex:string}>>}>;
    expect(clauses).toHaveLength(3);
    const patterns=clauses.map(c=>new RegExp(c.$or[0].title.$regex,"i"));
    expect(patterns[1].test("نارگیل")).toBe(true);
    expect(patterns[2].test("٦۰")).toBe(true);
    expect(patterns[0].test("روغن")).toBe(true);
    const literal=shopSearchFilter("a.*[b]").$and as typeof clauses;
    expect(new RegExp(literal[0].$or[0].title.$regex).test("axxxb")).toBe(false);
  });
  it("searches each word across title, SKU and barcode, and handles blank input",()=>{
    expect(shopSearchFilter("  ")).toEqual({});
    const filter=shopSearchFilter("روغن مو");
    expect(filter.$and).toHaveLength(2);
    expect(JSON.stringify(filter)).toContain("variants.barcode");
  });
});
