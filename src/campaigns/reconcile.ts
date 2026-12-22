import type { TelegramInvoiceRow } from "@/telegram/journal-types";
import {allocateRefund,type RefundPart} from "./refundAllocation";
import { ObjectId, type MongoClient } from "mongodb";
import { settle, type Entry } from "./ledger";
import { reservationParts, type ReservationSnapshot } from "./stacking";
import { paidMerchandiseLineAmounts } from "./weighted-refund";

// The invoice and the gateway transaction are durable evidence. The sweep
// retries after a crash between payment commit and campaign settlement.
export async function reconcileOrder(
  client: MongoClient,
  pool: string,
  order: string,
) {
  const db = client.db();
  if (!ObjectId.isValid(order)) return "review";
  const invoiceId = new ObjectId(order);
  const invoice = await db.collection("invoices").findOne(
    { _id: invoiceId }, { projection: { status: 1, grandTotal: 1, userId: 1, campaignSnapshot: 1 } });
  if (!invoice?.campaignSnapshot) return "review";
  const parts = reservationParts(invoice.campaignSnapshot as ReservationSnapshot);
  if (!parts.some(part => part.pool === pool)) return "review";
  const rows = await db.collection<Entry>("campaign_ledger")
    .find({ pool: { $in: parts.map(part => part.pool) }, order }).toArray();
  const groupedCount = await db.collection<Entry>("campaign_ledger").countDocuments({ order, primaryPool: invoice.campaignSnapshot.pool });
  const entry = rows.find(row => row.pool === invoice.campaignSnapshot.pool);
  if (!entry || rows.length !== parts.length ||
      (invoice.campaignSnapshot.components && groupedCount !== parts.length) || rows.some(row =>
      row.account !== String(invoice.userId) || row.quote.payable !== invoice.grandTotal ||
      row.version !== parts.find(part => part.pool === row.pool)?.version ||
      (invoice.campaignSnapshot.components ? row.primaryPool !== entry.pool : Boolean(row.primaryPool)))) return "review";
  const payments = await db
    .collection("payment_transactions")
    .find(
      { invoiceId },
      {
        projection: {
          status: 1,
          amount: 1,
          userId: 1,
          gateway: 1,
          "verifyPayload.cancel": 1,
        },
      },
    )
    .limit(21)
    .toArray();
  if (payments.length > 20) return "review";
  const cancellation = payments.find(
    (p) =>
      String(p._id) === entry.receipt &&
      p.gateway === "snapppay" &&
      p.status === "canceled" &&
      p.verifyPayload?.cancel &&
      p.amount === invoice.grandTotal &&
      String(p.userId) === entry.account,
  );
  if (
    invoice.status === "canceled" &&
    entry.status === "redeemed" &&
    cancellation &&
    !payments.some((p) => p.status === "paid" || p.status === "verified")
  ) {
    await recordRefund(
      client,
      pool,
      order,
      "snapppay_" + entry.receipt,
      invoice.grandTotal,
      "system_snapppay",
    );
    return "refunded";
  }
  const paid = payments.filter((p) => p.status === "paid");
  if (
    invoice.status === "paid" &&
    paid.length === 1 &&
    paid[0].amount === invoice.grandTotal &&
    String(paid[0].userId) === entry.account
  ) {
    await settle(client, entry.pool, order, { receipt: String(paid[0]._id) });
    return "redeemed";
  }
  if (
    invoice.status === "canceled" &&
    payments.every((p) => ["failed", "canceled"].includes(p.status))
  ) {
    await settle(client, entry.pool, order, { release: true });
    return "released";
  }
  return "review";
}
export async function sweepReservations(client: MongoClient) {
  const entries = client
    .db()
    .collection<Entry & { checked?: Date }>("campaign_ledger");
  const pending = await entries
    .find({ status: "reserved", "quote.active": true })
    .sort({ checked: 1, expires: 1 })
    .limit(30)
    .toArray();
  for (const row of pending) {
    if (!ObjectId.isValid(row.order)) continue;
    try {
      await reconcileOrder(client, row.pool, row.order);
    } catch {
      console.warn("Campaign settlement pending review");
    } finally {
      await entries.updateOne(
        { _id: row._id, status: "reserved" },
        { $set: { checked: new Date() } },
      );
    }
  }
}

// An adjustment records an externally verified refund. It never issues one.
// Cumulative rounding avoids losing Toman when one refund arrives in pieces.
export async function recordRefund(
  client: MongoClient,
  pool: string,
  order: string,
  reference: string,
  amount: number,
  actor: string,
  returnAll = false,
  parts?: RefundPart[],
  gatewayRefundId?: string,
) {
  if (
    !ObjectId.isValid(order) ||
    !/^[a-zA-Z0-9_-]{1,100}$/.test(reference) ||
    !Number.isSafeInteger(amount) ||
    amount <= 0
  )
    throw Error("INVALID_ADJUSTMENT");
  const db = client.db();
  const adjustments = db.collection<{
    _id: string;
    order: string;
    pool: string;
    amount: number;
    restored: number;
    actor: string;
    returnAll?: boolean;
    parts?: RefundPart[];
    created: Date;
  }>("campaign_adjustments");
  return client.withSession((s) =>
    s.withTransaction(
      async () => {
        const options = { session: s };
        const prior = await adjustments.findOne({ _id: reference }, options);
        if (prior) {
          if (
            Boolean(prior.returnAll) !== returnAll ||
            JSON.stringify(prior.parts)!==JSON.stringify(parts) ||
            prior.amount !== amount ||
            prior.order !== order ||
            prior.pool !== pool
          )
            throw Error("REFERENCE_CONFLICT");
          return prior;
        }
        const entries = db.collection<Entry & { allocated?: Record<string, number> }>("campaign_ledger");
        const invoice = await db.collection("invoices").findOne({
          _id: new ObjectId(order), "campaignSnapshot.pool": pool,
          status: { $in: ["paid", "refunded", "canceled"] },
        }, options);
        if (!invoice?.campaignSnapshot) throw Error("REVIEW");
        const partsOfOrder = reservationParts(invoice.campaignSnapshot as ReservationSnapshot);
        const rows = await entries.find({ pool: { $in: partsOfOrder.map(part => part.pool) }, order,
          status: "redeemed" }, options).toArray();
        const row = rows.find(item => item.pool === pool);
        if (!row || rows.length !== partsOfOrder.length || rows.some(item =>
          (item.cancellationPending && actor !== "system_snapppay") ||
          item.account !== String(invoice.userId) || item.quote.payable !== invoice.grandTotal ||
          item.version !== partsOfOrder.find(part => part.pool === item.pool)?.version ||
          (item.paymentReceipt ?? item.receipt) !== (row.paymentReceipt ?? row.receipt) ||
          (item.refunded ?? 0) !== (row.refunded ?? 0) || !item.receipt) ||
          row.version !== invoice.campaignSnapshot.version) throw Error("REVIEW");
        const lock = invoice.zibalRefundLock;
        if ((lock && lock !== gatewayRefundId) || (gatewayRefundId && lock !== gatewayRefundId))
          throw Error("REFUND_PENDING");
        const touched = await db.collection("invoices").updateOne(
          { _id: invoice._id, ...(gatewayRefundId ? { zibalRefundLock: gatewayRefundId } : { zibalRefundLock: { $exists: false } }) },
          { $inc: { zibalRefundRevision: 1 } }, options,
        );
        if (!touched.matchedCount) throw Error("REFUND_PENDING");
        if (parts) {
          const attributed = Object.values(row.allocated ?? {}).reduce((sum, value) => sum + value, 0);
          if (!Number.isSafeInteger(attributed) || attributed !== (row.refunded ?? 0))
            throw Error("REFUND_REVIEW");
        }
        const allocated = parts ? allocateRefund(parts, amount,
          paidMerchandiseLineAmounts({
            lines: invoice.lines, grandTotal: invoice.grandTotal,
            shippingTotal: invoice.shippingTotal ?? 0, campaignSnapshot: invoice.campaignSnapshot,
          }).map(lineTotal => ({ lineTotal })),
          invoice.shippingTotal ?? 0, row.allocated) : undefined;
        const paid = row.quote.payable;
        const refunded = (row.refunded ?? 0) + amount;
        if (refunded > paid || !Number.isSafeInteger(refunded))
          throw Error("OVER_REFUND");
        if (returnAll) {
          if (
            refunded !== paid ||
            invoice.status !== "paid" ||
            !hasCompleteWarehouseReceipt(
              invoice as { lines?: Parameters<typeof hasCompleteWarehouseReceipt>[0]["lines"] },
            )
          )
            throw Error("REVIEW");
          const { updateInvoiceStatus } =
            await import("@/orders/services/invoiceService");
          const result = await updateInvoiceStatus(order, "refunded", s, gatewayRefundId);
          if (!result.ok) throw Error("REVIEW");
        }
        const pools = db.collection<import("./checkout").Pool>("campaign_pools");
        let restored = 0;
        for (const item of rows) {
          const p = await pools.findOne({ _id: item.pool, version: item.version }, options);
          const policy = p?.checkout?.refund;
          if (!p || !policy) throw Error("REVIEW");
          const total = policy === "proportional"
            ? Number((BigInt(item.quote.cost) * BigInt(refunded)) / BigInt(paid))
            : policy === "full" && refunded === paid ? item.quote.cost : 0;
          const delta = total - (item.restored ?? 0);
          if (delta < 0 || delta > p.consumed) throw Error("REVIEW");
          restored += delta;
          const updated = await pools.updateOne({ _id: item.pool, consumed: { $gte: delta } },
            { $inc: { consumed: -delta, remaining: delta } }, options);
          if (!updated.matchedCount) throw Error("REVIEW");
          await entries.updateOne({ _id: item._id }, {
            $set: { refunded, restored: total, ...(allocated && { allocated }) },
            $unset: { cancellationPending: "" },
          }, options);
        }
        if(!returnAll) {
          await db.collection<TelegramInvoiceRow>("invoices").updateOne({_id:invoice._id}, {
            $set:{updatedAt:new Date()},
            $push:{telegramEvents:{$each:[{id:"refund:"+reference,kind:"refunded",at:new Date(),amount}]}},
          }, options);
        }
        const adjustment = {
          _id: reference,
          pool,
          order,
          amount,
          restored,
          actor,
          returnAll,
          ...(parts && {parts}),
          created: new Date(),
        };
        await adjustments.insertOne(adjustment, options);
        return adjustment;
      },
      { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } },
    ),
  );
}

export function hasCompleteWarehouseReceipt(invoice: {
  lines?: Array<{
    priceModel?: string;
    qty?: number;
    requestedQty?: number;
    receivedQty?: number;
  }>;
}) {
  return (
    Array.isArray(invoice.lines) &&
    invoice.lines.length > 0 &&
    invoice.lines.every((line) => {
      const ordered =
        line.priceModel === "fixed" ? line.qty : line.requestedQty;
      return (
        typeof ordered === "number" &&
        Number.isFinite(ordered) &&
        ordered >= 0 &&
        (line.receivedQty ?? 0) === ordered
      );
    })
  );
}

// Initiation is time-bound. A callback for an already initiated payment must
// still be verified, even if the campaign has since stopped.
export async function assertPayableReservation(
  client: MongoClient,
  pool: string,
  order: string,
  account: string,
  amount: number,
  version: number,
) {
  const db = client.db();
  if (process.env.CAMPAIGN_CHECKOUT !== "1" || !ObjectId.isValid(order)) throw Error("CAMPAIGN_CHANGED");
  const invoice = await db.collection("invoices").findOne({ _id: new ObjectId(order) },
    { projection: { campaignSnapshot: 1 } });
  if (!invoice?.campaignSnapshot || invoice.campaignSnapshot.pool !== pool ||
      invoice.campaignSnapshot.version !== version || invoice.campaignSnapshot.payable !== amount)
    throw Error("CAMPAIGN_CHANGED");
  const parts = reservationParts(invoice.campaignSnapshot as ReservationSnapshot);
  const entries = await db.collection<Entry>("campaign_ledger").find({
    pool: { $in: parts.map(part => part.pool) }, order, account, status: "reserved",
    "quote.payable": amount, expires: { $gt: new Date() },
  }).toArray();
  const active = await db.collection<import("./checkout").Pool>("campaign_pools").find({
    _id: { $in: parts.map(part => part.pool) }, enabled: true,
  }, { projection: { version: 1 } }).toArray();
  if (entries.length !== parts.length || active.length !== parts.length ||
      entries.some(row => invoice.campaignSnapshot.components ? row.primaryPool !== pool : Boolean(row.primaryPool)) ||
      parts.some(part => !entries.some(row => row.pool === part.pool && row.version === part.version) ||
        !active.some(row => row._id === part.pool && row.version === part.version)))
    throw Error("CAMPAIGN_CHANGED");
}
