import { connectMongoose } from "@/lib/mongoose";
import { z } from "zod";
import { definition, type Definition } from "./definition";
import { validAppearanceAsset } from "./appearance-assets";

export const mutation = z.strictObject({
  operation: z.enum(["save", "publish", "pause"]),
  expected: z.int().nonnegative(),
  data: definition,
});
type Revision = {
  _id: string;
  slug: string;
  version: number;
  operation: z.infer<typeof mutation>["operation"];
  data: Definition;
  actor: string;
  created: Date;
  live: number | null;
};
async function revisions() {
  const db = await connectMongoose();
  return db.connection.db!.collection<Revision>("campaign_revisions");
}
export async function listVersions(slug: string | null, page: number) {
  const rows = await revisions();
  return slug
    ? rows
        .find({ slug }, { projection: { data: 0 } })
        .sort({ version: -1 })
        .skip(page * 20)
        .limit(20)
        .toArray()
    : rows
        .aggregate([
          { $sort: { slug: 1, version: -1 } },
          {
            $group: {
              _id: "$slug",
              version: { $first: "$version" },
              live: { $first: "$live" },
              title: { $first: "$data.title" },
            },
          },
          { $sort: { _id: 1 } },
          { $skip: page * 20 },
          { $limit: 20 },
        ])
        .toArray();
}
export async function readVersion(slug: string, version?: number) {
  const rows = await revisions();
  return version
    ? rows.findOne({ _id: slug + ":" + version })
    : rows.findOne({ slug }, { sort: { version: -1 } });
}
// Cache immutable content only. Always read the current pointer so pause is immediate.
const published = new Map<string, Definition>();
export async function liveVersion(slug: string) {
  const rows = await revisions();
  const head = await rows.findOne(
    { slug },
    { sort: { version: -1 }, projection: { live: 1 } },
  );
  if (!head?.live) return null;
  const id = slug + ":" + head.live;
  const cached = published.get(id);
  if (cached) return structuredClone(cached);
  const version = await readVersion(slug, head.live);
  if (version?.operation !== "publish") return null;
  const data = definition.parse(version.data);
  if (!publishable(data)) return null;
  if (published.size >= 64) published.delete(published.keys().next().value!);
  published.set(id, data);
  return structuredClone(data);
}
export function publishable(d: Definition) {
  // Only informational events can be published until authoritative checkout inputs exist.
  return !!(
    !d.prices.length &&
    d.freight === null &&
    d.start &&
    d.end &&
    d.groups.every(
      (g) =>
        !["random", "weighted", "choice"].includes(g.policy) &&
        !g.lock &&
        g.rules.every(
          (r) =>
            r.action === "message" &&
            !r.conditions.length &&
            !r.cost &&
            r.join === "all",
        ),
    )
  );
}
export async function appendVersion(
  raw: z.infer<typeof mutation>,
  actor: string,
) {
  const { operation, expected, data } = mutation.parse(raw);
  const { slug } = data;
  const previous = await readVersion(slug);
  if ((previous?.version ?? 0) !== expected) return null;
  if (
    operation === "publish" &&
    (!publishable(data) ||
      !previous ||
      JSON.stringify(previous.data) !== JSON.stringify(data))
  )
    throw Error("PUBLISH");
  if (operation === "publish" && data.appearance) {
    const mongo = await connectMongoose();
    if (!(await validAppearanceAsset(mongo.connection.db!, data.appearance))) throw Error("APPEARANCE");
  }
  if (operation === "pause" && !previous?.live) throw Error("PAUSE");
  const version = expected + 1;
  const row: Revision = {
    _id: slug + ":" + version,
    slug,
    actor,
    created: new Date(),
    version,
    operation,
    data: operation === "pause" ? previous!.data : data,
    live:
      operation === "publish"
        ? version
        : operation === "pause"
          ? null
          : (previous?.live ?? null),
  };
  try {
    await (
      await revisions()
    ).insertOne(row, { writeConcern: { w: "majority" } });
    return row;
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return null;
    throw e;
  }
}
