import { NextRequest } from "next/server";
import { z } from "zod";
import { HttpError, requirePermission } from "@/lib/auth";
import {
  appendVersion,
  listVersions,
  mutation,
  readVersion,
} from "@/campaigns/store";
import { definition, scenario } from "@/campaigns/definition";
import { evaluate } from "@/campaigns/evaluate";
import { emptyScenario } from "@/campaigns/templates";
import { giftInventoryForRules, giftRules } from "@/campaigns/gifts";
import { connectMongoose } from "@/lib/mongoose";
function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
function error(e: unknown) {
  if (e instanceof HttpError)
    return reply({ error: "اجازه دسترسی ندارید" }, e.status);
  if (e instanceof z.ZodError)
    return reply(
      {
        error:
          "ورودی نامعتبر: " +
          e.issues
            .slice(0, 3)
            .map((i) => i.path.join(".") + " " + i.message)
            .join("، "),
      },
      400,
    );
  if (e instanceof SyntaxError)
    return reply({ error: "ساختار ورودی نامعتبر است" }, 400);
  if (e instanceof Error && e.message === "APPEARANCE")
    return reply({ error: "کنتراست رنگ‌ها یا تصویر گالری را بررسی کنید." }, 422);
  if (e instanceof Error && ["PUBLISH", "PAUSE"].includes(e.message))
    return reply(
      {
        error:
          "ابتدا ذخیره کنید. انتشار فقط برای اطلاع‌رسانی ساده با تاریخ معتبر مجاز است.",
      },
      422,
    );
  return reply({ error: "خطا در دسترسی به جشنواره‌ها" }, 500);
}
export async function GET(req: NextRequest) {
  try {
    const user = await requirePermission(req, "promotions:write");
    const { slug, version, page } = z
      .strictObject({
        slug: z
          .string()
          .regex(/^[a-z][a-z0-9_-]{0,47}$/)
          .optional(),
        version: z.coerce.number().int().positive().optional(),
        page: z.coerce.number().int().min(0).max(10000).default(0),
      })
      .parse(Object.fromEntries(req.nextUrl.searchParams));
    return reply({
      admin: user.roles.includes("admin"),
      preview: process.env.YALDA_PREVIEW === "1",
      result:
        slug && version
          ? await readVersion(slug, version)
          : await listVersions(slug ?? null, page),
    });
  } catch (e) {
    return error(e);
  }
}
export async function POST(req: NextRequest) {
  try {
    const user = await requirePermission(req, "promotions:write");
    if (
      req.headers.get("sec-fetch-site") === "cross-site" ||
      req.headers.get("content-type")?.split(";")[0] !== "application/json"
    )
      return reply({ error: "درخواست نامعتبر" }, 403);
    const text = await req.text();
    if (text.length > 200000) return reply({ error: "درخواست بزرگ است" }, 413);
    const body = JSON.parse(text);
    if (body?.operation === "preview") {
      const command = z.strictObject({
        operation: z.literal("preview"),
        data: definition,
        version: z.int().nonnegative(),
        amount: z.int().nonnegative(),
        quantity: z.int().nonnegative(),
        budget: z.int().nonnegative(),
        shipping: z.int().nonnegative(),
        at: z.iso.datetime(),
      }).parse(body);
      const rules = giftRules(command.data);
      const mongo = await connectMongoose();
      const db = mongo.connection.db!;
      const inventory = await giftInventoryForRules(db, rules, undefined, { includeUnavailable: true });
      const activePool = command.version > 0
        ? await db.collection<{ _id: string; stock?: Record<string, number> }>("campaign_pools").findOne(
          { _id: `${command.data.slug}_${command.version}`, enabled: true },
          { projection: { stock: 1 } },
        )
        : null;
      const input = emptyScenario();
      input.at = command.at;
      input.values = { ...input.values, subtotal: command.amount, eligible: command.amount,
        quantity: command.quantity, budget: command.budget, shipping: command.shipping };
      for (const rule of rules) {
        const available = activePool?.stock?.[rule.sku] ?? inventory.get(rule.sku)?.available ?? 0;
        input.stock[rule.id] = available;
      }
      const initial = evaluate(command.data, input);
      for (const group of command.data.groups.filter((candidate) => candidate.policy === "choice")) {
        const needed = group.minSelections ?? 1;
        const available = group.rules.filter((rule) =>
          initial.trace.find((row) => row.id === rule.id)?.reason === "در انتظار انتخاب",
        ).slice(0, needed);
        input.selected.push(...available.map((rule) => rule.id));
      }
      const result = evaluate(command.data, input);
      const allRules = command.data.groups.flatMap((group) => group.rules);
      const rewards = result.effects.map((effect) => {
        const rule = allRules.find((candidate) => candidate.id === effect.id)!;
        const gift = rule.action === "gift" ? inventory.get(rule.sku) : undefined;
        return { title: effect.title, action: effect.action, amount: effect.amount,
          quantity: rule.action === "gift" ? rule.giftQuantity ?? 1 : 1,
          gift: gift?.title, giftStock: input.stock[rule.id] ?? 0 };
      });
      const choices = command.data.groups.filter((group) => group.policy === "choice").flatMap((group) =>
        group.rules.filter((rule) => initial.trace.find((row) => row.id === rule.id)?.reason === "در انتظار انتخاب")
          .map((rule) => ({ title: rule.title, action: rule.action,
            gift: rule.action === "gift" ? inventory.get(rule.sku)?.title : undefined,
            quantity: rule.action === "gift" ? rule.giftQuantity ?? 1 : 1 })),
      );
      return reply({ result: { result, rewards, choices } });
    }
    if (body?.operation === "simulate") {
      const { data, input } = z
        .strictObject({
          operation: z.literal("simulate"),
          data: definition,
          input: scenario,
        })
        .parse(body);
      try {
        return reply({ result: evaluate(data, input) });
      } catch (e) {
        return reply({ error: (e as Error).message }, 422);
      }
    }
    const command = mutation.parse(body);
    if (command.operation !== "save" && !user.roles.includes("admin"))
      return reply({ error: "فقط مدیر می‌تواند منتشر یا متوقف کند" }, 403);
    const result = await appendVersion(command, String(user._id));
    return result
      ? reply({ result })
      : reply({ error: "نسخه تغییر کرده است. آخرین نسخه را باز کنید." }, 409);
  } catch (e) {
    return error(e);
  }
}
