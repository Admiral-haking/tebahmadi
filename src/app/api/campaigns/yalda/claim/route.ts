import type { NextRequest } from "next/server";
import { HttpError, requirePermission } from "@/lib/auth";
import { connectMongoose } from "@/lib/mongoose";
import { isAllowedPublicOrigin } from "@/lib/public-write-guard";
import { allowCampaignRequest } from "@/campaigns/rateLimit";
import { claimFortune } from "@/campaigns/fortune-gate";
import { publicYaldaLanding } from "@/campaigns/yalda-publication";

const reply = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store" },
});
export async function POST(request: NextRequest) {
  if (!isAllowedPublicOrigin(request)) return reply({ error: "درخواست مجاز نیست." }, 403);
  try {
    const user = await requirePermission(request, "orders:write");
    const account = String(user._id);
    const db = (await connectMongoose()).connection.db!;
    if (!await allowCampaignRequest(db, "yalda-fortune-claim", account, 20))
      return reply({ error: "تعداد درخواست‌ها بیش از حد مجاز است." }, 429);
    const live = await publicYaldaLanding();
    const token = request.cookies.get("hafez_reward_reading")?.value ?? "";
    if (!live?.requireFortune || !await claimFortune(db, token, account, new Date(), live.pool))
      return reply({ error: "فال معتبر پیدا نشد. لطفاً دوباره فال بگیرید." }, 409);
    return reply({ ok: true });
  } catch (error) {
    if (error instanceof HttpError) return reply({ error: "برای ادامه وارد حساب شوید." }, error.status);
    return reply({ error: "بررسی هدایا موقتاً ممکن نیست." }, 503);
  }
}
