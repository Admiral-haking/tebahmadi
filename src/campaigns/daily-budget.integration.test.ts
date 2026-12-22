import { MongoClient, ObjectId } from "mongodb";
import { expect, it } from "vitest";
import { checkoutQuote, type CartFacts } from "./checkout";
import { provisionIndexes, poolSchema } from "./ledger";
import { blank, newRule } from "./templates";

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")(
  "does not reserve more than the Tehran-day budget for concurrent orders",
  async () => {
    const client = await MongoClient.connect(
      "mongodb://127.0.0.1:27862/daily_budget_" + new ObjectId() + "?replicaSet=campaignDev",
    );
    try {
      const db = client.db();
      await provisionIndexes(db);
      const now = new Date();
      const pool = poolSchema.parse({
        _id: "daily_budget_1",
        version: 1,
        enabled: true,
        remaining: 1000,
        held: 0,
        consumed: 0,
        stock: {},
        timeoutMs: 60_000,
        checkout: {
          dailyBudget: 200,
          priority: 1,
          coupons: "after",
          limit: null,
          actor: "test",
          updated: now,
        },
        data: {
          ...blank,
          slug: "daily-budget",
          title: "Daily budget",
          headline: "Daily budget",
          start: "2000-01-01T00:00:00Z",
          end: "2099-01-01T00:00:00Z",
          freight: null,
          prices: [],
          groups: [{
            id: "rewards",
            title: "Rewards",
            policy: "cumulative",
            limit: 1,
            lock: false,
            rules: [{ ...newRule("discount"), title: "Discount", action: "fixed", amount: 150, cost: 0 }],
          }],
        },
      });
      const pools = db.collection<typeof pool>("campaign_pools");
      await pools.insertOne(pool);

      const makeCart = (): CartFacts => ({
        subtotal: 1000,
        coupon: 0,
        shipping: 0,
        weight: 0,
        lines: [],
        selected: [],
        account: new ObjectId().toString(),
        hasCoupon: false,
      });
      const reserve = (cart: CartFacts) => {
        const order = new ObjectId().toString();
        return client.withSession(session => session.withTransaction(() =>
          checkoutQuote(db, cart, session, order),
        ));
      };

      const results = await Promise.all([reserve(makeCart()), reserve(makeCart())]);
      expect(results.filter(Boolean)).toHaveLength(1);
      const stored = await pools.findOne({ _id: pool._id });
      const reservations = await db.collection("campaign_ledger").find({ pool: pool._id, status: "reserved" }).toArray();
      expect(stored).toMatchObject({ remaining: 850, held: 150 });
      expect(reservations).toHaveLength(1);
      expect(reservations.reduce((sum, row) => sum + row.quote.cost, 0)).toBe(150);
    } finally {
      await client.close();
    }
  },
);
