import { ObjectId, type MongoClient } from "mongodb";
import { randomUUID } from "node:crypto";
import { InvoiceModel } from "@/orders/models/Invoice";
import { adjustInventoryForInvoice } from "@/orders/services/invoiceService";
import { syncServiceStock, type SyncStockProps } from "@/sync/service-stock";
import { INVENTORY_QUANTITY_SCALE, roundInventoryQuantity } from "@/lib/inventory-state";

// Targets are cumulative quantities in the original invoice unit.
async function receiveInvoiceLine(client: MongoClient, order: string, index: number,
  target: number, actor: string, pool?: string) {
  if (!ObjectId.isValid(order) || !Number.isSafeInteger(index) || index < 0 ||
      !Number.isFinite(target) || target <= 0) throw Error("INVALID_RETURN");
  const normalized = roundInventoryQuantity(target);
  if (!Number.isSafeInteger(Math.round(target * INVENTORY_QUANTITY_SCALE)) ||
      normalized <= 0 || Math.abs(normalized - target) > 1e-8) throw Error("INVALID_RETURN");
  target = normalized;
  const payload = await client.withSession(session => session.withTransaction(async () => {
    const invoice = await InvoiceModel.findOne({
      _id: order, status: { $in: ["paid", "refunded"] },
      ...(pool ? { "campaignSnapshot.pool": pool } : { campaignSnapshot: { $exists: false } }),
    }).session(session);
    if (!invoice) throw Error("REVIEW");
    // Older refunded invoices may already have restored stock.
    if (invoice.status === "refunded" && !invoice.refundStockManagedSeparately) throw Error("REVIEW");
    if (pool) {
      const entry = await client.db().collection("campaign_ledger").findOne({
        order, pool, status: "redeemed", cancellationPending: { $exists: false },
      }, { session });
      if (!entry || entry.account !== String(invoice.userId) || entry.version !== invoice.campaignSnapshot.version)
        throw Error("REVIEW");
    } else {
      const payment = await client.db().collection("payment_transactions").findOne({
        invoiceId: invoice._id, userId: invoice.userId, status: "paid", amount: invoice.grandTotal,
      }, { session });
      if (!payment) throw Error("REVIEW");
      if (invoice.status === "refunded") {
        // Older status transitions may already have restored all stock.
        const completed = await client.db().collection("refunds").aggregate<{ total: number }>([
          { $match: { invoiceId: invoice._id, gateway: "zibal", status: "completed", "meta.zibal.phase": "completed" } },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ], { session }).toArray();
        if (completed[0]?.total !== invoice.grandTotal) throw Error("REVIEW");
      }
    }
    const line = invoice.lines[index];
    const previous = line?.receivedQty ?? 0;
    const ordered = line?.priceModel === "fixed" ? line.qty : line?.requestedQty;
    if (!line || !["fixed", "per_unit"].includes(line.priceModel) ||
        (line.priceModel === "fixed" && !Number.isSafeInteger(target)) ||
        typeof ordered !== "number" || !Number.isFinite(ordered) ||
        !Number.isFinite(previous) || previous < 0 || target > ordered || target < previous) throw Error("INVALID_RETURN");
    const stock: SyncStockProps = [];
    if (target === previous) return stock;
    const copy = invoice.toObject();
    copy.lines = copy.lines.filter((_, i) => i === index) as typeof copy.lines;
    copy.lines[0].receivedQty = previous;
    if (line.priceModel === "fixed") copy.lines[0].qty = target;
    else copy.lines[0].requestedQty = target;
    await adjustInventoryForInvoice(copy, "restore", session, stock);
    line.receivedQty = target;
    await invoice.save({ session });
    await InvoiceModel.updateOne({ _id: invoice._id }, {
      $push: { telegramEvents: { id: randomUUID(), kind: "return_received", at: new Date() } },
    }, { session });
    await client.db().collection(pool ? "campaign_returns" : "invoice_returns").insertOne({
      order, ...(pool ? { pool } : {}), index, sku: line.sku, giftRule: line.giftRule,
      previous, target, actor, created: new Date(),
    }, { session });
    return stock;
  }, { writeConcern: { w: "majority" }, readConcern: { level: "snapshot" } }));
  if (payload?.length) await syncServiceStock(payload).catch(() => console.warn("Return stock sync requires review"));
  return { index, target };
}

export function receiveLine(client: MongoClient, pool: string, order: string,
  index: number, target: number, actor: string) {
  if (!pool) throw Error("REVIEW");
  return receiveInvoiceLine(client, order, index, target, actor, pool);
}

export function receiveRegularLine(client: MongoClient, order: string,
  index: number, target: number, actor: string) {
  return receiveInvoiceLine(client, order, index, target, actor);
}
