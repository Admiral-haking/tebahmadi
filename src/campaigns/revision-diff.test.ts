import { expect, it } from "vitest";
import { revisionDiff } from "./revision-diff";

it("reports changed, added and removed configuration fields", () => {
  expect(revisionDiff({ title: "قدیم", count: 2 }, { title: "جدید", enabled: true }).changes)
    .toEqual([
      { path: "count", before: "2", after: "—" },
      { path: "enabled", before: "—", after: "true" },
      { path: "title", before: "قدیم", after: "جدید" },
    ]);
});
it("compares nested fields and reports truncation", () => {
  const result = revisionDiff({ groups: [{ title: "الف", limit: 1 }] },
    { groups: [{ title: "ب", limit: 2 }] }, 1);
  expect(result.changes).toHaveLength(1);
  expect(result.changes[0].path).toBe("groups.0.limit");
  expect(result.truncated).toBe(true);
});
it("does not report equal objects with a different property order", () => {
  expect(revisionDiff({ a: 1, b: 2 }, { b: 2, a: 1 })).toEqual({ changes: [], truncated: false });
  expect(revisionDiff({ a: [], b: {} }, { b: {}, a: [] })).toEqual({ changes: [], truncated: false });
});
