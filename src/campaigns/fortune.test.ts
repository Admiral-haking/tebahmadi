import { describe, expect, it, vi } from "vitest";
import poems from "./hafez.json";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/campaigns/yalda/fortune/route";

const request=(ip:string)=>new NextRequest("http://localhost/api/campaigns/yalda/fortune",{method:"POST",headers:{"x-forwarded-for":ip}});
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
      vi.stubEnv("MONGO_URI", "");
      vi.stubEnv("YALDA_PREVIEW", "0");
      expect((await POST(request("198.51.100.1"))).status).toBe(404);
      vi.stubEnv("YALDA_PREVIEW", "1");
      const res = await POST(request("198.51.100.2"));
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

it("rate limits repeated public fortune requests per client",async()=>{
 vi.stubEnv("YALDA_PREVIEW","1");
 vi.stubEnv("MONGO_URI","");
 const req=request("198.51.100.77");
 for(let i=0;i<20;i++)expect((await POST(req)).status).toBe(200);
 expect((await POST(req)).status).toBe(429);
 vi.unstubAllEnvs();
});

it("keeps the production preview private without an administrator", async () => {
  try {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("YALDA_PREVIEW", "1");
    vi.stubEnv("CAMPAIGN_CHECKOUT", "0");
    expect((await POST(request("198.51.100.88"))).status).toBe(404);
    const preview = new NextRequest("http://localhost/api/campaigns/yalda/fortune?preview=1", { method: "POST" });
    expect((await POST(preview)).status).toBe(404);
  } finally { vi.unstubAllEnvs(); }
});

it("rejects cross-site fortune requests before checking publication", async () => {
  vi.stubEnv("YALDA_PREVIEW", "0");
  vi.stubEnv("CAMPAIGN_EVENTS", "0");
  try {
    const req = new NextRequest("http://localhost/api/campaigns/yalda/fortune", {
      method: "POST", headers: { origin: "https://untrusted.example", "sec-fetch-site": "cross-site" },
    });
    expect((await POST(req)).status).toBe(403);
  } finally { vi.unstubAllEnvs(); }
});
