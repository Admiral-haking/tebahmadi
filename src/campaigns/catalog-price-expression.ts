import type { CatalogPrices } from "./catalog";

// MongoDB equivalent of reducedPrice for listing filters and price sorting.
// The caller binds the current variant to the `variant` variable.
export function catalogPriceExpression(prices: CatalogPrices, now: Date) {
  const ordinary = { $cond: [{ $and: [
    { $gt: ["$$variant.offer.amount", 0] },
    { $lte: [{ $ifNull: ["$$variant.offer.startsAt", now] }, now] },
    { $gte: [{ $ifNull: ["$$variant.offer.endsAt", now] }, now] },
  ] }, { $max: [0, { $subtract: ["$$variant.price.amount", "$$variant.offer.amount"] }] }, "$$variant.price.amount"] };
  // Ordinary storefront requests need no campaign lookup or reduction.
  if (!prices.size) return ordinary;
  return {
    $let: {
      vars: {
        campaign: { $first: { $filter: {
          input: { $literal: Array.from(prices, ([sku, offers]) => ({ sku, offers })) },
          as: "campaign", cond: { $eq: ["$$campaign.sku", "$$variant.sku"] },
        } } },
        ordinary,
      },
      in: { $cond: [{ $and: [
        { $in: ["$$variant.price.model", ["fixed", "per_unit"]] },
        { $gt: [{ $ifNull: ["$$variant.inventory.quantity", 0] }, 0] },
      ] }, { $let: { vars: { result: { $reduce: {
        input: { $ifNull: ["$$campaign.offers", []] },
        initialValue: { price: "$$ordinary", applied: false, stacking: false, slugs: [] },
        in: { $cond: [{ $and: [
          { $or: [
            { $eq: ["$$value.applied", false] },
            { $and: [
              "$$value.stacking", { $eq: ["$$this.stacking", "stack"] },
              { $not: [{ $in: [{ $ifNull: ["$$this.slug", ""] }, "$$value.slugs"] }] },
            ] },
          ] },
          { $lt: ["$$this.price", "$$value.price"] },
          { $lte: [{ $subtract: ["$$value.price", "$$this.price"] }, "$$this.remaining"] },
        ] }, {
          price: "$$this.price", applied: true,
          stacking: { $cond: ["$$value.applied", "$$value.stacking", { $eq: ["$$this.stacking", "stack"] }] },
          slugs: { $cond: [
            { $ne: [{ $ifNull: ["$$this.slug", ""] }, ""] },
            { $concatArrays: ["$$value.slugs", ["$$this.slug"]] }, "$$value.slugs",
          ] },
        }, "$$value"] },
      } } }, in: "$$result.price" } }, "$$ordinary"] },
    },
  };
}
