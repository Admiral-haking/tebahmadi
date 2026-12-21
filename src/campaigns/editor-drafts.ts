import { z } from "zod";
import type { Db } from "mongodb";
import { editorDefinition, type Definition } from "./definition";

const draftId = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
export const draftWrite = z.strictObject({
  id: draftId, expected: z.int().nonnegative(), base: z.int().nonnegative(), data: editorDefinition,
});
export const draftDelete = z.strictObject({ id: draftId, expected: z.int().positive() });
export type EditorDraft = {
  _id: string; owner: string; id: string; revision: number; base: number;
  data: Definition; updated: Date; expires: Date;
};
export async function listEditorDrafts(db: Db, owner: string) {
  return db.collection<EditorDraft>("campaign_editor_drafts").find({ owner })
    .sort({ updated: -1 }).limit(10).toArray();
}
export async function saveEditorDraft(db: Db, owner: string, raw: unknown, now = new Date()) {
  const { id, expected, base, data } = draftWrite.parse(raw);
  const _id = owner + ":" + id;
  try {
    return await db.collection<EditorDraft>("campaign_editor_drafts").findOneAndUpdate(
      { _id, owner, revision: expected },
      { $set: { id, base, data: data as Definition, updated: now,
        expires: new Date(+now + 30 * 86400_000) }, $setOnInsert: { owner }, $inc: { revision: 1 } },
      { upsert: expected === 0, returnDocument: "after" },
    );
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return null;
    throw error;
  }
}
export async function deleteEditorDraft(db: Db, owner: string, raw: unknown) {
  const { id, expected } = draftDelete.parse(raw);
  const result = await db.collection<EditorDraft>("campaign_editor_drafts")
    .deleteOne({ _id: owner + ":" + id, owner, revision: expected });
  return result.deletedCount === 1;
}
