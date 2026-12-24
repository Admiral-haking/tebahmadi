import {dailyReport,reportPeriod} from "./report";
import {customerDraw,customerFacts} from "./customerFacts";
import { MongoClient,ObjectId } from "mongodb";
import { it, expect, afterAll, beforeAll, describe } from "vitest";
import { randomUUID } from "node:crypto";
import { emptyScenario, newRule } from "./templates";
import { yalda } from "./__fixtures__/yalda";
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
    it("reports net adjustments by Tehran reservation date without counting released orders as sales",async()=>{
      const pool=randomUUID();
      const entry={pool,created:new Date("2026-12-20T20:30:00Z"),quote:{payable:100,cost:30}};
      await db.collection("campaign_ledger").insertMany([
        {...entry,order:randomUUID(),status:"redeemed",refunded:20,restored:6},
        {...entry,order:randomUUID(),status:"released"},
        {...entry,order:randomUUID(),status:"reserved"},
        {...entry,order:randomUUID(),status:"redeemed",created:new Date("2026-12-21T20:30:00Z")}
      ]);
      const range=reportPeriod.parse({start:"2026-12-21",end:"2026-12-21"});
      expect(await dailyReport(db,[pool],range)).toEqual([
        {_id:"2026-12-21",paid:1,released:1,reserved:1,payable:100,cost:30,refunded:20,restored:6,
          averageOrderValue:100,campaignDiscount:0,campaignViews:0,checkoutStarts:0,customers:0,
          fortuneReadings:0,giftCost:0,giftRetail:0,grossMerchandise:0,landingViews:0,netMerchandise:0,
          productRefund:0,rewardImpressions:0,rewardRemovals:0,rewardSelections:0,
          shippingRefund:0,shippingSubsidy:0,unallocatedRefund:20,uniqueVisitors:0}
      ]);
    });
    it("keeps a stable draw and isolates customer facts",async()=>{
      const {read}=await fixture();
      const p=(await read())!;
      const group=p.data.groups[0];
      group.policy="weighted";
      group.rules[0].conditions.push({field:"spent",math:"identity",operand:0,op:"gte",value:1});
      const userId=new ObjectId();
      await db.collection("invoices").insertMany([
        {userId,status:"paid",grandTotal:42},
        {userId,status:"canceled",grandTotal:100},
        {userId:new ObjectId(),status:"paid",grandTotal:80}
      ]);
      const account=String(userId);
      const draws=await Promise.all(Array.from({length:6},()=>customerDraw(db,p,account)));
      expect(new Set(draws).size).toBe(1);
      expect(await customerFacts(db,[p],account)).toMatchObject({orders:1,spent:42});
    });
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
    it("persists routed decisions and holds only the benefits on that route", async () => {
      const { request, facts, read } = await fixture();
      const pool = (await read())!;
      pool.data.groups.push({
        id: "later", title: "گروه بعدی", policy: "cumulative", limit: 1, lock: false,
        rules: [{ ...newRule("later_discount"), title: "تخفیف", action: "fixed", amount: 10 }],
      });
      pool.data.transitions = [
        { from: "one", to: null, when: "selected", rule: "sample" },
        { from: "one", to: "later", when: "always" },
      ];
      await db.collection<{ _id: string }>("campaign_pools").replaceOne({ _id: request.pool }, pool);
      const entry = await reserve(client, request, facts);
      expect(entry.quote.effects.map(effect => effect.id)).toEqual(["sample"]);
      expect(entry.quote.trace.find(row => row.id === "later_discount")?.reason).toBe("مسیر اجرا نشده");
      expect(await reserve(client, request, facts)).toMatchObject({ _id: entry._id, quote: entry.quote });
      expect(await read()).toMatchObject({ remaining: 0, held: 50, stock: { test: 0 } });
      await settle(client, request.pool, request.order, { release: true });
      expect(await read()).toMatchObject({ remaining: 50, held: 0, stock: { test: 1 } });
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
