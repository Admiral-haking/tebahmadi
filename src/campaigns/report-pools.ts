import type { Db } from "mongodb";

export async function reportPoolIds(db: Db, slug: string) {
  const rows = await db.collection("campaign_pools").find({ "data.slug": slug, checkout: { $exists: true } },
    { projection: { _id: 1 }, maxTimeMS: 4000 }).sort({ version: -1 }).limit(1001).toArray();
  if (rows.length > 1000) throw Error("REPORT_TOO_LARGE");
  return rows.map(row => String(row._id));
}
