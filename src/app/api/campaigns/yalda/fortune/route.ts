import { pickFortune } from "@/campaigns/fortune";
import { allowCampaignRequest } from "@/campaigns/rateLimit";
import { getClientIp } from "@/lib/client-ip";
import { guardPublicWrite, isAllowedPublicOrigin } from "@/lib/public-write-guard";
import {connectMongoose,isMongoConfigured} from "@/lib/mongoose";
import { publicYaldaLanding, reserveFortuneRead } from "@/campaigns/yalda-publication";
import { requirePermission } from "@/lib/auth";
import { randomBytes } from "node:crypto";
import { issueFortuneReading } from "@/campaigns/fortune-gate";
import { builtinFingerprint, readCachedActiveCorpus } from "@/campaigns/poetry-corpus";
import { readPoemSettings } from "@/campaigns/poemSettings";
export async function POST(request:import("next/server").NextRequest) {
  if (!isAllowedPublicOrigin(request)) return new Response(null, { status: 403, headers: { "Cache-Control": "no-store" } });
  const preview = request.nextUrl.searchParams.get("preview") === "1";
  const live = preview ? null : await publicYaldaLanding();
  if (!live) {
    if (process.env.YALDA_PREVIEW !== "1") return new Response(null, { status: 404 });
    if (process.env.NODE_ENV !== "test") {
      try {
        const user = await requirePermission(request, "promotions:write");
        if (!user.roles.includes("admin")) return new Response(null, { status: 404 });
      } catch { return new Response(null, { status: 404 }); }
    }
  }
  if(isMongoConfigured()){
    try{
      const mongo=await connectMongoose();
      if(!await allowCampaignRequest(mongo.connection.db!,preview ? "yalda-preview" : "yalda-fortune",getClientIp(request),20))
        return Response.json({error:"درخواست‌های فال بیش از حد مجاز است."},{status:429,headers:{"Cache-Control":"no-store"}});
    }catch{
      return Response.json({error:"سرویس فال موقتاً در دسترس نیست."},{status:503,headers:{"Cache-Control":"no-store"}});
    }
  }else{
    const blocked=guardPublicWrite(request,preview ? "yalda-preview" : "yalda-fortune",20);
    if(blocked)return blocked;
  }
  let result;
  if (isMongoConfigured()) {
    try {
      const db = (await connectMongoose()).connection.db!;
      const { corpus, fingerprint } = await readCachedActiveCorpus(db, live?.poetryFingerprint);
      const rows = await readPoemSettings(db, fingerprint);
      const settings = rows.map(row => ({ _id: typeof row._id === "number" ? row._id : row.number!,
        enabled: row.enabled, reflection: row.reflection }));
      result = pickFortune(settings, fingerprint === builtinFingerprint ? undefined : corpus);
    } catch {
      return Response.json({error:"مجموعه غزل موقتاً در دسترس نیست."},{status:503,headers:{"Cache-Control":"no-store"}});
    }
  } else result = pickFortune([]);
  if(!result)return Response.json({error:"غزلی برای نمایش فعال نیست."},{status:503});
  let newVisitor: string | undefined;
  if (live?.maxReadings) {
    const cookie = request.cookies.get("hafez_visitor")?.value;
    const visitor = cookie && /^[A-Za-z0-9_-]{43}$/.test(cookie) ? cookie : (newVisitor = randomBytes(32).toString("base64url"));
    const db = (await connectMongoose()).connection.db!;
    if (!await reserveFortuneRead(db, live.pool, visitor, live.maxReadings, new Date(Date.parse(live.end) + 86_400_000)))
      return Response.json({ error: "سقف فال این بازدیدکننده تکمیل شده است." }, { status: 429, headers: { "Cache-Control": "no-store" } });
  }
  const response = Response.json(result, {
    headers: { "Cache-Control": "private, no-store" },
  });
  if (newVisitor) response.headers.append("Set-Cookie",
    `hafez_visitor=${newVisitor}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
  if (live?.requireFortune) {
    try {
      const db = (await connectMongoose()).connection.db!;
      const expires = new Date(live.end);
      const token = await issueFortuneReading(db, live.pool, result.number, expires);
      const age = Math.max(0, Math.floor((+expires - Date.now()) / 1000));
      response.headers.append("Set-Cookie",
        `hafez_reward_reading=${token}; Path=/api/campaigns/yalda; Max-Age=${age}; HttpOnly; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
    } catch {
      return Response.json({ error: "ثبت فال ممکن نشد. دوباره تلاش کنید." },
        { status: 503, headers: { "Cache-Control": "no-store" } });
    }
  }
  return response;
}
