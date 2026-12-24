import { NextRequest } from "next/server";
import { z } from "zod";
import { HttpError, requirePermission } from "@/lib/auth";
import { connectMongoose } from "@/lib/mongoose";
import { listCorpusEditions, publishCorpus, readCorpusEdition, readCorpusEditor, saveCorpusDraft } from "@/campaigns/poetry-corpus";

const reply = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store" },
});
async function admin(req: NextRequest) {
  const user = await requirePermission(req, "promotions:write");
  if (!user.roles.includes("admin")) throw new HttpError(403, "Forbidden");
  return user;
}
async function boundedJson(req: NextRequest) {
  const limit = 8 * 1024 * 1024 + 4096;
  if (Number(req.headers.get("content-length")) > limit || !req.body) throw new SyntaxError("Invalid body");
  const reader = req.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); throw new SyntaxError("Body too large"); }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}
const action = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("draft"), version: z.int().nonnegative(), corpus: z.unknown() }),
  z.strictObject({ action: z.literal("publish"), version: z.int().positive(),
    clearanceVersion: z.int().nonnegative(), approved: z.literal(true), reference: z.string().max(500) }),
]);
function failure(error: unknown) {
  if (error instanceof HttpError) return reply({}, error.status);
  if (error instanceof z.ZodError || error instanceof SyntaxError) return reply({}, 400);
  if (error instanceof Error && error.message === "VERSION_CONFLICT") return reply({}, 409);
  return reply({}, 503);
}
export async function GET(req: NextRequest) {
  try {
    await admin(req);
    const db = (await connectMongoose()).connection.db!;
    const edition = req.nextUrl.searchParams.get("edition");
    if (edition) {
      const row = await readCorpusEdition(db, edition);
      return row ? reply(row) : reply({}, 404);
    }
    const page = req.nextUrl.searchParams.get("history");
    if (page !== null) {
      const index = z.coerce.number().int().min(0).max(10000).parse(page);
      return reply({ editions: await listCorpusEditions(db, index) });
    }
    return reply(await readCorpusEditor(db));
  } catch (error) { return failure(error); }
}
export async function POST(req: NextRequest) {
  try {
    const user = await admin(req);
    if (req.headers.get("sec-fetch-site") === "cross-site" ||
        req.headers.get("content-type")?.split(";")[0] !== "application/json") return reply({}, 403);
    const value = action.parse(await boundedJson(req));
    const client = (await connectMongoose()).connection.getClient();
    if (value.action === "draft") return reply(await saveCorpusDraft(client, {
      version: value.version, corpus: value.corpus,
    }, String(user._id)));
    return reply(await publishCorpus(client, {
      version: value.version, clearanceVersion: value.clearanceVersion,
      approved: value.approved, reference: value.reference,
    }, String(user._id)));
  } catch (error) { return failure(error); }
}
