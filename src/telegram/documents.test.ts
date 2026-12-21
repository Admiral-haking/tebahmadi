import { describe, expect, it } from "vitest";
import { documentLines, makeDocument } from "./documents";
describe("Telegram documents",()=>{
  const order={_id:"id",number:"42",lines:[{title:"عسل",sku:"H",qty:2,lineTotal:100}],grandTotal:100};
  it("renders a PDF and invoice image",async()=>{
    const pdf=await makeDocument(order,"invoice");
    expect(pdf.subarray(0,8).toString()).toBe("%PDF-1.4");
    expect(pdf.toString("latin1")).toContain("/Type /Pages");
    const image=await makeDocument(order,"invoice_image");
    expect(image[0]).toBe(0xff);expect(image[1]).toBe(0xd8);
  });
  it("omits private fields from documents",()=>{
    const input={...order,addressSnapshot:{fname:"a",phone:"secret",address:"secret"}};
    expect(documentLines(input,"invoice").join(" ")).not.toContain("secret");
  });
});
