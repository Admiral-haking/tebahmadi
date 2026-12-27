import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks=vi.hoisted(()=>({aggregate:vi.fn(),send:vi.fn()}));
vi.mock("@/orders/models/Invoice",()=>({InvoiceModel:{aggregate:mocks.aggregate}}));
vi.mock("./api",()=>({telegram:mocks.send}));
import { handleOperatorLinks } from "./operator-links";

describe("operator order attribution",()=>{
  beforeEach(()=>{mocks.aggregate.mockReset();mocks.send.mockReset();});
  it("does not allow an operator to inspect another operator's orders",async()=>{
    await handleOperatorLinks({} as never,"1:test","42","42","/operatororders 99");
    expect(mocks.aggregate).not.toHaveBeenCalled();
    expect(mocks.send).toHaveBeenCalledWith("1:test","sendMessage",expect.objectContaining({text:expect.stringContaining("دسترسی مدیر")}));
  });
  it("queries durable attribution for the authorized operator and escapes order numbers",async()=>{
    mocks.aggregate.mockResolvedValue([{number:"INV-<1>",status:"paid"}]);
    await handleOperatorLinks({} as never,"1:test","42","42","/operatororders");
    expect(mocks.aggregate).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({$match:expect.objectContaining({$or:expect.any(Array)})}),
    ]));
    expect(mocks.send).toHaveBeenCalledWith("1:test","sendMessage",expect.objectContaining({text:expect.stringContaining("INV-&lt;1&gt;")}));
  });
});
