import { ObjectId } from "mongodb";
import { expect, it, vi } from "vitest";

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")(
  "serves only active public campaign copy behind both feature flags",
  async () => {
    vi.stubEnv("MONGO_URI", `mongodb://127.0.0.1:27862/public_entries_${new ObjectId()}?replicaSet=campaignDev`);
    vi.stubEnv("CAMPAIGN_EVENTS", "1");
    vi.stubEnv("CAMPAIGN_CHECKOUT", "1");
    const mongoose = (await import("mongoose")).default;
    try {
      const { connectMongoose } = await import("@/lib/mongoose");
      await connectMongoose();
      const now = Date.now();
      const data = (slug: string, extra: Record<string, unknown> = {}) => ({
        slug, title: `رویداد ${slug}`, headline: "متن عمومی",
        start: new Date(now - 60_000).toISOString(), end: new Date(now + 60_000).toISOString(),
        homeBanner: true, bannerLabel: "مشاهده جشنواره", floatingButton: true,
        prices: [{ sku: "private-price", price: 250 }],
        information: { terms: ["شرایط عمومی"], faq: [{ question: "پرسش", answer: "پاسخ" }] },
        ...extra,
      });
      await mongoose.connection.db!.collection("campaign_pools").insertMany([
        { _id: new ObjectId(), enabled: true, remaining: 100, checkout: { priority: 2 }, data: data("active") },
        { _id: new ObjectId(), enabled: true, remaining: 0, checkout: { priority: 100 }, data: data("exhausted") },
        { _id: new ObjectId(), enabled: true, remaining: 100, checkout: { priority: 100 }, data: {
          ...data("expired"), end: new Date(now - 60_000).toISOString(),
        } },
      ]);

      const { publicCampaignBySlug, publicCampaignEntries } = await import("./public-entries");
      await expect(publicCampaignBySlug("active")).resolves.toMatchObject({
        slug: "active", title: "رویداد active", headline: "متن عمومی",
        information: { terms: ["شرایط عمومی"] },
      });
      await expect(publicCampaignBySlug("exhausted")).resolves.toBeNull();
      await expect(publicCampaignBySlug("expired")).resolves.toBeNull();
      const page = await publicCampaignBySlug("active");
      expect(page).not.toHaveProperty("prices");
      expect(await publicCampaignEntries()).toMatchObject({
        banner: { slug: "active", bannerLabel: "مشاهده جشنواره" },
        floating: { slug: "active" },
      });

      vi.stubEnv("CAMPAIGN_EVENTS", "0");
      await expect(publicCampaignBySlug("active")).resolves.toBeNull();
      await expect(publicCampaignEntries()).resolves.toEqual({ banner: null, floating: null });
      vi.stubEnv("CAMPAIGN_EVENTS", "1");
      vi.stubEnv("CAMPAIGN_CHECKOUT", "0");
      await expect(publicCampaignBySlug("active")).resolves.toBeNull();
      await expect(publicCampaignEntries()).resolves.toEqual({ banner: null, floating: null });
    } finally {
      await mongoose.disconnect();
      vi.unstubAllEnvs();
    }
  },
  30_000,
);
