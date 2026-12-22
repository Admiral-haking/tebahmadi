import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { connectMongoose } from "@/lib/mongoose";
import { allowCampaignRequest } from "@/campaigns/rateLimit";
import { getClientIp } from "@/lib/client-ip";
import { campaignEventTypes, persistCampaignEvents } from "@/campaigns/events";
import { readJsonLimited } from "@/lib/limited-json";
import { isAllowedPublicOrigin } from "@/lib/public-write-guard";

const slugSchema = z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/);
const bodySchema = z.strictObject({
  event: z.enum(campaignEventTypes),
  reward: z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/).optional(),
  rewards: z.array(z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/)).max(64).refine(values=>new Set(values).size===values.length).optional(),
  pool: z.string().regex(/^[a-z][a-z0-9_-]{0,79}$/).optional(),
}).refine(value=>!value.rewards||value.event==="campaign_view")
  .refine(value=>["reward_impression","reward_selected","reward_removed"].includes(value.event)?Boolean(value.reward):!value.reward);

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  if(process.env.CAMPAIGN_EVENTS!=="1")return new Response(null,{status:404,headers:{"Cache-Control":"no-store"}});
  if (!isAllowedPublicOrigin(request) || request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return Response.json({ error: "درخواست نامعتبر" }, { status: 403, headers: { "Cache-Control": "no-store" } });
  const body = await readJsonLimited(request, 4096);
  if (!body.ok) return new Response(null, { status: body.reason === "too-large" ? 413 : 400,
    headers: { "Cache-Control": "no-store" } });
  const parsed = bodySchema.safeParse(body.value);
  if (!parsed.success) return Response.json({ error: "رویداد نامعتبر است" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  let slug: string;
  try { slug = slugSchema.parse((await params).slug); }
  catch { return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } }); }

  try {
    const mongo = await connectMongoose();
    const db = mongo.connection.db!;
    const existing = request.cookies.get("campaign_visitor")?.value;
    const visitor = existing && /^[A-Za-z0-9_-]{40,64}$/.test(existing) ? existing : randomBytes(32).toString("base64url");
    if (!await allowCampaignRequest(db, "campaign-event:" + slug, visitor, 80) ||
        !await allowCampaignRequest(db, "campaign-event-ip:" + slug, getClientIp(request), 240))
      return Response.json({ error: "درخواست بیش از حد مجاز است" }, { status: 429, headers: { "Cache-Control": "private, no-store" } });
    const rewards=parsed.data.rewards;
    const recorded = await persistCampaignEvents(db, {
      slug,
      visitor,
      pool:parsed.data.pool,
      events:[
        {event:parsed.data.event,...(parsed.data.reward?{reward:parsed.data.reward}:{})},
        ...(rewards??[]).map(reward=>({event:"reward_impression" as const,reward})),
      ],
    });
    if (!recorded) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
    const response = Response.json({ ok: true }, { status: 202, headers: { "Cache-Control": "private, no-store" } });
    if (!existing || !/^[A-Za-z0-9_-]{40,64}$/.test(existing))
      response.headers.append("Set-Cookie", `campaign_visitor=${visitor}; Path=/; Max-Age=15552000; HttpOnly; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
    return response;
  } catch {
    return Response.json({ error: "ثبت رویداد موقتاً در دسترس نیست" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
