import { createHash, randomBytes } from "node:crypto";
import type { ClientSession, Db } from "mongodb";

type Reading = {
  _id: string;
  pool: string;
  poem: number;
  createdAt: Date;
  expiresAt: Date;
  claimedBy?: string;
};
const collection = (db: Db) => db.collection<Reading>("campaign_fortune_readings");
const validAccount = (account: string) => /^[a-f0-9]{24}$/.test(account);
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export async function provisionFortuneGateIndexes(db: Db) {
  const readings = collection(db);
  await readings.createIndex({ pool: 1, claimedBy: 1 }, {
    name: "fortune_account_once", unique: true,
    partialFilterExpression: { claimedBy: { $type: "string" } },
  });
  await readings.createIndex({ expiresAt: 1 }, { name: "fortune_reading_expiry", expireAfterSeconds: 0 });
}

export async function hasFortuneGateIndexes(db: Db) {
  const indexes = await collection(db).listIndexes().toArray().catch((error: { code?: number }) => {
    if (error.code === 26) return [];
    throw error;
  });
  return indexes.some(i => i.name === "fortune_account_once" && i.unique &&
    i.key.pool === 1 && i.key.claimedBy === 1 &&
    i.partialFilterExpression?.claimedBy?.$type === "string") &&
    indexes.some(i => i.name === "fortune_reading_expiry" && i.key.expiresAt === 1 && i.expireAfterSeconds === 0);
}

export async function issueFortuneReading(db: Db, pool: string, poem: number, expiresAt: Date, now = new Date()) {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(pool) || !Number.isSafeInteger(poem) || poem < 1 ||
      !Number.isFinite(+expiresAt) || +expiresAt <= +now) throw Error("INVALID_READING");
  const token = randomBytes(32).toString("base64url");
  await collection(db).insertOne({ _id: digest(token), pool, poem, createdAt: now, expiresAt });
  return token;
}

// The token proves a server-issued reading. Only the authenticated account can bind it.
// The unique index allows one binding per account and immutable campaign version.
export async function claimFortune(db: Db, token: string, account: string, now = new Date(), expectedPool?: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || !validAccount(account) || !await hasFortuneGateIndexes(db)) return false;
  const readings = collection(db);
  const id = digest(token);
  const reading = await readings.findOne({ _id: id, expiresAt: { $gt: now } });
  if (!reading || (expectedPool && reading.pool !== expectedPool) ||
      (reading.claimedBy && reading.claimedBy !== account)) return false;
  const pool = await db.collection("campaign_pools").findOne({
    _id: reading.pool as never, enabled: true, "data.slug": "yalda", "data.requireFortune": true,
  }, { projection: { data: 1, checkout: 1 } });
  if (!pool?.checkout || !(Date.parse(pool.data?.start) <= +now && +now < Date.parse(pool.data?.end))) return false;
  try {
    return Boolean(await readings.findOneAndUpdate({
      _id: id, pool: reading.pool, expiresAt: { $gt: now },
      $or: [{ claimedBy: { $exists: false } }, { claimedBy: account }],
    }, { $set: { claimedBy: account } }, { returnDocument: "after" }));
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    // A unique pool/account conflict means another reading won for this account.
    // It must not make this different, still-unclaimed token appear claimed.
    return Boolean(await readings.findOne({ _id: id, pool: reading.pool, claimedBy: account, expiresAt: { $gt: now } }));
  }
}

export async function fortuneClaims(db: Db, pools: string[], account: string, now = new Date(), session?: ClientSession) {
  if (!pools.length || !validAccount(account)) return new Set<string>();
  const rows = await collection(db).find({
    pool: { $in: pools }, claimedBy: account, expiresAt: { $gt: now },
  }, { session, projection: { pool: 1 } }).toArray();
  return new Set(rows.map(row => row.pool));
}
