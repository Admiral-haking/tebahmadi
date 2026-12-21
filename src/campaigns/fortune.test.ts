import { describe, expect, it, vi } from "vitest";
import poems from "./hafez.json";
import { POST } from "@/app/api/campaigns/yalda/fortune/route";

describe("fortune preview", () => {
  it("has a complete sequence of nonempty couplets", () => {
    expect(poems).toHaveLength(495);
    expect(
      poems.every(
        (p) =>
          p.length > 0 && p.length % 2 === 0 && p.every((line) => line.trim()),
      ),
    ).toBe(true);
    expect(new Set(poems.map((p) => p.join(" "))).size).toBe(495);
  });
  it("fails closed and returns only a guest reading when enabled", async () => {
    try {
      vi.stubEnv("YALDA_PREVIEW", "0");
      expect((await POST()).status).toBe(404);
      vi.stubEnv("YALDA_PREVIEW", "1");
      const res = await POST();
      expect(res.headers.get("cache-control")).toContain("no-store");
      const body = await res.json();
      expect(body).toEqual({
        number: expect.any(Number),
        lines: poems[body.number - 1],
        reflection: expect.any(String),
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

it("respects the editor's enabled set and interpretation",async()=>{
 const {pickFortune}=await import("./fortune");
 const settings=poems.map((_,i)=>({_id:i+1,enabled:false,reflection:"تعبیر منتخب"}));
 expect(pickFortune(settings)).toBeNull();
 settings[3].enabled=true;
 expect(pickFortune(settings)).toMatchObject({number:4,lines:poems[3],reflection:"تعبیر منتخب"});
});
