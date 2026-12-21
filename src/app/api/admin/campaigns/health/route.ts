import type { NextRequest } from "next/server";
import { z } from "zod";
import { HttpError, requirePermission } from "@/lib/auth";
import { connectMongoose } from "@/lib/mongoose";
import { healthSlug, reviewCampaignHealth, scanCampaignHealth } from "@/campaigns/health";
import { healthScheduleInput, healthScheduleView, readHealthSchedule, saveHealthSchedule } from "@/campaigns/health-schedule";

const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
async function admin(req: NextRequest, write = false) {
  const user = await requirePermission(req, "promotions:write");
  if (!user.roles.includes("admin")) throw new HttpError(403, "Forbidden");
  if (write && (req.headers.get("sec-fetch-site") === "cross-site" ||
      req.headers.get("content-type")?.split(";")[0] !== "application/json"))
    throw new HttpError(403, "Forbidden");
  return user;
}
function failure(error: unknown) {
  if (error instanceof HttpError) return reply({}, error.status);
  if (error instanceof z.ZodError || error instanceof SyntaxError) return reply({}, 400);
  return reply({ error: "بررسی مغایرت‌ها ممکن نشد. پشتیبانی تراکنش و اتصال را بررسی کنید." }, 503);
}
export async function GET(req: NextRequest) {
  try {
    await admin(req);
    const slug = healthSlug.parse(req.nextUrl.searchParams.get("slug"));
    const mongo = await connectMongoose();
    const config = await readHealthSchedule(mongo.connection.db!, slug);
    const report = req.nextUrl.searchParams.get("scan") === "1"
      ? await scanCampaignHealth(mongo.connection.getClient(), slug) : null;
    return reply({ config: healthScheduleView(config), report });
  } catch (error) { return failure(error); }
}
export async function POST(req: NextRequest) {
  try {
    const user = await admin(req, true);
    const input = z.strictObject({ slug: healthSlug, issue: z.string().regex(/^[a-f0-9]{64}$/),
      note: z.string().trim().min(10).max(500) }).parse(await req.json());
    const client = (await connectMongoose()).connection.getClient();
    const ok = await reviewCampaignHealth(client, input.slug, input.issue, input.note, String(user._id));
    return ok ? reply({ ok: true }) : reply({ error: "مغایرت دیگر در گزارش نیست." }, 409);
  } catch (error) { return failure(error); }
}
export async function PUT(req: NextRequest) {
  try {
    const user = await admin(req, true);
    const input = healthScheduleInput.parse(await req.json());
    const db = (await connectMongoose()).connection.db!;
    if (!await db.collection("campaign_revisions").findOne({ slug: input.slug }, { projection: { _id: 1 } }))
      return reply({ error: "جشنواره پیدا نشد." }, 404);
    const config = await saveHealthSchedule(db, input, String(user._id));
    return config ? reply({ config: healthScheduleView(config) }) : reply({ error: "نسخه تنظیمات تغییر کرده است." }, 409);
  } catch (error) { return failure(error); }
}
