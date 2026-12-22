import { cache } from "react";
import { connectMongoose, isMongoConfigured } from "@/lib/mongoose";
import { supportsMongoTransactions } from "@/lib/mongo";
import type { Appearance } from "./appearance";
import type { LandingInformation } from "./landing-information";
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
  data: PublicCampaignEntry & { start?: string; end?: string; homeBanner?: boolean; floatingButton?: boolean };
};
type PublicPageRow = {
  _id: string;
  checkout: { priority: number };
  data: PublicCampaignEntry & { start: string; end: string; information?: LandingInformation };
};

function publicCheckoutReady() {
  return process.env.CAMPAIGN_EVENTS === "1" && process.env.CAMPAIGN_CHECKOUT === "1" &&
    isMongoConfigured() && supportsMongoTransactions();
}

function isCurrent(data: { start?: string; end?: string }, now: Date) {
  if (!data.start || !data.end) return false;
  const start = Date.parse(data.start), end = Date.parse(data.end);
  return Number.isFinite(start) && Number.isFinite(end) && start <= now.getTime() && now.getTime() < end;
}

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
  if (!publicCheckoutReady())
    return { banner: null, floating: null };
  try {
    const now = new Date();
    const db = (await connectMongoose()).connection.db!;
    const rows = await db.collection<EntryRow>("campaign_pools").find({
      ...activeFilter(now), remaining: { $gt: 0 },
      $or: [{ "data.homeBanner": true }, { "data.floatingButton": true }],
    }, { projection: { _id: 1, checkout: 1, "data.slug": 1, "data.title": 1, "data.headline": 1,
      "data.bannerLabel": 1, "data.homeBanner": 1, "data.floatingButton": 1,
      "data.appearance": 1, "data.start": 1, "data.end": 1 } })
      .sort({ "checkout.priority": -1, _id: 1 }).limit(32).toArray();
    return selectPublicCampaignEntries(rows.filter(row => isCurrent(row.data, now)));
  } catch {
    return { banner: null, floating: null };
  }
});

// Read only safe public copy for an active checkout campaign. Financial rules,
// prices, customer targeting and inventory values stay on the server.
export const publicCampaignBySlug = cache(async function publicCampaignBySlug(slug: string) {
  if (!/^[a-z][a-z0-9_-]{0,47}$/.test(slug) || !publicCheckoutReady()) return null;
  try {
    const now = new Date();
    const db = (await connectMongoose()).connection.db!;
    const row = await db.collection<PublicPageRow>("campaign_pools").findOne({
      ...activeFilter(now), remaining: { $gt: 0 }, "data.slug": slug,
    }, {
      projection: { _id: 1, checkout: 1, "data.slug": 1, "data.title": 1, "data.headline": 1,
        "data.start": 1, "data.end": 1, "data.information": 1 },
      sort: { "checkout.priority": -1, _id: 1 },
    });
    if (!row || !isCurrent(row.data, now)) return null;
    return {
      slug: row.data.slug, title: row.data.title, headline: row.data.headline,
      start: row.data.start, end: row.data.end, information: row.data.information,
    };
  } catch {
    return null;
  }
});
