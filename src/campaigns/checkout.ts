import {allocationLimits,customerFacts,customerDraw} from "./customerFacts";
import { giftInventoryForRules, giftRules, type Gift } from "./gifts";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { ClientSession, Db } from "mongodb";
import { activeFilter, displayPrices, reducedPriceSources } from "./catalog";
import { campaignLinePrice } from "./line-pricing";
import { guestCampaignEligible, guestPriceEligible } from "./guest-pricing";
import { fortuneClaims } from "./fortune-gate";
import { evaluate } from "./evaluate";
import { poolSchema, type Entry } from "./ledger";
import { emptyScenario } from "./templates";
import type { Definition } from "./definition";
import { advanceCart, localSelection, scopedRule, stackPolicy } from "./stacking";
import { matchesTargeting, type CustomerCohort } from "./targeting";

export type Pool = z.infer<typeof poolSchema>;
type Line = {
  sku: string;
  categoryIds?: string[];
  qty?: number;
  requestedQty?: number;
  requestedUnit?: string;
  unitOfMeasure?: string;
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
  guest?: boolean;
  prepareGifts?: (items: Gift[]) => Promise<number>;
  hasCoupon: boolean;
};
export function checkScope(data: Definition) {
  if (!data.start || !data.end || data.prices.some((l) => l.price === null))
    throw Error("INCOMPLETE");
  if (data.requireFortune && !data.copy?.gift) throw Error("INCOMPLETE");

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
  facts: {orders:number;spent:number;participations:number;draw:number;cohort?:CustomerCohort} =
    {orders:0,spent:0,participations:0,draw:0},
) {
  const { data } = pool;
  checkScope(data);
  if (
    !pool.checkout ||
    !pool.enabled ||
    now.getTime() < Date.parse(data.start!) ||
    now.getTime() >= Date.parse(data.end!) ||
    (cart.hasCoupon && pool.checkout.coupons === "exclude") ||
    !matchesTargeting(data.targeting, {
      guest: cart.guest, account: cart.account, cohort: facts.cohort, lines: cart.lines,
    })
  )
    return null;
  const prices = new Map(data.prices.map((l) => [l.sku, l.price!]));
  const items = cart.lines.map((l) => {
    const { saving, unitPrice } = campaignLinePrice(l, prices.get(l.sku));
    return {
      variant: l.variantId.toString(),
      sku: l.sku,
      original: l.lineTotal,
      saving,
      quantity: l.qty ?? 1,
      ...(unitPrice === undefined || l.priceModel !== "per_unit" ? {} : { unitPrice }),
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
  if (data.targeting) input.target = {
    guest: cart.guest === true, account: cart.account, cohort: facts.cohort,
    lines: cart.lines.map(l => ({ sku: l.sku, categoryIds: l.categoryIds ?? [] })),
  };
  input.selected = cart.selected;
  input.confirmed=confirmed;
  input.draw=facts.draw;
  const rules = giftRules(data);
  for (const r of rules) {
    const gift = inventory.get(r.sku);
    if (
      !gift || (gift.source === "catalog" && pool.checkout.mappings &&
      !pool.checkout.mappings.some(
        (m) => m.sku === r.sku && m.variant === gift?.variantId,
      ))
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
        giftQuantity: r.action === "gift" ? (r.giftQuantity ?? 1) : undefined,
        giftSource: r.action === "gift" ? inventory.get(r.sku)?.source : undefined,
        locked:g.lock && g.rules.some(rule=>confirmed.includes(rule.id)),
        confirmed:g.lock && confirmed.includes(r.id),
        group: g.id,
        groupTitle:g.title,
        minimum: g.minSelections ?? 0,
        replaces:r.replaces,
        requires:r.requires,
        requirements:r.requires.map(id=>data.groups.flatMap(group=>group.rules).find(rule=>rule.id===id)?.title).filter(Boolean),
        giftSku:r.action==="gift" && inventory.get(r.sku)?.source === "catalog" ? r.sku : undefined,
        giftProductId:r.action==="gift"?inventory.get(r.sku)?.productId:undefined,
        giftMediaId:r.action==="gift"?inventory.get(r.sku)?.mediaId:undefined,
        giftAttributes:r.action==="gift"?inventory.get(r.sku)?.variantAttributes:undefined,
        limit: g.limit,
        excludes: r.excludes,
        reason: evaluation.trace.find((t) => t.id === r.id)!.reason,
      })),
    );
  if (
    !cost &&
    !evaluation.effects.length &&
    !evaluation.selectionRequirements.length &&
    !evaluation.unavailableRequirements.length &&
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
        ...(item.productId ? { productId: item.productId } : {}),
        ...(item.variantId ? { variantId: item.variantId } : {}),
        source: item.source,
        retail: item.retail,
        quantity: r.giftQuantity ?? 1,
        ...(item.weightGrams !== undefined ? { weightGrams: item.weightGrams } : {}),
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
    selectionRequirements: evaluation.selectionRequirements,
    unavailableRequirements: evaluation.unavailableRequirements,
  };
  const token = createHash("sha256")
    .update(JSON.stringify([cart.guest ? "guest" : cart.account, summary]))
    .digest("hex");
  return {
    summary: { ...summary, token },
    options,
    quote: { ...evaluation, cost, remaining: pool.remaining - cost },
  };
}
type LocalSummary = NonNullable<ReturnType<typeof calculate>>["summary"];
export type CampaignSummary = LocalSummary & { components?: LocalSummary[] };
export async function checkoutQuote(
  db: Db,
  cart: CartFacts,
  session?: ClientSession,
  order?: string,
) {
  const now = new Date();
  const pools = db.collection<Pool>("campaign_pools");
  const rows = await pools
    .find(activeFilter(now), { session })
    .sort({ "checkout.priority": -1, _id: 1 })
    .limit(32)
    .toArray();
  const eligible = cart.guest ? rows.filter(guestCampaignEligible) : rows;
  const gated = eligible.filter(row => row.data.requireFortune).map(row => row._id);
  const unlocked = cart.guest ? new Set<string>() : await fortuneClaims(db, gated, cart.account, now, session);
  const candidates = eligible.filter(row => !row.data.requireFortune || unlocked.has(row._id));

  const limits=await allocationLimits(db,candidates,cart.account,now,session);
  const publicOffers = displayPrices(candidates.filter(guestPriceEligible).map(pool => {
    const dailyBudget = pool.checkout?.dailyBudget;
    if (dailyBudget === undefined) return pool;
    const available = dailyBudget - (limits.budgets.get(pool._id) ?? 0);
    return { ...pool, remaining: Math.min(pool.remaining, Math.max(0, available)) };
  }), now);
  const history=cart.guest ? {orders:0,spent:0,uses:new Map<string,number>()} :
    await customerFacts(db,candidates,cart.account,session);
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
  const inventory = await giftInventoryForRules(
    db,
    candidates.flatMap((p) => giftRules(p.data)),
    session,
    { includeUnavailable: true },
  );
  type Stage = { pool: Pool; draw: number; result: NonNullable<ReturnType<typeof calculate>> };
  const stages: Stage[] = [];
  let current = cart;
  let giftFreight = 0;
  let stacked = false;
  const usedSlugs = new Set<string>();
  const gifts: Gift[] = [];
  const usedStock = new Map<string, number>();
  for (const row of candidates) {
    const p = poolSchema.parse(row);
    if (stages.length && (!stacked || stackPolicy(p.checkout?.stacking) !== "stack" || usedSlugs.has(p.data.slug))) continue;
    if (p.checkout?.limit != null &&
      (counts.find(c => c._id === p._id)?.n ?? 0) >= p.checkout.limit) continue;
    if (p.checkout?.dailyBudget) {
      const available = p.checkout.dailyBudget - (limits.budgets.get(p._id) ?? 0);
      if (available <= 0) continue;
      p.remaining = Math.min(p.remaining, available);
    }
    const draw = await customerDraw(db, p, cart.account, session);
    const stock = new Map([...inventory].map(([sku, gift]) => [sku, {
      ...gift,
      available: Math.max(0, Math.min(gift.available, p.stock[sku] ?? gift.available) - (usedStock.get(sku) ?? 0)),
    }]));
    const selected = stages.length || stackPolicy(p.checkout?.stacking) === "stack"
      ? localSelection(cart.selected, p._id)
      : cart.selected;
    const result = calculate(p, { ...current, selected }, now, stock, limits.locks.get(p._id) ?? [],
      { orders: history.orders, spent: history.spent, participations: history.uses.get(p._id) ?? 0, draw,
        cohort: "cohort" in history ? history.cohort : undefined });
    if (!result) {
      const publicPriceInCart = p.checkout?.catalog && p.checkout.guestPricing &&
        cart.lines.some(line => reducedPriceSources(line.unitPriceEffective, publicOffers.get(line.sku)).includes(p._id));
      if (publicPriceInCart && p.checkout?.coupons === "after") throw Error("CAMPAIGN_PRICE_UNAVAILABLE");
      continue;
    }
    const { summary, quote } = result;
    if (summary.gifts.length) {
      if (!cart.prepareGifts) throw Error("GIFT_UNAVAILABLE");
      const nextGifts = [...gifts, ...summary.gifts.map(g => ({ ...inventory.get(g.sku)!, quantity: g.quantity }))];
      const totalFreight = await cart.prepareGifts(nextGifts);
      const extra = totalFreight - giftFreight;
      if (!Number.isSafeInteger(extra) || extra < 0 || extra > quote.remaining ||
          extra > (p.checkout?.giftFreightCap ?? 0)) {
        if (p.checkout?.guestRewards || summary.gifts.some(g => selected.includes(g.rule)))
          throw Error("CAMPAIGN_REWARD_UNAVAILABLE");
        continue;
      }
      summary.giftFreight = extra;
      quote.cost += extra;
      quote.remaining -= extra;
      summary.token = createHash("sha256").update(JSON.stringify([summary.token, extra])).digest("hex");
      giftFreight = totalFreight;
      for (const gift of summary.gifts) {
        gifts.push({ ...inventory.get(gift.sku)!, quantity: gift.quantity });
        usedStock.set(gift.sku, (usedStock.get(gift.sku) ?? 0) + gift.quantity);
      }
    }
    if (!stages.length) stacked = stackPolicy(p.checkout?.stacking) === "stack";
    stages.push({ pool: p, draw, result });
    usedSlugs.add(p.data.slug);
    if (!stacked) break;
    current = advanceCart(current, summary);
  }
  if (!stages.length) {
    if (order && cart.selected.length) throw Error("CAMPAIGN_CHANGED");
    return null;
  }
  // The invoice builder may have examined a gift from a rejected stage.
  // Rebuild its lines from the accepted gifts only.
  if (gifts.length && cart.prepareGifts) {
    const total = await cart.prepareGifts(gifts);
    if (total !== giftFreight) throw Error("CAMPAIGN_CHANGED");
  }
  const committed = stages.filter(s => s.result.summary.requiresReservation);
  const primary = committed[0] ?? stages[0];
  let summary: CampaignSummary;
  let options: NonNullable<ReturnType<typeof calculate>>["options"];
  if (!stacked) {
    ({ summary, options } = stages[0].result);
  } else {
    const components = stages.map(s => s.result.summary);
    const scope = (pool: string, id: string) => scopedRule(pool, id);
    const items = cart.lines.map((line, i) => ({
      variant: line.variantId.toString(), sku: line.sku, original: line.lineTotal,
      saving: components.reduce((n, c) => n + c.items[i].saving, 0), quantity: line.qty ?? 1,
    }));
    summary = {
      ...primary.result.summary,
      requiresReservation: committed.length > 0,
      components,
      end: components.reduce((end, c) => Date.parse(c.end) < Date.parse(end) ? c.end : end, components[0].end),
      original: cart.subtotal, coupon: cart.coupon, items,
      productSavings: components.reduce((n, c) => n + c.productSavings, 0),
      savings: components.reduce((n, c) => n + c.savings, 0),
      shippingSavings: cart.shipping - current.shipping, shipping: current.shipping,
      giftFreight,
      payable: current.subtotal - cart.coupon + current.shipping,
      selected: cart.selected,
      gifts: components.flatMap(c => c.gifts.map(g => ({ ...g, rule: scope(c.pool, g.rule) }))),
      effects: components.flatMap(c => c.effects.map(e => ({ ...e, id: scope(c.pool, e.id) }))),
      selectionRequirements: components.flatMap(c => c.selectionRequirements),
      unavailableRequirements: components.flatMap(c => c.unavailableRequirements),
      token: "",
    };
    summary.token = createHash("sha256").update(JSON.stringify([cart.guest ? "guest" : cart.account, summary])).digest("hex");
    options = stages.flatMap(({ pool, result }) => result.options.map(o => ({
      ...o, id: scope(pool._id, o.id), group: scope(pool._id, o.group),
      replaces: o.replaces.map(id => scope(pool._id, id)),
      requires: o.requires.map(id => scope(pool._id, id)),
      excludes: o.excludes.map(id => scope(pool._id, id)),
    })));
  }
  const selectableIds = new Set(options.map(option => option.id));
  const appliedIds = new Set(summary.effects.map(effect => effect.id));
  if (cart.selected.some(id => !selectableIds.has(id) && !appliedIds.has(id)))
    throw Error("CAMPAIGN_CHANGED");
  if (order) {
    if (!session?.inTransaction()) throw Error("TRANSACTIONS_REQUIRED");
    if (summary.unavailableRequirements.length) throw Error("CAMPAIGN_REWARD_UNAVAILABLE");
    if (summary.selectionRequirements.length) throw Error("CAMPAIGN_SELECTION_REQUIRED");
    if (summary.payable <= 0 || cart.selected.some(id => !summary.effects.some(e => e.id === id)))
      throw Error("CAMPAIGN_CHANGED");
    for (const { pool: p, draw, result: { quote, summary: part } } of committed) {
      const units: Record<string, number> = {};
      for (const gift of part.gifts)
        units[gift.sku] = (units[gift.sku] ?? 0) + gift.quantity;
      for (const [sku, amount] of Object.entries(units)) {
        if (p.stock[sku] !== undefined) continue;
        const available = inventory.get(sku)?.available ?? 0;
        if (!Number.isSafeInteger(available) || available < amount)
          throw Error("CAMPAIGN_REWARD_UNAVAILABLE");
        const initialized = await pools.updateOne(
          { _id: p._id, enabled: true, version: p.version, [`stock.${sku}`]: { $exists: false } },
          { $set: { [`stock.${sku}`]: available } },
          { session },
        );
        if (!initialized.matchedCount) throw Error("CAMPAIGN_CHANGED");
        p.stock[sku] = available;
      }
      const stockFilter = Object.fromEntries(Object.entries(units).map(([sku, amount]) => [
        `stock.${sku}`, { $gte: amount },
      ]));
      const stockChanges = Object.fromEntries(Object.entries(units).map(([sku, amount]) => [
        `stock.${sku}`, -amount,
      ]));
      if (Object.entries(units).some(([sku, amount]) => (p.stock[sku] ?? 0) < amount))
        throw Error("CAMPAIGN_REWARD_UNAVAILABLE");
      const updated = await pools.updateOne(
        { _id: p._id, enabled: true, version: p.version, remaining: { $gte: quote.cost }, ...stockFilter },
        { $inc: { remaining: -quote.cost, held: quote.cost, allocations: 1, ...stockChanges } }, { session });
      if (!updated.matchedCount) throw Error("CAMPAIGN_REWARD_UNAVAILABLE");
      await entries.insertOne({
        _id: p._id + ":" + cart.account + ":" + order, order, pool: p._id,
        ...(stacked ? { primaryPool: primary.pool._id } : {}),
        version: p.version, account: cart.account, created: now,
        expires: new Date(Math.min(Date.parse(part.end), now.getTime() + p.timeoutMs)),
        draw, status: "reserved", units, quote: { ...quote, payable: summary.payable },
      }, { session });
    }
  }
  return { summary, options };
}
