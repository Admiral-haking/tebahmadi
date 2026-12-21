import { NextRequest } from "next/server";
import { z } from "zod";
import { HttpError, requirePermission } from "@/lib/auth";
import { connectMongoose } from "@/lib/mongoose";
import { reportPeriod } from "@/campaigns/report";
import { campaignOrderReport, orderReportFilters } from "@/campaigns/order-report";

const query = z.strictObject({ slug: z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/),
  start: z.string(), end: z.string(), ...orderReportFilters.shape });
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
export async function GET(req: NextRequest) {
  try {
    const user = await requirePermission(req, "promotions:write");
    if (!user.roles.includes("admin")) return reply({}, 403);
    const { slug, start, end, ...filters } = query.parse(Object.fromEntries(req.nextUrl.searchParams));
    const period = reportPeriod.parse({ start, end });
    const db = (await connectMongoose()).connection.db!;
    const pools = await db.collection("campaign_pools").find({ "data.slug": slug, checkout: { $exists: true } },
      { projection: { _id: 1 } }).sort({ version: -1 }).limit(21).toArray();
    const report = await campaignOrderReport(db, pools.slice(0, 20).map(p => String(p._id)), period, filters);
    return reply({ ...report, truncated: pools.length > 20 });
  } catch (error) {
    if (error instanceof HttpError) return reply({}, error.status);
    if (error instanceof z.ZodError) return reply({ error: "فیلتر یا بازه گزارش نامعتبر است." }, 400);
    return reply({ error: "دریافت گزارش سفارش‌ها ممکن نشد." }, 503);
  }
}
