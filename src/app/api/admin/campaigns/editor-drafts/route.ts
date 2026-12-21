import { NextRequest } from "next/server";
import { z } from "zod";
import { HttpError, requirePermission } from "@/lib/auth";
import { connectMongoose } from "@/lib/mongoose";
import { deleteEditorDraft, listEditorDrafts, saveEditorDraft } from "@/campaigns/editor-drafts";

const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
async function handle(req: NextRequest, method: "GET" | "PUT" | "DELETE") {
  try {
    const user = await requirePermission(req, "promotions:write");
    if (!user.roles.includes("admin")) return reply({}, 403);
    if (method !== "GET" && (req.headers.get("sec-fetch-site") === "cross-site" ||
      req.headers.get("content-type")?.split(";")[0] !== "application/json")) return reply({}, 403);
    const owner = String(user._id);
    const db = (await connectMongoose()).connection.db!;
    if (method === "GET") return reply({ drafts: await listEditorDrafts(db, owner) });
    const text = await req.text();
    if (Buffer.byteLength(text, "utf8") > 200000) return reply({}, 413);
    const body = JSON.parse(text);
    if (method === "DELETE") return await deleteEditorDraft(db, owner, body) ? reply({ ok: true }) : reply({}, 409);
    const draft = await saveEditorDraft(db, owner, body);
    return draft ? reply({ draft }) : reply({}, 409);
  } catch (error) {
    if (error instanceof HttpError) return reply({}, error.status);
    if (error instanceof z.ZodError || error instanceof SyntaxError) return reply({}, 400);
    return reply({}, 503);
  }
}
export const GET = (req: NextRequest) => handle(req, "GET");
export const PUT = (req: NextRequest) => handle(req, "PUT");
export const DELETE = (req: NextRequest) => handle(req, "DELETE");
