import { randomInt } from "node:crypto";
import { z } from "zod";

const amount = z.int().nonnegative();
export const schedule = z
  .strictObject({
    status: z.enum([
      "draft",
      "scheduled",
      "active",
      "paused",
      "ended",
      "archived",
    ]),
    start: z.iso.datetime(),
    end: z.iso.datetime(),
    stopped: z.boolean(),
  })
  .refine((c) => Date.parse(c.start) < Date.parse(c.end));

export function isLive(c: z.infer<typeof schedule>, now: Date) {
  return (
    !c.stopped &&
    (c.status === "scheduled" || c.status === "active") &&
    Date.parse(c.start) <= now.getTime() &&
    now.getTime() < Date.parse(c.end)
  );
}
const calendar = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tehran" });
export function businessDay(now: Date) {
  return calendar.format(now);
}

export const benefit = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("percent"),
    percent: z.int().min(1).max(100),
    cap: amount.positive(),
  }),
  z.strictObject({ type: z.literal("fixed"), value: amount.positive() }),
  z.strictObject({ type: z.literal("shipping"), cap: amount.positive() }),
]);
export function discount(
  raw: z.infer<typeof benefit>,
  eligibleSubtotal: number,
  shipping: number,
) {
  const b = benefit.parse(raw);
  amount.parse(eligibleSubtotal);
  amount.parse(shipping);
  if (b.type === "shipping") return Math.min(shipping, b.cap);
  if (b.type === "fixed") return Math.min(eligibleSubtotal, b.value);
  return Math.min(
    b.cap,
    Number((BigInt(eligibleSubtotal) * BigInt(b.percent)) / BigInt(100)),
  );
}

// Inputs must come from an authoritative ledger snapshot. Selection alone reserves nothing.
const candidate = z.strictObject({
  id: z.string().min(1),
  weight: z.int().positive().max(1000000),
  enabled: z.boolean(),
  eligible: z.boolean(),
  remaining: amount,
  dailyRemaining: amount,
  customerRemaining: amount,
  stockAvailable: z.boolean(),
  exposure: amount,
});
export function selectReward(
  pool: z.infer<typeof candidate>[],
  dailyBalance: number,
  totalBalance: number,
) {
  const balance = Math.min(
    amount.parse(dailyBalance),
    amount.parse(totalBalance),
  );
  const available = z
    .array(candidate)
    .max(1000)
    .parse(pool)
    .filter(
      (r) =>
        r.enabled &&
        r.eligible &&
        r.remaining &&
        r.dailyRemaining &&
        r.customerRemaining &&
        r.stockAvailable &&
        r.exposure <= balance,
    );
  if (!available.length) return null;
  let ticket = randomInt(available.reduce((sum, r) => sum + r.weight, 0));
  for (const item of available) {
    ticket -= item.weight;
    if (ticket < 0) return item.id;
  }
  throw new Error("Invalid reward weights");
}
