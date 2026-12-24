import { ObjectId, type Db } from "mongodb";
import { policyForInvoice, readRefundPolicy } from "@/payments/refundPolicy";
import { INVENTORY_QUANTITY_SCALE } from "@/lib/inventory-state";
import type { RefundPart } from "./refundAllocation";

type Line = {
  lineTotal: number; priceModel: string; qty?: number; requestedQty?: number;
  requestedUnit?: string; unitOfMeasure?: string; receivedQty?: number; giftRule?: string;
  variantId?: ObjectId | string; sku?: string;
};
type PricedLine = Pick<Line, "lineTotal" | "giftRule" | "variantId" | "sku">;
type PricingInvoice = { lines: PricedLine[]; grandTotal: number; shippingTotal: number;
  campaignSnapshot?: { pool: string; items?: { original: number; saving: number; variant?: string; sku?: string }[] };
};
type Invoice = PricingInvoice & { _id: ObjectId; lines: Line[];
  zibalRefundLock?: string; refundPolicySnapshot?: unknown };
const review = (): never => { throw Error("REFUND_REVIEW"); };
function units(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value) || value < 0) return review();
  const scaled = Math.round(value * INVENTORY_QUANTITY_SCALE);
  if (!Number.isSafeInteger(scaled) || Math.abs(scaled / INVENTORY_QUANTITY_SCALE - value) > 1e-8) return review();
  return BigInt(scaled);
}
function money(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) return review();
  return BigInt(value);
}
// Apply recorded product savings first, then allocate remaining order discounts
// by paid line value. Largest remainders keep integer Toman totals exact.
export function paidMerchandiseLineAmounts(invoice: PricingInvoice): number[] {
  const net = money(invoice.grandTotal) - money(invoice.shippingTotal);
  const gross = invoice.lines.map(line => money(line.lineTotal));
  const items = invoice.campaignSnapshot?.items;
  if (invoice.campaignSnapshot && !Array.isArray(items)) return review();
  if (items && items.length !== invoice.lines.filter(line => !line.giftRule).length) return review();
  let itemIndex = 0;
  const weights = gross.map((value, index) => {
    const line = invoice.lines[index];
    if (line.giftRule && value !== BigInt(0)) return review();
    if (!items || line.giftRule) return value;
    const item = items[itemIndex++];
    if (!item || money(item.original) !== value ||
        (item.variant !== undefined && line.variantId !== undefined && item.variant !== String(line.variantId)) ||
        (item.sku !== undefined && line.sku !== undefined && item.sku !== line.sku)) return review();
    const saving = money(item.saving);
    if (saving > value) return review();
    return value - saving;
  });
  const total = weights.reduce((a, b) => a + b, BigInt(0));
  if (net < BigInt(0) || net > total) return review();
  const shares = weights.map((value, index) => ({
    index, amount: total ? net * value / total : BigInt(0), remainder: total ? net * value % total : BigInt(0),
  }));
  let rest = net - shares.reduce((a, b) => a + b.amount, BigInt(0));
  for (const share of [...shares].sort((a, b) => a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1)) {
    if (!rest) break;
    share.amount++; rest--;
  }
  return shares.map(share => Number(share.amount));
}

export function weightedRefundQuote(invoice: Invoice, allocated: Record<string, number>, refunded: number) {
  const amounts = paidMerchandiseLineAmounts(invoice);
  for (const [key, value] of Object.entries(allocated)) {
    if (key === "shipping") {
      if (money(value) > money(invoice.shippingTotal)) return review();
    } else if (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= invoice.lines.length) return review();
  }
  if (money(refunded) > money(invoice.grandTotal) ||
      Object.values(allocated).reduce((a, b) => a + money(b), BigInt(0)) !== money(refunded)) return review();
  const lines = amounts.map((value, index) => {
    const amount = money(value);
    const line = invoice.lines[index];
    const prior = money(allocated[index] ?? 0);
    if (prior > amount || !["fixed", "per_unit"].includes(line.priceModel) ||
        (line.giftRule && line.lineTotal !== 0)) return review();
    const ordered = units(line.priceModel === "fixed" ? line.qty : line.requestedQty);
    const received = units(line.receivedQty ?? 0);
    if (!ordered || received > ordered || (line.priceModel === "fixed" &&
        (ordered % BigInt(INVENTORY_QUANTITY_SCALE) || received % BigInt(INVENTORY_QUANTITY_SCALE)))) return review();
    const eligible = amount * received / ordered;
    return { index, received: line.receivedQty ?? 0, unit: line.requestedUnit ?? line.unitOfMeasure,
      amount: Number(eligible > prior ? eligible - prior : BigInt(0)), gift: Boolean(line.giftRule) };
  });
  return { lines, amount: lines.reduce((sum, line) => sum + line.amount, 0) };
}
// Enforced only for orders that explicitly opted into received-value limits.
export function assertReceivedRefund(invoice: Invoice, allocated: Record<string, number>, refunded: number,
  parts: RefundPart[] | undefined, amount: number) {
  const quote = weightedRefundQuote(invoice, allocated, refunded);
  const reject = (): never => { throw Error("REFUND_RECEIPT_REQUIRED"); };
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > invoice.grandTotal - refunded) return reject();
  if (!parts) {
    const paid = paidMerchandiseLineAmounts(invoice);
    if (amount !== invoice.grandTotal - refunded ||
        quote.lines.some(line => line.amount !== paid[line.index] - (allocated[line.index] ?? 0))) return reject();
    return;
  }
  let sum = 0;
  const seen = new Set<number | "shipping">();
  for (const part of parts) {
    if (seen.has(part.line) || !Number.isSafeInteger(part.amount) || part.amount <= 0) return reject();
    seen.add(part.line);
    if (part.line !== "shipping" &&
        (!Number.isSafeInteger(part.line) || !quote.lines[part.line] || part.amount > quote.lines[part.line].amount))
      return reject();
    sum += part.amount;
  }
  if (!Number.isSafeInteger(sum) || sum !== amount) return reject();
}

export async function readWeightedRefundQuote(db: Db, invoiceId: string, pool?: string) {
  if (!/^[a-f0-9]{24}$/.test(invoiceId)) return review();
  const id = new ObjectId(invoiceId);
  const invoice = await db.collection<Invoice>("invoices").findOne({
    _id: id, status: "paid", ...(pool ? { "campaignSnapshot.pool": pool } : { campaignSnapshot: { $exists: false } }),
  });
  if (!invoice || invoice.zibalRefundLock) return review();
  const current = invoice.refundPolicySnapshot == null ? await readRefundPolicy(db) : undefined;
  if (policyForInvoice(invoice.refundPolicySnapshot, current).method === "manual")
    throw Error("REFUND_POLICY_MANUAL");
  if (pool) {
    const entry = await db.collection<{ pool: string; order: string; status: string;
      allocated?: Record<string, number>; refunded?: number }>("campaign_ledger")
      .findOne({ pool, order: invoiceId, status: "redeemed" });
    if (!entry) return review();
    return weightedRefundQuote(invoice, entry.allocated ?? {}, entry.refunded ?? 0);
  }
  const rows = await db.collection<{ amount: number; meta?: { zibal?: { parts?: { line: number | "shipping"; amount: number }[] } } }>("refunds")
    .find({ invoiceId: id, status: { $in: ["requested", "completed", "recorded"] } },
      { projection: { amount: 1, "meta.zibal.parts": 1 } }).limit(501).toArray();
  if (rows.length > 500) return review();
  const allocated: Record<string, number> = {};
  let refunded = 0;
  for (const row of rows) {
    refunded += row.amount;
    for (const part of row.meta?.zibal?.parts ?? []) allocated[part.line] = (allocated[part.line] ?? 0) + part.amount;
  }
  return weightedRefundQuote(invoice, allocated, refunded);
}
