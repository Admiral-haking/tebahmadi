type FeaturedProduct = {
  variants: { sku: string; active: boolean; inventory: { quantity: number; frozen?: boolean } }[];
};

export function selectFeaturedProducts<T extends FeaturedProduct>(skus: string[], products: T[]) {
  const available = new Map<string, T>();
  for (const product of products) {
    for (const variant of product.variants) {
      if (variant.active && variant.inventory.quantity > 0 && !variant.inventory.frozen)
        available.set(variant.sku, product);
    }
  }
  const seen = new Set<T>();
  const result: { product: T; sku: string }[] = [];
  for (const sku of skus) {
    const product = available.get(sku);
    if (product && !seen.has(product)) {
      seen.add(product);
      result.push({ product, sku });
    }
  }
  return result;
}
