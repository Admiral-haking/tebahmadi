import { describe, expect, it } from "vitest";
import { MongoClient, ObjectId } from "mongodb";
import { builtinCorpus, builtinFingerprint, corpusFingerprint, corpusSchema,
  readCorpusEditor, readActiveCorpus, saveCorpusDraft, publishCorpus } from "./poetry-corpus";

const corpus = { edition: "نسخه آزمایشی", attribution: "مرجع آزمایشی",
  sourceUrl: "https://example.org/edition", poems: [
    { number: 1, lines: ["مصراع نخست", "مصراع دوم"] },
  ] };

describe("managed poetry corpus", () => {
  it("requires a sourced, contiguous numbered collection of complete couplets", () => {
    expect(corpusSchema.safeParse(corpus).success).toBe(true);
    expect(corpusSchema.safeParse(builtinCorpus).success).toBe(true);
    expect(corpusSchema.safeParse({ ...corpus, sourceUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(corpusSchema.safeParse({ ...corpus, poems: [{ number: 2, lines: ["الف", "ب"] }] }).success).toBe(false);
    expect(corpusSchema.safeParse({ ...corpus, poems: [{ number: 1, lines: ["الف"] }] }).success).toBe(false);
    expect(corpusSchema.safeParse({ ...corpus, poems: [] }).success).toBe(false);
  });
  it("binds custom clearance to text and attribution", () => {
    expect(corpusFingerprint(builtinCorpus)).toBe(builtinFingerprint);
    expect(corpusFingerprint(corpus)).toMatch(/^[a-f0-9]{64}$/);
    expect(corpusFingerprint({ ...corpus, attribution: "مرجع دیگر" })).not.toBe(corpusFingerprint(corpus));
  });
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("publishes only a reviewed draft and invalidates old clearance atomically", async () => {
  const client = await MongoClient.connect("mongodb://127.0.0.1:27862/corpus_" + new ObjectId() + "?replicaSet=campaignDev");
  try {
    const db = client.db();
    expect((await readCorpusEditor(db)).version).toBe(0);
    const saved = await saveCorpusDraft(client, { version: 0, corpus }, "admin");
    expect(saved.version).toBe(1);
    expect((await readActiveCorpus(db)).fingerprint).toBe(builtinFingerprint);
    await expect(saveCorpusDraft(client, { version: 0, corpus }, "admin")).rejects.toThrow("VERSION_CONFLICT");
    await expect(publishCorpus(client, { version: 1, clearanceVersion: 0, approved: false, reference: "" }, "admin")).rejects.toThrow();
    const result = await publishCorpus(client, { version: 1, clearanceVersion: 0, approved: true, reference: "license" }, "admin");
    expect(result.fingerprint).toBe(corpusFingerprint(corpus));
    expect((await readActiveCorpus(db)).corpus).toEqual(corpus);
    expect(await db.collection("campaign_publication_settings").findOne({ _id: "hafez" as never }))
      .toMatchObject({ approved: true, fingerprint: result.fingerprint, reference: "license" });
    await expect(publishCorpus(client, { version: 1, clearanceVersion: 0, approved: true, reference: "license" }, "admin"))
      .rejects.toThrow("VERSION_CONFLICT");
    expect(await db.collection("campaign_poetry_audit").countDocuments()).toBe(2);
  } finally { await client.close(); }
});

it("keeps interpretations scoped to the exact edition fingerprint", async () => {
  const { poemSettingId } = await import("./poemSettings");
  const { pickFortune } = await import("./fortune");
  const fingerprint = corpusFingerprint(corpus);
  expect(poemSettingId(builtinFingerprint, 1)).toBe(1);
  expect(poemSettingId(fingerprint, 1)).toBe(fingerprint + ":1");
  expect(pickFortune([{ _id: 1, enabled: true, reflection: "تعبیر" }], corpus)).toMatchObject({
    number: 1, lines: corpus.poems[0].lines, reflection: "تعبیر",
    attribution: corpus.attribution, sourceUrl: corpus.sourceUrl, edition: corpus.edition,
  });
  expect(pickFortune([{ _id: 1, enabled: false, reflection: "" }], corpus)).toBeNull();
});

it("reuses verified public text until the active edition changes", async () => {
  const { readCachedActiveCorpus } = await import("./poetry-corpus");
  const first = { ...corpus };
  const second = { ...corpus, edition: "نسخه دوم" };
  let current = first, fullReads = 0;
  const db = { collection: () => ({ findOne: async (_filter: unknown, options?: { projection?: unknown }) => {
    if (options?.projection) return { corpus: current, fingerprint: corpusFingerprint(current), count: 1 };
    fullReads++;
    return { corpus: current, fingerprint: corpusFingerprint(current) };
  } }) } as unknown as import("mongodb").Db;
  const simultaneous = await Promise.all([readCachedActiveCorpus(db), readCachedActiveCorpus(db)]);
  expect(simultaneous.map(result => result.corpus.edition)).toEqual([first.edition, first.edition]);
  expect(Object.isFrozen(simultaneous[0].corpus.poems[0].lines)).toBe(true);
  expect((await readCachedActiveCorpus(db)).corpus.edition).toBe(first.edition);
  expect(fullReads).toBe(1);
  current = second;
  await expect(readCachedActiveCorpus(db, corpusFingerprint(first))).rejects.toThrow("INVALID_EDITION");
  expect((await readCachedActiveCorpus(db)).corpus.edition).toBe(second.edition);
  expect(fullReads).toBe(2);
});

it("validates editorial numbers against the selected edition size", async () => {
  const { poemSchemas } = await import("./poemSettings");
  expect(poemSchemas(600).poemNumber.safeParse(600).success).toBe(true);
  expect(poemSchemas(600).poemNumber.safeParse(601).success).toBe(false);
  expect(poemSchemas(2).poemNumber.safeParse(3).success).toBe(false);
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("retains published editions for safe draft recovery", async () => {
  const { listCorpusEditions, readCorpusEdition } = await import("./poetry-corpus");
  const client = await MongoClient.connect("mongodb://127.0.0.1:27862/corpus_" + new ObjectId() + "?replicaSet=campaignDev");
  try {
    const first = await saveCorpusDraft(client, { version: 0, corpus }, "admin");
    await publishCorpus(client, { version: first.version, clearanceVersion: 0, approved: true, reference: "license" }, "admin");
    const second = await saveCorpusDraft(client, { version: 1, corpus: { ...corpus, edition: "نسخه دوم" } }, "admin");
    await publishCorpus(client, { version: second.version, clearanceVersion: 1, approved: true, reference: "license 2" }, "admin");
    const editions = await listCorpusEditions(client.db());
    expect(editions).toHaveLength(2);
    expect((await readCorpusEdition(client.db(), first.fingerprint))?.corpus).toEqual(corpus);
    expect(await readCorpusEdition(client.db(), "invalid")).toBeNull();
    await client.db().collection("campaign_poetry_corpora").updateOne({ _id: "active" as never }, {
      $set: { "corpus.edition": "دستکاری شده" },
    });
    await expect(readActiveCorpus(client.db())).rejects.toThrow("INVALID_EDITION");
  } finally { await client.close(); }
});
