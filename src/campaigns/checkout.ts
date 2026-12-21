import {allocationLimits,customerFacts,customerDraw} from "./customerFacts";
import { giftInventory, giftRules, type Gift } from "./gifts";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { ClientSession, Db } from "mongodb";
import { activeFilter, reducedPrice } from "./catalog";
import { evaluate } from "./evaluate";
import { poolSchema, type Entry } from "./ledger";
import { emptyScenario } from "./templates";
import type { Definition } from "./definition";

export type Pool = z.infer<typeof poolSchema>;
type Line = {
  sku: string;
  qty?: number;
  priceModel: string;
  lineTotal: number;
  unitPriceEffective: number;
  variantId: { toString(): string };
};
export type CartFacts = {
  subtotal: number;
  coupon: number;
  shipping: number;
  weight: number;
  lines: Line[];
  selected: string[];
  account: string;
  prepareGifts?: (items: Gift[]) => Promise<number>;
  hasCoupon: boolean;
};
export function checkScope(data: Definition) {
  if (!data.start || !data.end || data.prices.some((l) => l.price === null))
    throw Error("INCOMPLETE");

  for (const g of data.groups) {

    for (const r of g.rules) {
      if (r.action === "gift" && !r.sku.trim())
        throw Error("UNSUPPORTED_RULE");
    }
  }
}
export function calculate(
  pool: Pool,
  cart: CartFacts,
  now: Date,
  inventory = new Map<string, Gift>(),
  confirmed:string[]=[],
  facts={orders:0,spent:0,participations:0,draw:0},
) {
  const { data } = pool;
  checkScope(data);
  if (
    !pool.checkout ||
    !pool.enabled ||
    now.getTime() < Date.parse(data.start!) ||
    now.getTime() >= Date.parse(data.end!) ||
    (cart.hasCoupon && pool.checkout.coupons === "exclude")
  )
    return null;
  const prices = new Map(data.prices.map((l) => [l.sku, l.price!]));
  const items = cart.lines.map((l) => {
    const price = reducedPrice(l.unitPriceEffective, prices.get(l.sku));
    const saving =
      price === undefined || l.priceModel !== "fixed"
        ? 0
        : Math.max(0, l.lineTotal - price * (l.qty ?? 1));
    return {
      variant: l.variantId.toString(),
      sku: l.sku,
      original: l.lineTotal,
      saving,
      quantity: l.qty ?? 1,
    };
  });
  const original = cart.subtotal - cart.coupon;
  if (original < 0 || !Number.isSafeInteger(original))
    throw Error("INVALID_CART");
  const productSavings = items.reduce((sum, l) => sum + l.saving, 0);
  if (productSavings > original) return null;
  const freight = Math.min(cart.shipping, data.freight ?? cart.shipping);
  const overhead = productSavings + cart.shipping - freight;
  if (overhead > pool.remaining) return null;
  const input = emptyScenario();
  input.at = now.toISOString();
  input.selected = cart.selected;
  input.confirmed=confirmed;
  input.draw=facts.draw;
  const rules = giftRules(data);
  for (const r of rules) {
    const gift = inventory.get(r.sku);
    if (
      pool.checkout.mappings &&
      !pool.checkout.mappings.some(
        (m) => m.sku === r.sku && m.variant === gift?.variantId,
      )
    ) {
      input.stock[r.id] = 0;
      continue;
    }
    const paid = items.reduce(
      (n, item) => n + (item.variant === gift?.variantId ? item.quantity : 0),
      0,
    );
    input.stock[r.id] = Math.max(0, (gift?.available ?? 0) - paid);
  }
  input.values = {
    ...input.values,
    orders:facts.orders,spent:facts.spent,participations:facts.participations,
    subtotal: original - productSavings,
    eligible: original - productSavings,
    shipping: freight,
    quantity: items.reduce((n, l) => n + l.quantity, 0),
    weight: cart.weight,
    budget: pool.remaining - overhead,
  };
  const evaluation = evaluate({ ...data, freight: null }, input);
  const savings = original - evaluation.subtotal;
  const shippingSavings = cart.shipping - evaluation.shipping;
  const cost = overhead + evaluation.cost;
  const options = data.groups
    .filter((g) => g.policy === "choice")
    .flatMap((g) =>
      g.rules.map((r) => ({
        id: r.id,
        title: r.title,
        action: r.action,
        amount: r.amount,
        cap: r.cap,
        description: r.description,
        gift: r.action === "gift" ? inventory.get(r.sku)?.title : undefined,
        locked:g.lock && g.rules.some(rule=>confirmed.includes(rule.id)),
        confirmed:g.lock && confirmed.includes(r.id),
        group: g.id,
        groupTitle:g.title,
        replaces:r.replaces,
        requires:r.requires,
        requirements:r.requires.map(id=>data.groups.flatMap(group=>group.rules).find(rule=>rule.id===id)?.title).filter(Boolean),
        giftSku:r.action==="gift"?r.sku:undefined,
        limit: g.limit,
        excludes: r.excludes,
        reason: evaluation.trace.find((t) => t.id === r.id)!.reason,
      })),
    );
  if (
    !cost &&
    !evaluation.effects.length &&
    !options.some((o) => o.reason === "در انتظار انتخاب")
  )
    return null;
  const gifts = rules
    .filter((r) => evaluation.effects.some((e) => e.id === r.id))
    .map((r) => {
      const item = inventory.get(r.sku)!;
      return {
        rule: r.id,
        sku: r.sku,
        title: item.title,
        productId: item.productId,
        variantId: item.variantId,
        retail: item.retail,
      };
    });
  const summary = {
    requiresReservation: Boolean(cost || evaluation.effects.length),
    gifts,
    giftFreight: 0,
    pool: pool._id,
    slug: data.slug,
    title: data.title,
    version: pool.version,
    end: data.end!,
    items,
    original: cart.subtotal,
    coupon: cart.coupon,
    productSavings,
    savings,
    shippingSavings,
    shipping: evaluation.shipping,
    payable: evaluation.payable,
    selected: cart.selected,
    effects: evaluation.effects,
  };
  const token = createHash("sha256")
    .update(JSON.stringify([cart.account, summary]))
    .digest("hex");
  return {
    summary: { ...summary, token },
    options,
    quote: { ...evaluation, cost, remaining: pool.remaining - cost },
  };
}
export type CampaignSummary = NonNullable<
  ReturnType<typeof calculate>
>["summary"];
export async function checkoutQuote(
  db: Db,
  cart: CartFacts,
  session?: ClientSession,
  order?: string,
) {
  const now = new Date();
  const pools = db.collection<Pool>("campaign_pools");
  const candidates = await pools
    .find(activeFilter(now), { session })
    .sort({ "checkout.priority": -1, _id: 1 })
    .limit(32)
    .toArray();

  const limits=await allocationLimits(db,candidates,cart.account,now,session);
  const history=await customerFacts(db,candidates,cart.account,session);
  const capped = candidates
    .filter((p) => p.checkout?.limit != null)
    .map((p) => p._id);
  const entries = db.collection<Entry>("campaign_ledger");
  const counts = capped.length
    ? await entries
        .aggregate<{ _id: string; n: number }>(
          [
            {
              $match: {
                pool: { $in: capped },
                account: cart.account,
                status: { $in: ["reserved", "redeemed"] },
              },
            },
            { $group: { _id: "$pool", n: { $sum: 1 } } },
          ],
          { session },
        )
        .toArray()
    : [];
  const inventory = await giftInventory(
    db,
    [
      ...new Set(
        candidates.flatMap((p) => giftRules(p.data).map((r) => r.sku)),
      ),
    ],
    session,
  );
  for (const row of candidates) {
    const p = poolSchema.parse(row);
    if (
      p.checkout?.limit != null &&
      (counts.find((c) => c._id === p._id)?.n ?? 0) >= p.checkout.limit
    )
      continue;
    if(p.checkout?.dailyBudget){
      const available=p.checkout.dailyBudget-(limits.budgets.get(p._id)??0);
      if(available<=0)continue;
      p.remaining=Math.min(p.remaining,available);
    }
    const draw=await customerDraw(db,p,cart.account,session);
    const result = calculate(p, cart, now, inventory,limits.locks.get(p._id)??[],{orders:history.orders,spent:history.spent,participations:history.uses.get(p._id)??0,draw});
    if (!result) continue;
    const { summary, quote, options } = result;
    if (summary.gifts.length) {
      if (!cart.prepareGifts) throw Error("GIFT_UNAVAILABLE");
      const extra = await cart.prepareGifts(
        summary.gifts.map((g) => inventory.get(g.sku)!),
      );
      if (
        !Number.isSafeInteger(extra) ||
        extra < 0 ||
        extra > quote.remaining ||
        extra > (p.checkout?.giftFreightCap ?? 0)
      ) {
        if (summary.gifts.some((g) => cart.selected.includes(g.rule)))
          throw Error("GIFT_UNAVAILABLE");
        continue;
      }
      summary.giftFreight = extra;
      quote.cost += extra;
      quote.remaining -= extra;
      summary.token = createHash("sha256")
        .update(JSON.stringify([summary.token, extra]))
        .digest("hex");
    }
    if (order) {
      if (!session?.inTransaction()) throw Error("TRANSACTIONS_REQUIRED");
      if (
        summary.payable <= 0 ||
        cart.selected.some((id) => !summary.effects.some((e) => e.id === id))
      )
        throw Error("CAMPAIGN_CHANGED");
      if (quote.cost || summary.effects.length) {
        const updated = await pools.updateOne(
          {
            _id: p._id,
            enabled: true,
            version: p.version,
            remaining: { $gte: quote.cost },
          },
          {
            $inc: { remaining: -quote.cost, held: quote.cost, allocations: 1 },
          },
          { session },
        );
        if (!updated.matchedCount) throw Error("CAMPAIGN_CHANGED");
        await entries.insertOne(
          {
            _id: p._id + ":" + cart.account + ":" + order,
            order,
            pool: p._id,
            version: p.version,
            account: cart.account,
            created: now,
            expires: new Date(
              Math.min(Date.parse(summary.end), now.getTime() + p.timeoutMs),
            ),
            draw,
            status: "reserved",
            units: {},
            quote,
          },
          { session },
        );
      }
    }
    return { summary, options };
  }
  return null;
}
