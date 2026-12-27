import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks=vi.hoisted(()=>({find:vi.fn(),statuses:vi.fn(),detail:vi.fn(),update:vi.fn(),change:vi.fn(),persist:vi.fn(),advance:vi.fn()}));
vi.mock("@/orders/models/Invoice",()=>({InvoiceModel:{findById:mocks.find,updateOne:mocks.update}}));
vi.mock("@/services/tapin/orders",()=>({getTapinOrderStatuses:mocks.statuses,getTapinOrder:mocks.detail,changeTapinOrderStatus:mocks.change}));
vi.mock("@/services/tapin/persist-status",()=>({persistTapinStatus:mocks.persist}));
vi.mock("@/services/tapin/sync",()=>({advanceTapinInvoiceProgress:mocks.advance}));
import { changeTelegramShipment, refreshTelegramShipment } from "./shipment-service";

describe("Telegram Tapin operations",()=>{
  const order={_id:"id",updatedAt:"v1",tapinShipment:{orderId:42,status:1,shopId:"shop",statusHistory:[{status:1}]}};
  beforeEach(()=>{
    vi.resetAllMocks();
    mocks.find.mockReturnValue({lean:async()=>order});
    mocks.statuses.mockResolvedValue({list:[{order_id:42,status:1,barcode:"123456"}]});
    mocks.detail.mockResolvedValue({status:1});
    mocks.update.mockResolvedValue({matchedCount:1});
    mocks.change.mockResolvedValue({status:2,barcode:"123456"});
    mocks.persist.mockResolvedValue({found:true,barcode:"123456"});
    mocks.advance.mockResolvedValue(undefined);
  });
  it("refreshes and synchronizes the customer order using the existing pipeline",async()=>{
    expect((await refreshTelegramShipment("id",order.tapinShipment)).ok).toBe(true);
    expect(mocks.persist).toHaveBeenCalledWith(expect.objectContaining({invoiceId:"id",status:1,source:"sync"}));
    expect(mocks.advance).toHaveBeenCalledWith("id");
  });
  it("checks remote state and records only the allowed next step",async()=>{
    expect((await changeTelegramShipment("id",2,"v1")).ok).toBe(true);
    expect(mocks.change).toHaveBeenCalledWith(42,2,"shop");
    expect(mocks.persist).toHaveBeenCalledWith(expect.objectContaining({status:2,source:"manual"}));
  });
  it("rejects stale, forbidden and changed remote states",async()=>{
    expect((await changeTelegramShipment("id",2,"old")).ok).toBe(false);
    expect((await changeTelegramShipment("id",80,"v1")).ok).toBe(false);
    mocks.detail.mockResolvedValue({status:7});
    expect((await changeTelegramShipment("id",2,"v1")).ok).toBe(false);
    expect(mocks.change).not.toHaveBeenCalled();
  });
  it("does not claim success after a network error",async()=>{
    mocks.change.mockRejectedValue(Error("network"));
    expect(await changeTelegramShipment("id",2,"v1")).toEqual(expect.objectContaining({ok:false,message:expect.stringContaining("استعلام")}));
    expect(mocks.persist).not.toHaveBeenCalled();
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({'tapinShipment.actionLock.owner':expect.any(String)}),
      expect.objectContaining({$set:expect.objectContaining({'tapinShipment.actionLock.state':'unknown'})}));
    mocks.statuses.mockRejectedValue(Error("network"));
    expect((await refreshTelegramShipment("id",order.tapinShipment)).ok).toBe(false);
  });
});
