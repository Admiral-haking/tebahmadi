import { describe, expect, it } from "vitest";
import { reportCatchup } from "./reports";

describe("report catch-up",()=>{
  it("recovers missed Tehran days without scheduling today's report early",()=>{
    const result=reportCatchup(new Date("2026-12-24T04:00:00Z"),new Date("2026-12-21T06:00:00Z"),9,90);
    expect(result.windows.filter(w=>w.period==="daily").map(w=>w.key)).toEqual([
      "daily:2026-12-21","daily:2026-12-22","daily:2026-12-23",
    ]);
    expect(result.next.toISOString()).toBe("2026-12-23T20:30:00.000Z");
  });
  it("bounds recovery and includes weekly windows",()=>{
    const result=reportCatchup(new Date("2026-12-25T12:00:00Z"),new Date("2026-01-01T12:00:00Z"),9,7);
    expect(result.windows.filter(w=>w.period==="daily").length).toBeLessThanOrEqual(8);
    expect(result.windows.some(w=>w.period==="weekly")).toBe(true);
  });
});
