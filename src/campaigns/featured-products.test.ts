import { describe, expect, it } from "vitest";
import { selectFeaturedProducts } from "./featured-products";

const variant = (sku: string, active = true, quantity = 1) => ({
  sku, active, inventory: { quantity },
});
describe("campaign featured products", () => {
  it("preserves configured order, skips unavailable variants and deduplicates products", () => {
    const first = { variants: [variant("a"), variant("b")] };
    const second = { variants: [variant("c")] };
    const unavailable = { variants: [variant("d", false), variant("e", true, 0)] };
    expect(selectFeaturedProducts(["c", "b", "a", "d", "e", "missing"], [first, second, unavailable]))
      .toEqual([{ product: second, sku: "c" }, { product: first, sku: "b" }]);
  });
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("loads only selected live catalog variants", async () => {
  const { ObjectId } = await import("mongodb");
  const { vi } = await import("vitest");
  const mongoose = (await import("mongoose")).default;
  vi.stubEnv("MONGO_URI", "mongodb://127.0.0.1:27862/featured_" + new ObjectId() + "?replicaSet=campaignDev");
  vi.stubEnv("CAMPAIGN_CHECKOUT", "0");
  try {
    const { connectMongoose } = await import("@/lib/mongoose");
    await connectMongoose();
    const variant = (sku: string, quantity: number) => ({
      _id: new ObjectId(), sku, active: true, price: { model: "fixed", amount: 120 }, inventory: { quantity },
    });
    await mongoose.connection.db!.collection("products").insertMany([
      { slug: "first", title: "اول", status: "active", variants: [variant("a", 3)] },
      { slug: "second", title: "دوم", status: "active", variants: [variant("b", 2)] },
      { slug: "hidden", title: "پنهان", status: "draft", variants: [variant("c", 2)] },
      { slug: "empty", title: "ناموجود", status: "active", variants: [variant("d", 0)] },
    ]);
    const { loadFeaturedProducts } = await import("./featured-products-loader");
    const result = await loadFeaturedProducts(["b", "c", "d", "a"]);
    expect(result.map(item => item.slug)).toEqual(["second", "first"]);
    expect(result[0]).toMatchObject({ finalPrice: 120, inStock: true });
    expect(result[0].href).toMatch(/^\/product\/second\?variantId=[a-f0-9]{24}$/);
  } finally {
    await mongoose.disconnect();
    vi.unstubAllEnvs();
  }
});
