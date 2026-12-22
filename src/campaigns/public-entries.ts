import { cache } from "react";
import { connectMongoose, isMongoConfigured } from "@/lib/mongoose";
import { supportsMongoTransactions } from "@/lib/mongo";
import type { Appearance } from "./appearance";
import { activeFilter } from "./catalog";

export type PublicCampaignEntry = {
  slug: string;
  title: string;
  headline: string;
  bannerLabel?: string;
  appearance?: Appearance;
};
type EntryRow = {
  _id: string;
  checkout: { priority: number };
  data: PublicCampaignEntry & { homeBanner?: boolean; floatingButton?: boolean };
};

export function selectPublicCampaignEntries(rows: EntryRow[]) {
  const ordered = [...rows].sort((a, b) => b.checkout.priority - a.checkout.priority || a.data.slug.localeCompare(b.data.slug));
  const banner = ordered.find(row => row.data.homeBanner && row.data.bannerLabel?.trim());
  const floating = ordered.find(row => row.data.floatingButton);
  return {
    banner: banner ? {
      slug: banner.data.slug, title: banner.data.title, headline: banner.data.headline,
      bannerLabel: banner.data.bannerLabel!.trim(), appearance: banner.data.appearance,
    } : null,
    floating: floating ? { slug: floating.data.slug, title: floating.data.title } : null,
  };
}

export const publicCampaignEntries = cache(async function publicCampaignEntries() {
  if (process.env.CAMPAIGN_EVENTS !== "1" || process.env.CAMPAIGN_CHECKOUT !== "1" ||
      !isMongoConfigured() || !supportsMongoTransactions())
    return { banner: null, floating: null };
  try {
    const now = new Date();
    const db = (await connectMongoose()).connection.db!;
    const rows = await db.collection<EntryRow>("campaign_pools").find({
      ...activeFilter(now), remaining: { $gt: 0 },
      $or: [{ "data.homeBanner": true }, { "data.floatingButton": true }],
    }, { projection: { _id: 1, checkout: 1, "data.slug": 1, "data.title": 1, "data.headline": 1,
      "data.bannerLabel": 1, "data.homeBanner": 1, "data.floatingButton": 1, "data.appearance": 1 } })
      .sort({ "checkout.priority": -1, _id: 1 }).limit(32).toArray();
    return selectPublicCampaignEntries(rows);
  } catch {
    return { banner: null, floating: null };
  }
});
