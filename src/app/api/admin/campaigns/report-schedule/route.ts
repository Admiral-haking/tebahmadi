import { NextRequest } from "next/server";
import { z } from "zod";
import { HttpError, requirePermission } from "@/lib/auth";
import { connectMongoose } from "@/lib/mongoose";
import { readReportSchedule, reportSlug, saveReportSchedule, scheduleInput } from "@/campaigns/scheduled-reports";

const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
async function admin(req: NextRequest) {
  const user = await requirePermission(req, "promotions:write");
  if (!user.roles.includes("admin")) throw new HttpError(403, "Forbidden");
  return user;
}
function failure(error: unknown) {
  if (error instanceof HttpError) return reply({}, error.status);
  if (error instanceof z.ZodError || error instanceof SyntaxError) return reply({}, 400);
  return reply({}, 503);
}
export async function GET(req: NextRequest) {
  try {
    await admin(req);
    const slug = reportSlug.parse(req.nextUrl.searchParams.get("slug"));
    return reply(await readReportSchedule((await connectMongoose()).connection.db!, slug));
  } catch (error) { return failure(error); }
}
export async function PUT(req: NextRequest) {
  try {
    const user = await admin(req);
    if (req.headers.get("sec-fetch-site") === "cross-site" ||
      req.headers.get("content-type")?.split(";")[0] !== "application/json") return reply({}, 403);
    const input = scheduleInput.parse(await req.json());
    const db = (await connectMongoose()).connection.db!;
    if (!await db.collection("campaign_revisions").findOne({ slug: input.slug }, { projection: { _id: 1 } }))
      return reply({ error: "جشنواره پیدا نشد." }, 404);
    const config = await saveReportSchedule(db, input, String(user._id));
    return config ? reply({ config }) : reply({ error: "نسخه تغییر کرده است." }, 409);
  } catch (error) { return failure(error); }
}
