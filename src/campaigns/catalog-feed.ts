import { publicVariantPrice, type CatalogPrices } from "./catalog";

type Variant = {
  sku: string;
  active?: boolean;
  price: { model: string; amount: number };
  inventory?: { quantity?: number };
};

// Keep the original and effective price from the same variant. Prefer an
// available variant when a cheaper one is sold out.
export function summarizeFeedPrices<T extends Variant>(
  variants: readonly T[], prices: CatalogPrices, ordinaryPrice: (variant: T) => number,
) {
  let selected: { price: number; original: number; available: boolean } | undefined;
  let inventory = 0;
  for (const variant of variants) {
    if (!variant || variant.active === false || !Number.isFinite(variant.price?.amount)) continue;
    const quantity = Number(variant.inventory?.quantity ?? 0);
    const available = Number.isFinite(quantity) && quantity > 0;
    if (available) inventory += quantity;
    const ordinary = ordinaryPrice(variant);
    const price = available ? publicVariantPrice(variant, ordinary, prices) : ordinary;
    if (!Number.isFinite(price)) continue;
    if (!selected || (available && !selected.available) ||
        (available === selected.available && price < selected.price)) {
      selected = { price, original: variant.price.amount, available };
    }
  }
  return { price: selected?.price ?? null, original: selected?.original ?? null, inventory };
}
