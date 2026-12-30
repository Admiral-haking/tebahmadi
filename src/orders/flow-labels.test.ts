import { describe, expect, it } from "vitest";
import { getOrderFlowStatusLabel, getOrderSourceLabel } from "./flow-labels";

describe("admin order-flow labels", () => {
  it.each([
    ["website:canceled", "لغوشده"],
    ["site:packed-posted", "ارسال‌شده"],
    ["website:order-finished", "تحویل‌شده"],
    ["awaiting_payment", "در انتظار پرداخت"],
  ])("localizes %s", (status, expected) => {
    expect(getOrderFlowStatusLabel(status)).toBe(expected);
  });

  it("keeps already Persian service statuses and hides unknown internal codes", () => {
    expect(getOrderFlowStatusLabel("در حال بررسی توسط پست")).toBe("در حال بررسی توسط پست");
    expect(getOrderFlowStatusLabel("some_internal_code")).toBe("در حال بررسی");
  });

  it.each([
    ["website", "سایت"],
    ["digikala", "دیجی‌کالا"],
    ["snapp", "اسنپ‌شاپ"],
    ["unknown_vendor", "سامانهٔ بیرونی"],
  ])("localizes service %s", (serviceId, expected) => {
    expect(getOrderSourceLabel(serviceId)).toBe(expected);
  });
});
