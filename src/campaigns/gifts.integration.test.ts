import { MongoClient, ObjectId } from "mongodb";
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { giftInventory } from "./gifts";

it.runIf(Boolean(process.env.GIFT_TEST_MONGO_URI))("returns catalog variant details for gift choices without exposing unrelated attributes", async () => {
  const uri = new URL(process.env.GIFT_TEST_MONGO_URI!);
  if (uri.protocol !== "mongodb:" || uri.hostname !== "127.0.0.1" ||
      !/^\/gift_test_[a-f0-9]{24}$/.test(uri.pathname)) throw Error("Use an isolated local gift test database");
  const client = await MongoClient.connect(uri.toString());
  // Each run owns a fresh database. Reusing the supplied name can leave
  // duplicate SKUs from a previous interrupted test.
  const db = client.db("gift_test_" + randomBytes(12).toString("hex"));
  try {
    const type = new ObjectId(), product = new ObjectId(), variant = new ObjectId(), media = new ObjectId();
    const soldOut = new ObjectId();
    await db.collection("producttypes").insertOne({ _id: type, attributes: [
      { key: "color", label: "رنگ", kind: "color", variant: true },
      { key: "weight", label: "وزن بسته", kind: "number", unit: "گرم", variant: true },
      { key: "blend", label: "ترکیب", kind: "multi-enum", variant: true },
      { key: "internal", label: "یادداشت داخلی", variant: false },
    ] });
    await db.collection("products").insertOne({ _id: product, title: "چای", status: "active", productTypeId: type,
      variants: [{ _id: variant, sku: "GIFT-RED", active: true, price: { model: "fixed", amount: 100 },
        inventory: { quantity: 3 }, mediaIds: [media], attributeValues: [
          { key: "color", value: { rtlName: "قرمز", name: "red" } },
          { key: "weight", value: 200 }, { key: "blend", value: ["نعناع", "آویشن"] },
          { key: "internal", value: "private" },
        ] }, { _id: soldOut, sku: "GIFT-GREEN", active: true, price: { model: "fixed", amount: 100 },
          inventory: { quantity: 0 }, attributeValues: [{ key: "color", value: { rtlName: "سبز" } }] }] });
    const gifts = await giftInventory(db, ["GIFT-RED"]);
    expect(gifts.get("GIFT-RED")).toMatchObject({
      productId: String(product), variantId: String(variant), mediaId: String(media),
      variantAttributes: [{ label: "رنگ", value: "قرمز" }, { label: "وزن بسته", value: "۲۰۰ گرم" },
        { label: "ترکیب", value: "نعناع، آویشن" }],
    });
    expect(JSON.stringify(gifts.get("GIFT-RED"))).not.toContain("private");
    expect((await giftInventory(db, ["GIFT-GREEN"])).has("GIFT-GREEN")).toBe(false);
    const choices = await giftInventory(db, ["GIFT-GREEN"], undefined, { includeUnavailable: true });
    expect(choices.get("GIFT-GREEN")).toMatchObject({ available: 0,
      variantAttributes: [{ label: "رنگ", value: "سبز" }] });
  } finally { try { await db.dropDatabase(); } finally { await client.close(); } }
});
