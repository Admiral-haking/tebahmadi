import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { HttpError, requirePermission } from "@/lib/auth";
import { connectMongoose } from "@/lib/mongoose";
import { prepareRuleBlock } from "@/campaigns/workflow-blocks";
import type { Rule } from "@/campaigns/definition";

type Block = { _id: string; rule: Rule; active: boolean; created: Date; createdBy: string; archived?: Date; archivedBy?: string };
const reply = (data: unknown, status = 200) => Response.json(data, {
  status, headers: { "Cache-Control": "private, no-store" },
});
async function handle(req: NextRequest, method: "GET" | "POST" | "PATCH") {
  try {
    const user = await requirePermission(req, "promotions:write");
    if (!user.roles.includes("admin")) return reply({}, 403);
    if (method !== "GET" && (req.headers.get("sec-fetch-site") === "cross-site" ||
        req.headers.get("content-type")?.split(";")[0] !== "application/json")) return reply({}, 403);
    const db = (await connectMongoose()).connection.db!;
    const blocks = db.collection<Block>("campaign_workflow_blocks");
    if (method === "GET") {
      const rows = await blocks.find({ active: true }, { projection: { rule: 1 } }).sort({ created: -1 }).limit(101).toArray();
      return reply({ blocks: rows.slice(0, 100), truncated: rows.length > 100 });
    }
    const text = await req.text();
    if (Buffer.byteLength(text, "utf8") > 30000) return reply({}, 413);
    const body = JSON.parse(text), actor = String(user._id);
    if (method === "POST") {
      const input = z.strictObject({ rule: z.unknown() }).parse(body);
      const row: Block = { _id: randomUUID(), rule: prepareRuleBlock(input.rule), active: true, created: new Date(), createdBy: actor };
      await blocks.insertOne(row);
      return reply({ block: { _id: row._id, rule: row.rule } }, 201);
    }
    const { id } = z.strictObject({ id: z.uuid() }).parse(body);
    const updated = await blocks.updateOne({ _id: id, active: true }, { $set: { active: false, archived: new Date(), archivedBy: actor } });
    return updated.matchedCount ? reply({ ok: true }) : reply({}, 404);
  } catch (error) {
    if (error instanceof HttpError) return reply({}, error.status);
    if (error instanceof z.ZodError || error instanceof SyntaxError || (error instanceof Error && error.message === "INVALID_BLOCK")) return reply({ error: "قانون کامل و معتبر لازم است." }, 400);
    return reply({ error: "دریافت یا ذخیره بلوک ممکن نشد." }, 503);
  }
}
export const GET = (req: NextRequest) => handle(req, "GET");
export const POST = (req: NextRequest) => handle(req, "POST");
export const PATCH = (req: NextRequest) => handle(req, "PATCH");
