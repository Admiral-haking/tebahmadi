import { NextRequest } from "next/server";
import { z } from "zod";
import { HttpError, requirePermission } from "@/lib/auth";
import { connectMongoose } from "@/lib/mongoose";
import { dailyReport, reportPeriod } from "@/campaigns/report";
import { summarizeCampaignDays } from "@/campaigns/comparison";

const slug = z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/);
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
export async function GET(req: NextRequest) {
  try {
    const user = await requirePermission(req, "promotions:write");
    if (!user.roles.includes("admin")) return reply({}, 403);
    const input = z.strictObject({
      start: z.string(), end: z.string(),
      slugs: z.string().transform(value => value.split(",")).pipe(
        z.array(slug).min(2).max(5).refine(values => new Set(values).size === values.length),
      ),
    }).parse(Object.fromEntries(req.nextUrl.searchParams));
    const period = reportPeriod.parse({ start: input.start, end: input.end });
    const db = (await connectMongoose()).connection.db!;
    const results = await Promise.all(input.slugs.map(async slug => {
      const pools = await db.collection("campaign_pools").find({
        "data.slug": slug, checkout: { $exists: true },
      }, { projection: { _id: 1 } }).sort({ version: -1 }).limit(21).toArray();
      const ids = pools.slice(0, 20).map(p => String(p._id));
      const days = ids.length ? await dailyReport(db, ids, period) : [];
      return { slug, versions: ids.length, truncated: pools.length > 20, ...summarizeCampaignDays(days) };
    }));
    return reply({ results });
  } catch (error) {
    if (error instanceof HttpError) return reply({}, error.status);
    if (error instanceof z.ZodError) return reply({ error: "بازه یا شناسه‌ها نامعتبرند." }, 400);
    return reply({ error: "دریافت گزارش مقایسه ممکن نشد." }, 503);
  }
}
