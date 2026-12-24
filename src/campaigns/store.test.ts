import { it, expect, afterAll, describe } from "vitest";
import { randomUUID } from "node:crypto";
import { disconnect } from "mongoose";
import { appendVersion, liveVersion } from "./store";
import { yalda } from "./__fixtures__/yalda";
const isolated =
  process.env.MONGO_URI === "mongodb://127.0.0.1:27861/campaign_test";
describe.runIf(isolated)("isolated Mongo revisions", () => {
  afterAll(async () => {
    await disconnect();
  });
  it("one writer wins, drafts do not replace published content, pause hides it", async () => {
    const data = {
      ...yalda,
      slug: "test-" + randomUUID(),
      start: "2026-01-01T00:00:00Z",
      end: "2030-01-01T00:00:00Z",
    };
    const save = { data, expected: 0, operation: "save" as const };
    const results = await Promise.all(
      Array.from({ length: 10 }, () => appendVersion(save, "test")),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    await appendVersion({ ...save, operation: "publish", expected: 1 }, "test");
    await appendVersion(
      { ...save, data: { ...data, title: "تغییر" }, expected: 2 },
      "test",
    );
    expect((await liveVersion(data.slug))?.title).toBe(data.title);
    await appendVersion({ ...save, operation: "pause", expected: 3 }, "test");
    expect(await liveVersion(data.slug)).toBeNull();
  });
});
