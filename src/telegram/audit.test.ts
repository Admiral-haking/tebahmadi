import { describe, expect, it } from "vitest";
import { auditExpiry } from "./audit";

describe("Telegram audit retention",()=>{
  it("keeps records indefinitely by default and expires opted-in records",()=>{
    const at=new Date("2026-01-01T00:00:00Z");
    expect(auditExpiry(at,0)).toBeUndefined();
    expect(auditExpiry(at,30)?.toISOString()).toBe("2026-01-31T00:00:00.000Z");
  });
});
