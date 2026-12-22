import { expect, it } from "vitest";
import { MongoClient, ObjectId } from "mongodb";
import { reportPoolIds } from "./report-pools";

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("includes older financial versions and rejects oversized histories", async () => {
  const client = await MongoClient.connect("mongodb://127.0.0.1:27862/reportpools_" + new ObjectId() + "?replicaSet=campaignDev");
  try {
    const db = client.db(), pools = db.collection("campaign_pools");
    await pools.insertMany([
      { _id: "test_1" as never, version: 1, data: { slug: "test" }, checkout: {} },
      { _id: "test_2" as never, version: 2, data: { slug: "test" }, checkout: {} },
      { _id: "other_1" as never, version: 1, data: { slug: "other" }, checkout: {} },
    ]);
    expect(await reportPoolIds(db, "test")).toEqual(["test_2", "test_1"]);
    await pools.insertMany(Array.from({ length: 999 }, (_, i) => ({
      _id: ("test_" + (i + 3)) as never, version: i + 3, data: { slug: "test" }, checkout: {},
    })));
    await expect(reportPoolIds(db, "test")).rejects.toThrow("REPORT_TOO_LARGE");
  } finally { await client.close(); }
});
