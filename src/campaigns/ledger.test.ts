import { MongoClient } from "mongodb";
import { it, expect, afterAll, beforeAll, describe } from "vitest";
import { randomUUID } from "node:crypto";
import { emptyScenario, newRule, yalda } from "./templates";
import { reserve, settle, provisionIndexes, poolSchema } from "./ledger";

describe.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")(
  "local campaign replica set",
  () => {
    const client = new MongoClient(
      "mongodb://127.0.0.1:27862/campaign_test?replicaSet=campaignDev",
      { serverSelectionTimeoutMS: 3000 },
    );
    const db = client.db();
    beforeAll(async () => {
      await provisionIndexes(db);
    });
    afterAll(async () => {
      await client.close();
    });
    async function fixture() {
      const pool = randomUUID();
      const p = poolSchema.parse({
        _id: pool,
        version: 1,
        enabled: true,
        remaining: 50,
        held: 0,
        consumed: 0,
        stock: { test: 1 },
        timeoutMs: 10000,
        data: {
          ...yalda,
          start: "2000-01-01T00:00:00Z",
          end: "2099-01-01T00:00:00Z",
          groups: [
            {
              id: "one",
              title: "آزمون",
              policy: "choice",
              lock: true,
              limit: 1,
              rules: [
                {
                  ...newRule("sample"),
                  sku: "test",
                  title: "نمونه",
                  action: "gift",
                  cost: 50,
                },
              ],
            },
          ],
        },
      });
      const pools = db.collection<typeof p>("campaign_pools");
      await pools.insertOne(p);
      const facts = {
        values: emptyScenario().values,
        selected: ["sample"],
        confirmed: [],
      };
      const request = {
        pool,
        account: "account",
        order: randomUUID(),
        entitlement: "first",
      };
      return { request, facts, read: () => pools.findOne({ _id: pool }) };
    }
    it("concurrent retries share one draw and consume once", async () => {
      const { request, facts, read } = await fixture();
      const rows = await Promise.all(
        Array.from({ length: 6 }, () => reserve(client, request, facts)),
      );
      expect(new Set(rows.map((r) => r.draw)).size).toBe(1);
      expect(await read()).toMatchObject({
        remaining: 0,
        held: 50,
        stock: { test: 0 },
      });
      const receipt = randomUUID();
      await Promise.all(
        Array.from({ length: 5 }, () =>
          settle(client, request.pool, request.order, { receipt }),
        ),
      );
      expect(await read()).toMatchObject({
        remaining: 0,
        held: 0,
        consumed: 50,
      });
      await expect(
        settle(client, request.pool, request.order, { release: true }),
      ).rejects.toThrow("RECONCILIATION_REQUIRED");
    });
    it("only one customer can take the last unit and a failed order releases once", async () => {
      const { request, facts, read } = await fixture();
      const results = await Promise.allSettled(
        Array.from({ length: 6 }, () =>
          reserve(
            client,
            { ...request, order: randomUUID(), account: randomUUID() },
            facts,
          ),
        ),
      );
      const winners = results.filter((r) => r.status === "fulfilled");
      expect(winners).toHaveLength(1);
      const order = winners[0].value.order;
      await Promise.all(
        [1, 2].map(() =>
          settle(client, request.pool, order, { release: true }),
        ),
      );
      expect(await read()).toMatchObject({
        remaining: 50,
        held: 0,
        consumed: 0,
        stock: { test: 1 },
      });
    });
  },
);
