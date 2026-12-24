import { NextRequest } from "next/server";
import { z } from "zod";
import { HttpError, requirePermission } from "@/lib/auth";
import { connectMongoose } from "@/lib/mongoose";
import UserModel from "@/models/User";
import CategoryModel from "@/catalog/models/Category";

const reply = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store" },
});
export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "promotions:write");
    const { type, q } = z.strictObject({
      type: z.enum(["accounts", "categories"]), q: z.string().trim().min(2).max(64),
    }).parse(Object.fromEntries(req.nextUrl.searchParams));
    if (type === "accounts") await requirePermission(req, "users:read");
    await connectMongoose();
    const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    if (type === "accounts") {
      const users = await UserModel.find({
        roles: "customer", $or: [{ fname: pattern }, { lname: pattern }, { phone: pattern }],
      }, { fname: 1, lname: 1 }).limit(12).maxTimeMS(2000).lean();
      return reply({ rows: users.map(u => ({
        id: String(u._id), name: [u.fname, u.lname].filter(Boolean).join(" ") || "مشتری",
      })) });
    }
    const categories = await CategoryModel.find({
      isActive: true, $or: [{ name: pattern }, { path: pattern }],
    }, { name: 1, path: 1 }).limit(12).maxTimeMS(2000).lean();
    return reply({ rows: categories.map(c => ({ id: String(c._id), name: c.path || c.name })) });
  } catch (error) {
    if (error instanceof HttpError) return reply({ error: "دسترسی ندارید" }, error.status);
    if (error instanceof z.ZodError) return reply({ error: "جست‌وجو نامعتبر است" }, 400);
    return reply({ error: "جست‌وجو انجام نشد" }, 500);
  }
}
