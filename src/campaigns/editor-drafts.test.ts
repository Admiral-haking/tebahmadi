import { randomUUID } from "node:crypto";
import { MongoClient, ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { definition, editorDefinition } from "./definition";
import { blank, newRule } from "./templates";
import { yalda } from "./__fixtures__/yalda";
import { deleteEditorDraft, listEditorDrafts, saveEditorDraft } from "./editor-drafts";

describe("editor drafts", () => {
  it("accepts incomplete editor state without accepting it for publication", () => {
    const data = structuredClone(yalda);
    data.slug = ""; data.title = "";
    data.groups = [{ id: "group", title: "", policy: "choice", limit: 1, lock: false,
      rules: [newRule("rule")] }];
    expect(editorDefinition.safeParse(blank).success).toBe(true);
    expect(editorDefinition.safeParse(data).success).toBe(true);
    expect(definition.safeParse(data).success).toBe(false);
    expect(editorDefinition.safeParse({ ...data, unexpected: true }).success).toBe(false);
  });
  it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("isolates drafts and rejects concurrent stale writes", async () => {
    const client = await MongoClient.connect("mongodb://127.0.0.1:27862/drafts_" + new ObjectId() + "?replicaSet=campaignDev");
    try {
      const db = client.db(), id = randomUUID();
      const input = { id, expected: 0, base: 0, data: blank };
      expect((await saveEditorDraft(db, "alice", input))?.revision).toBe(1);
      expect(await listEditorDrafts(db, "bob")).toHaveLength(0);
      const writes = await Promise.all([1, 2].map(() => saveEditorDraft(db, "alice", { ...input, expected: 1 })));
      expect(writes.filter(Boolean)).toHaveLength(1);
      expect(await deleteEditorDraft(db, "bob", { id, expected: 2 })).toBe(false);
      expect(await deleteEditorDraft(db, "alice", { id, expected: 1 })).toBe(false);
      expect(await deleteEditorDraft(db, "alice", { id, expected: 2 })).toBe(true);
    } finally { await client.close(); }
  });
});
