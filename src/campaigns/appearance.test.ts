import { describe, expect, it } from "vitest";
import { defaultAppearance, appearanceStyle, appearanceReadable } from "./appearance";
import { appearanceSchema } from "./appearance-schema";
import { MongoClient, ObjectId } from "mongodb";
import { validAppearanceAsset } from "./appearance-assets";

describe("campaign appearance", () => {
  it("keeps sound off by default and exposes configurable colors", () => {
    expect(defaultAppearance.audioEnabled).toBe(false);
    expect(appearanceReadable()).toBe(true);
    expect(appearanceSchema.parse(defaultAppearance)).toEqual(defaultAppearance);
    expect(appearanceStyle(defaultAppearance)["--yalda-accent"]).toBe("#E6BE73");
  });
  it("rejects unsafe colors, media paths and out-of-range volume", () => {
    expect(appearanceSchema.safeParse({ ...defaultAppearance, accent: "url(https://example.com)" }).success).toBe(false);
    expect(appearanceSchema.safeParse({ ...defaultAppearance, artworkId: "../private" }).success).toBe(false);
    expect(appearanceSchema.safeParse({ ...defaultAppearance, giftOpenArtworkId: "../private" }).success).toBe(false);
    expect(appearanceSchema.safeParse({ ...defaultAppearance, giftClosedArtworkId: "0123456789abcdef01234567" }).success).toBe(true);
    expect(appearanceSchema.safeParse({ ...defaultAppearance, volume: 101 }).success).toBe(false);
    expect(appearanceReadable({ ...defaultAppearance, text: defaultAppearance.background })).toBe(false);
  });
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("accepts only gallery images for published artwork", async () => {
  const client = await MongoClient.connect("mongodb://127.0.0.1:27862/appearance_" + new ObjectId() + "?replicaSet=campaignDev");
  try {
    const id = new ObjectId(), privateId = new ObjectId();
    await client.db().collection("media").insertMany([
      { _id: id, scope: "gallery", kind: "image", contentType: "image/webp" },
      { _id: privateId, scope: "avatar", kind: "image", contentType: "image/webp" },
    ]);
    expect(await validAppearanceAsset(client.db(), { ...defaultAppearance, artworkId: String(id) })).toBe(true);
    expect(await validAppearanceAsset(client.db(), { ...defaultAppearance, artworkId: String(privateId) })).toBe(false);
    expect(await validAppearanceAsset(client.db(), { ...defaultAppearance, giftOpenArtworkId: String(id) })).toBe(true);
    expect(await validAppearanceAsset(client.db(), { ...defaultAppearance, giftClosedArtworkId: String(privateId) })).toBe(false);
    expect(await validAppearanceAsset(client.db(), { ...defaultAppearance, text: defaultAppearance.background })).toBe(false);
  } finally { await client.close(); }
});
