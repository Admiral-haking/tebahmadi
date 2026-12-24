import type { NextRequest } from "next/server";
import { z } from "zod";
import { HttpError, requirePermission } from "@/lib/auth";
import { connectMongoose } from "@/lib/mongoose";
import { allowCampaignRequest } from "@/campaigns/rateLimit";
import { dailyReport, fillReportDays, paymentDayReport, productReport, reportPeriod, rewardReport } from "@/campaigns/report";
import { customerCohortReport } from "@/campaigns/customer-cohorts";
import { campaignOrderReport } from "@/campaigns/order-report";
import { writeCampaignWorkbook } from "@/campaigns/campaign-workbook";
import { reportPoolIds } from "@/campaigns/report-pools";

export const runtime = "nodejs";
const query = z.strictObject({ slug: z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/), start: z.iso.date(), end: z.iso.date() });
const errorResponse = (error: string, status: number) => Response.json({ error }, {
  status, headers: { "Cache-Control": "private, no-store" },
});

export async function GET(req: NextRequest) {
  try {
    const user = await requirePermission(req, "promotions:write");
    if (!user.roles.includes("admin") || req.headers.get("sec-fetch-site") === "cross-site")
      return errorResponse("دسترسی مدیر لازم است.", 403);
    const { slug, start, end } = query.parse(Object.fromEntries(req.nextUrl.searchParams));
    const period = reportPeriod.parse({ start, end });
    const db = (await connectMongoose()).connection.db!;
    if (!await allowCampaignRequest(db, "workbook", String(user._id), 5))
      return errorResponse("تعداد درخواست‌های خروجی بیش از حد مجاز است.", 429);
    const ids = await reportPoolIds(db, slug);
    if (!ids.length) return errorResponse("نسخه مالی برای گزارش پیدا نشد.", 404);
    const [days, paymentDays, products, rewards, cohorts, orders] = await Promise.all([
      dailyReport(db, ids, period), paymentDayReport(db, ids, period), productReport(db, ids, period, 1001),
      rewardReport(db, ids, period, 1001), customerCohortReport(db, ids, period), campaignOrderReport(db, ids, period, {}),
    ]);
    if (products.length > 1000 || rewards.length > 1000)
      return errorResponse("تعداد کالا یا پاداش زیاد است. بازه گزارش را کوتاه‌تر کنید.", 422);
    const buffer = await writeCampaignWorkbook({ slug, start, end, truncated: false,
      days: fillReportDays(start, end, days), paymentDays, products, rewards, cohorts, orders });
    return new Response(new Uint8Array(buffer), { headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${slug}-report.xlsx"`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) {
    if (error instanceof HttpError) return errorResponse("دسترسی مدیر لازم است.", error.status);
    if (error instanceof z.ZodError) return errorResponse("بازه گزارش نامعتبر است.", 400);
    if (error instanceof Error && error.message === "COHORT_REPORT_TOO_LARGE")
      return errorResponse("بازه را برای گزارش مشتریان کوتاه‌تر کنید.", 422);
    if (error instanceof Error && error.message === "REPORT_TOO_LARGE")
      return errorResponse("تعداد نسخه‌های مالی بیش از سقف گزارش است.", 422);
    return errorResponse("ساخت فایل Excel ممکن نشد. بازه کوتاه‌تری انتخاب کنید.", 503);
  }
}
