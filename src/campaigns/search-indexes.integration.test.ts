import { describe, expect, it } from "vitest";
import { MongoClient, ObjectId } from "mongodb";
import { ensureSearchIndexes } from "../../scripts/search-indexes.mjs";

describe.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("search indexes", () => {
  it("creates text indexes once and preserves incompatible existing indexes", async () => {
    const client = await MongoClient.connect("mongodb://127.0.0.1:27862/search_" + new ObjectId() + "?replicaSet=campaignDev");
    try {
      const db = client.db();
      expect((await ensureSearchIndexes(db)).map(row => row.status)).toEqual(["created", "created"]);
      expect((await ensureSearchIndexes(db)).map(row => row.status)).toEqual(["existing", "existing"]);
      const other = client.db("search_conflict_" + new ObjectId());
      await other.collection("blog_posts").createIndex({ title: "text" }, { name: "existing_title" });
      await expect(ensureSearchIndexes(other)).rejects.toThrow("SEARCH_INDEX_REVIEW_REQUIRED: blog_posts");
      expect((await other.collection("blog_posts").listIndexes().toArray()).map(row => row.name))
        .toContain("existing_title");
    } finally { await client.close(); }
  });
});
