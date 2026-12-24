import { ObjectId, type Db } from "mongodb";
import type { Targeting } from "./targeting";

export async function validateTargetReferences(db: Db, target?: Targeting) {
  if (!target) return true;
  const { accounts, categories, skus } = target;
  const [users, cats, variants] = await Promise.all([
    accounts.length ? db.collection("users").countDocuments({
      _id: { $in: accounts.map(id => new ObjectId(id)) }, roles: "customer",
    }, { maxTimeMS: 3000 }) : accounts.length,
    categories.length ? db.collection("categories").countDocuments({
      _id: { $in: categories.map(id => new ObjectId(id)) }, isActive: true,
    }, { maxTimeMS: 3000 }) : categories.length,
    skus.length ? db.collection("products").aggregate<{ _id: string; count: number }>([
      { $match: { status: "active", "variants.sku": { $in: skus } } },
      { $unwind: "$variants" },
      { $match: { "variants.sku": { $in: skus }, "variants.active": true } },
      { $group: { _id: "$variants.sku", count: { $sum: 1 } } },
    ], { maxTimeMS: 3000 }).toArray() : [],
  ]);
  return users === accounts.length && cats === categories.length &&
    variants.length === skus.length && variants.every(v => v.count === 1);
}
