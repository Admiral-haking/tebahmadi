import { NextRequest } from "next/server";
import { z } from "zod";
import { HttpError, requirePermission } from "@/lib/auth";
import { connectMongoose } from "@/lib/mongoose";
import { reportPeriod } from "@/campaigns/report";
import { campaignOrderReport, orderReportFilters } from "@/campaigns/order-report";
import { reportPoolIds } from "@/campaigns/report-pools";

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
    const pools = await reportPoolIds(db, slug);
    const report = await campaignOrderReport(db, pools, period, filters);
    return reply({ ...report, truncated: false });
  } catch (error) {
    if (error instanceof HttpError) return reply({}, error.status);
    if (error instanceof z.ZodError) return reply({ error: "فیلتر یا بازه گزارش نامعتبر است." }, 400);
    if (error instanceof Error && error.message === "REPORT_TOO_LARGE") return reply({ error: "تعداد نسخه‌های مالی بیش از سقف گزارش است." }, 422);
    return reply({ error: "دریافت گزارش سفارش‌ها ممکن نشد." }, 503);
  }
}
