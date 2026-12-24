import { createHash } from "node:crypto";
import type { ClientSession, Db, MongoClient } from "mongodb";
import { z } from "zod";
import poems from "./hafez.json";

export { corpusSchema, type PoetryCorpus } from "./poetry-schema";
import { corpusSchema, type PoetryCorpus } from "./poetry-schema";
export const builtinCorpus: PoetryCorpus = {
  edition: "ویکی‌درج",
  attribution: "گنجور · ویکی‌درج",
  sourceUrl: "https://ganjoor.net/hafez/ghazal",
  poems: poems.map((lines, i) => ({ number: i + 1, lines })),
};
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
// Preserve the fingerprint used by existing approvals for the bundled edition.
export const builtinFingerprint = hash(poems);
const builtinJson = JSON.stringify(builtinCorpus);
export function corpusFingerprint(corpus: PoetryCorpus) {
  return JSON.stringify(corpus) === builtinJson ? builtinFingerprint : hash(corpus);
}
type Stored = { _id: "draft" | "active"; version: number; corpus: PoetryCorpus;
  fingerprint: string; count: number; actor: string; updated: Date; publishedAt?: Date; publishedBy?: string };
type Clearance = { _id: string; version: number; approved: boolean; fingerprint: string;
  edition: string; reference: string };
const collection = (db: Db) => db.collection<Stored>("campaign_poetry_corpora");
const clearance = (db: Db) => db.collection<Clearance>("campaign_publication_settings");
const conflict = (): never => { throw Error("VERSION_CONFLICT"); };
const duplicate = (error: unknown) => (error as { code?: number }).code === 11000;

export async function readCorpusInfo(db: Db, session?: ClientSession) {
  const active = await collection(db).findOne({ _id: "active" }, {
    session, projection: { fingerprint: 1, count: 1, "corpus.edition": 1, "corpus.attribution": 1, "corpus.sourceUrl": 1 },
  });
  if (!active) return { fingerprint: builtinFingerprint, count: builtinCorpus.poems.length,
    edition: builtinCorpus.edition, attribution: builtinCorpus.attribution, sourceUrl: builtinCorpus.sourceUrl };
  return { fingerprint: active.fingerprint, count: active.count, edition: active.corpus.edition,
    attribution: active.corpus.attribution, sourceUrl: active.corpus.sourceUrl };
}
export async function readActiveCorpus(db: Db, session?: ClientSession) {
  const active = await collection(db).findOne({ _id: "active" }, { session });
  if (!active) return { corpus: builtinCorpus, fingerprint: builtinFingerprint };
  const corpus = corpusSchema.parse(active.corpus);
  if (corpusFingerprint(corpus) !== active.fingerprint) throw Error("INVALID_EDITION");
  return { corpus, fingerprint: active.fingerprint };
}

// Only verified, public editions are cached. The active pointer is read on
// every request so publishing a different edition takes effect immediately.
const publicEditions = new Map<string, ReturnType<typeof readActiveCorpus>>();
function freezeCorpus(corpus: PoetryCorpus) {
  for (const poem of corpus.poems) {
    Object.freeze(poem.lines);
    Object.freeze(poem);
  }
  Object.freeze(corpus.poems);
  return Object.freeze(corpus);
}
const frozenBuiltinCorpus = freezeCorpus(builtinCorpus);
export async function readCachedActiveCorpus(db: Db, approvedFingerprint?: string) {
  const { fingerprint } = await readCorpusInfo(db);
  if (!/^[a-f0-9]{64}$/.test(fingerprint) ||
      (approvedFingerprint !== undefined && approvedFingerprint !== fingerprint)) throw Error("INVALID_EDITION");
  function checked(result: Awaited<ReturnType<typeof readActiveCorpus>>) {
    if (approvedFingerprint !== undefined && result.fingerprint !== approvedFingerprint) throw Error("INVALID_EDITION");
    return result;
  }
  if (fingerprint === builtinFingerprint) return { corpus: frozenBuiltinCorpus, fingerprint };
  const existing = publicEditions.get(fingerprint);
  if (existing) {
    publicEditions.delete(fingerprint);
    publicEditions.set(fingerprint, existing);
    return checked(await existing);
  }
  const loading = readActiveCorpus(db).then(result => ({ ...result, corpus: freezeCorpus(result.corpus) }));
  publicEditions.set(fingerprint, loading);
  while (publicEditions.size > 2) publicEditions.delete(publicEditions.keys().next().value!);
  try {
    const result = await loading;
    // An edition may have changed between reading the pointer and the text.
    if (result.fingerprint !== fingerprint && publicEditions.get(fingerprint) === loading)
      publicEditions.delete(fingerprint);
    return checked(result);
  } catch (error) {
    if (publicEditions.get(fingerprint) === loading) publicEditions.delete(fingerprint);
    throw error;
  }
}
export async function readCorpusEditor(db: Db) {
  const [draft, active, approved] = await Promise.all([
    collection(db).findOne({ _id: "draft" }), readActiveCorpus(db),
    clearance(db).findOne({ _id: "hafez" }),
  ]);
  return { version: draft?.version ?? 0, corpus: draft?.corpus ?? active.corpus,
    fingerprint: draft?.fingerprint ?? active.fingerprint, activeFingerprint: active.fingerprint,
    clearanceVersion: approved?.version ?? 0 };
}
type Edition = { _id: string; corpus: PoetryCorpus; edition: string; count: number;
  publishedAt: Date; actor: string; reference: string };
const editions = (db: Db) => db.collection<Edition>("campaign_poetry_editions");

export async function listCorpusEditions(db: Db, page = 0) {
  if (!Number.isSafeInteger(page) || page < 0 || page > 10000) throw Error("INVALID_PAGE");
  return editions(db).find({}, { projection: { edition: 1, count: 1, publishedAt: 1 } })
    .sort({ publishedAt: -1, _id: 1 }).skip(page * 50).limit(50).toArray();
}
export async function readCorpusEdition(db: Db, fingerprint: string) {
  if (fingerprint === "builtin") return { corpus: builtinCorpus, fingerprint: builtinFingerprint };
  if (!/^[a-f0-9]{64}$/.test(fingerprint)) return null;
  const row = await editions(db).findOne({ _id: fingerprint });
  if (!row) return null;
  const corpus = corpusSchema.parse(row.corpus);
  if (corpusFingerprint(corpus) !== fingerprint) throw Error("INVALID_EDITION");
  return { corpus, fingerprint };
}

const draftInput = z.strictObject({ version: z.int().nonnegative(), corpus: corpusSchema });
const publishInput = z.strictObject({ version: z.int().positive(), clearanceVersion: z.int().nonnegative(),
  approved: z.literal(true), reference: z.string().trim().min(1).max(500) });

export async function saveCorpusDraft(client: MongoClient, input: unknown, actor: string) {
  const value = draftInput.parse(input);
  const db = client.db(), fingerprint = corpusFingerprint(value.corpus);
  try {
    return await client.withSession(session => session.withTransaction(async () => {
      const row = await collection(db).findOneAndUpdate({ _id: "draft", version: value.version }, {
        $set: { corpus: value.corpus, fingerprint, count: value.corpus.poems.length, actor, updated: new Date() },
        $inc: { version: 1 },
      }, { session, upsert: value.version === 0, returnDocument: "after" });
      if (!row) return conflict();
      await db.collection("campaign_poetry_audit").insertOne({
        action: "draft", version: row.version, fingerprint, actor, created: new Date(),
      }, { session });
      return { version: row.version, fingerprint };
    }, { writeConcern: { w: "majority" }, readConcern: { level: "snapshot" } }));
  } catch (error) { if (duplicate(error)) return conflict(); throw error; }
}

// Publishing content and its rights assertion is atomic. It never enables a campaign.
export async function publishCorpus(client: MongoClient, input: unknown, actor: string) {
  const value = publishInput.parse(input), db = client.db();
  try {
    return await client.withSession(session => session.withTransaction(async () => {
      const draft = await collection(db).findOne({ _id: "draft", version: value.version }, { session });
      if (!draft) return conflict();
      // Touch the reviewed draft so a simultaneous edit conflicts with publication.
      const locked = await collection(db).updateOne({ _id: "draft", version: value.version }, {
        $set: { publishedAt: new Date(), publishedBy: actor },
      }, { session });
      if (locked.matchedCount !== 1) return conflict();
      const corpus = corpusSchema.parse(draft.corpus), fingerprint = corpusFingerprint(corpus);
      const approved = await clearance(db).findOneAndUpdate({ _id: "hafez", version: value.clearanceVersion }, {
        $set: { approved: true, fingerprint, edition: corpus.edition, reference: value.reference },
        $inc: { version: 1 },
      }, { session, upsert: value.clearanceVersion === 0, returnDocument: "after" });
      if (!approved) return conflict();
      await editions(db).updateOne({ _id: fingerprint }, { $setOnInsert: {
        corpus, edition: corpus.edition, count: corpus.poems.length,
        publishedAt: new Date(), actor, reference: value.reference,
      } }, { session, upsert: true });
      await collection(db).replaceOne({ _id: "active" }, {
        version: draft.version, corpus, fingerprint, count: corpus.poems.length,
        actor, updated: new Date(),
      }, { session, upsert: true });
      await db.collection("campaign_publication_audit").insertOne({
        approved: true, fingerprint, edition: corpus.edition, reference: value.reference,
        version: approved.version, actor, created: new Date(),
      }, { session });
      await db.collection("campaign_poetry_audit").insertOne({
        action: "publish", version: draft.version, clearanceVersion: approved.version,
        fingerprint, edition: corpus.edition, reference: value.reference, actor, created: new Date(),
      }, { session });
      return { fingerprint, clearanceVersion: approved.version };
    }, { writeConcern: { w: "majority" }, readConcern: { level: "snapshot" } }));
  } catch (error) { if (duplicate(error)) return conflict(); throw error; }
}
