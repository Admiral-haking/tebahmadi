import { NextRequest } from "next/server";
import { z } from "zod";
import { HttpError, requirePermission } from "@/lib/auth";
import { connectMongoose } from "@/lib/mongoose";
import { readWeightedRefundQuote } from "@/campaigns/weighted-refund";

const query = z.strictObject({
  invoiceId: z.string().regex(/^[a-f0-9]{24}$/),
  pool: z.string().regex(/^[a-z][a-z0-9_-]{0,70}$/).optional(),
});
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
export async function GET(req: NextRequest) {
  try {
    const user = await requirePermission(req, "accounting:admin");
    if (!user.roles.includes("admin")) return reply({}, 403);
    const { invoiceId, pool } = query.parse(Object.fromEntries(req.nextUrl.searchParams));
    const db = (await connectMongoose()).connection.db!;
    return reply({ quote: await readWeightedRefundQuote(db, invoiceId, pool) });
  } catch (error) {
    if (error instanceof HttpError) return reply({}, error.status);
    if (error instanceof z.ZodError) return reply({}, 400);
    if (error instanceof Error && error.message === "REFUND_POLICY_MANUAL")
      return reply({ error: "سیاست این سفارش بررسی دستی است. تنظیمات سیاست بازپرداخت را بررسی کنید." }, 409);
    return reply({ error: "اطلاعات مرجوعی نیازمند بررسی مالی است." }, 409);
  }
}
