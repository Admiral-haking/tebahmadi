import { connectMongoose } from '@/lib/mongoose';
import mongoose from 'mongoose';
import { InvoiceModel } from '@/orders/models/Invoice';
import { updateInvoiceProgress, attachDeliveredTapinTracking } from '@/orders/services/invoiceService';
import { shipmentNeedsReconciliation, tapinSyncSelection } from './reconciliation-policy';
import { tapinStalledQuery } from './stalled';
import { logErrorLater } from '@/observability/error-log';
import { getTapinOrderStatuses } from './orders';
import { tapinOperationalStatus } from './operational-status';
import { persistTapinStatus, recordTapinSyncFailure } from './persist-status';
import { acquireTapinSyncLease, finishTapinSyncLease, renewTapinSyncLease } from './sync-health';
import {
  tapinStatusAdvancesToShipment,
  tapinStatusMeansDelivered,
} from './statuses';

const SYNC_INTERVAL_MS = 5 * 60_000;
const SYNC_BATCH_SIZE = 50;
const MAX_SYNC_BACKOFF_MS = 6 * 60 * 60_000;
const state = globalThis as typeof globalThis & {
  __tapinSyncLastRun?: number;
  __tapinSyncRunning?: boolean;
  __tapinSyncLastResult?: {
    checked: number;
    updated: number;
    failed: number;
    at: string;
    error?: string;
  };
};

export function getTapinSyncHealth() {
  return {
    enabled: isTapinSyncEnabled(),
    running: Boolean(state.__tapinSyncRunning),
    lastRunAt: state.__tapinSyncLastRun ? new Date(state.__tapinSyncLastRun).toISOString() : null,
    lastResult: state.__tapinSyncLastResult ?? null,
  };
}

export function isTapinSyncEnabled(): boolean {
  return Boolean(
    (process.env.TAPIN_WEBSERVICE_TOKEN?.trim() || process.env.TAPIN_TOKEN?.trim()) &&
    process.env.TAPIN_SHOP_ID?.trim() &&
    process.env.TAPIN_AUTO_SYNC !== '0',
  );
}

export function tapinSyncBackoffMs(failureCount = 0) {
  if (failureCount <= 0) return 0;
  return Math.min(SYNC_INTERVAL_MS * 2 ** Math.min(failureCount - 1, 8), MAX_SYNC_BACKOFF_MS);
}

export function isTapinSyncCandidateDue(
  shipment: { syncFailureCount?: number; syncLastErrorAt?: Date | string | null },
  now = Date.now(),
) {
  if (!shipment.syncLastErrorAt) return true;
  const failedAt = new Date(shipment.syncLastErrorAt).getTime();
  return (
    !Number.isFinite(failedAt) || now - failedAt >= tapinSyncBackoffMs(shipment.syncFailureCount)
  );
}

function chunks<T>(items: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );
}

export async function advanceTapinInvoiceProgress(invoiceId: string) {
  const invoice = await InvoiceModel.findById(invoiceId).select('status progress tapinShipment').lean();
  if (!invoice || invoice.status !== 'paid' || !invoice.tapinShipment) return;
  // Financial status can arrive after a postal event. Only use persisted
  // operational evidence, never the barcode or a financial status alone.
  const shipment = invoice.tapinShipment;
  const operational = tapinOperationalStatus(shipment.status, shipment.statusHistory ?? []);
  if (operational === null || !tapinStatusAdvancesToShipment(operational)) return;
  const code = shipment.barcode?.trim();
  let current = invoice.progress?.current;
  if(current==='order-finished'&&code) {
    await attachDeliveredTapinTracking(invoiceId,code);
    return;
  }
  if (!current) {
    const initialized = await updateInvoiceProgress(invoiceId, 'in-progress', { source: 'tapin' });
    if (initialized.ok) current = 'in-progress';
  }

  if (current === 'in-progress') {
    const shipped = await updateInvoiceProgress(invoiceId, 'packaged-posted', { trackingCode: code, source: 'tapin' });
    if (shipped.ok) current = 'packaged-posted';
  } else if (current === 'packaged-posted' && code && code !== invoice.progress?.packagedPostedTrackingNumber) {
    await updateInvoiceProgress(invoiceId, 'packaged-posted', { trackingCode: code, source: 'tapin' });
  }

  if (tapinStatusMeansDelivered(operational) && current === 'packaged-posted') {
    await updateInvoiceProgress(invoiceId, 'order-finished', { source: 'tapin' });
  }
}

export async function runTapinStatusSync(options: { forceRetryFailures?: boolean } = {}): Promise<{
  checked: number;
  updated: number;
  failed: number;
  skipped?: 'disabled' | 'busy';
}> {
  if (!isTapinSyncEnabled()) return { checked: 0, updated: 0, failed: 0, skipped: 'disabled' };
  if (state.__tapinSyncRunning) return { checked: 0, updated: 0, failed: 0, skipped: 'busy' };
  state.__tapinSyncRunning = true;
  let selectedIds: string[] = [];
  let lease: string | null = null;
  let outcome: { checked: number; updated: number; failed: number } = { checked: 0, updated: 0, failed: 0 };
  let failure: string | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let leaseLost = false;
  try {
    await connectMongoose();
    lease = await acquireTapinSyncLease();
    if (!lease) return { ...outcome, skipped: 'busy' };
    const owner = lease;
    heartbeat = setInterval(() => {
      void renewTapinSyncLease(owner).then(ok => { if (!ok) leaseLost = true; }).catch(() => { leaseLost = true; });
    }, 30_000);
    heartbeat.unref?.();
    const dueInvoices = [];
    const requests=await mongoose.connection.db!.collection('telegram_requests')
      .find({state:'pending',orderId:{$exists:true}},{projection:{orderId:1}}).sort({createdAt:1}).limit(200).toArray();
    const priority=requests.map(r=>r.orderId).filter(Boolean);
    const selection=tapinSyncSelection();
    const filters=[
      ...(priority.length?[{filter:{...selection,_id:{$in:priority}},limit:50}]:[]),
      {filter:{$and:[selection,tapinStalledQuery()]},limit:100},
      {filter:selection,limit:200},
    ];
    const seen=new Set<string>();
    for(const {filter,limit} of filters) {
      let selected=0;
      const cursor=InvoiceModel.find(filter as import("mongoose").QueryFilter<Record<string,unknown>>)
        .select('_id status progress tapinShipment telegramEvents')
        .sort({ 'tapinShipment.syncedAt': 1, _id: 1 }).lean().cursor();
      try {
        for await(const invoice of cursor) {
          if(seen.has(String(invoice._id)))continue;
          seen.add(String(invoice._id));
          if(shipmentNeedsReconciliation(invoice as Parameters<typeof shipmentNeedsReconciliation>[0])&&
            (options.forceRetryFailures||isTapinSyncCandidateDue(invoice.tapinShipment??{}))) {dueInvoices.push(invoice);selected++;}
          if(selected>=limit)break;
          if(dueInvoices.length>=200)break;
        }
      } finally {await cursor.close();}
      if(dueInvoices.length>=200)break;
    }
    selectedIds = dueInvoices.map((invoice) => String(invoice._id));
    if (!dueInvoices.length) return { checked: 0, updated: 0, failed: 0 };

    let updated = 0;
    let failed = 0;
    // A report must use the shop owning the shipment, including when multiple
    // Tapin shops are configured in the same store.
    const byShop = new Map<string, typeof dueInvoices>();
    for (const invoice of dueInvoices) {
      const shop = invoice.tapinShipment?.shopId ?? '';
      const group = byShop.get(shop) ?? [];
      group.push(invoice);
      byShop.set(shop, group);
    }
    for (const batch of [...byShop.values()].flatMap(group => chunks(group, SYNC_BATCH_SIZE))) {
      if (leaseLost || !await renewTapinSyncLease(lease)) throw new Error('مجوز اجرای همگام‌سازی منقضی شد.');
      let byOrderId = new Map<
        number,
        Awaited<ReturnType<typeof getTapinOrderStatuses>>['list'][number]
      >();
      try {
        const response = await getTapinOrderStatuses(
          batch.map((invoice) => invoice.tapinShipment!.orderId), batch[0].tapinShipment?.shopId ?? undefined,
        );
        byOrderId = new Map((response.list ?? []).map((item) => [item.order_id, item]));
      } catch (error) {
        const message = error instanceof Error ? error.message.slice(0, 300) : 'خطای ناشناخته';
        const failedAt = new Date();
        failed += batch.length;
        await InvoiceModel.updateMany(
          { _id: { $in: batch.map((invoice) => invoice._id) } },
          {
            $inc: { 'tapinShipment.syncFailureCount': 1 },
            $set: {
              'tapinShipment.syncLastError': message,
              'tapinShipment.syncLastErrorAt': failedAt,
            },
            $push: { 'tapinShipment.syncHistory': { $each: [{ at: failedAt, outcome: 'failed', error: message }], $slice: -30 } },
          },
        );
        continue;
      }
      for (const invoice of batch) {
        if (leaseLost) throw new Error('مجوز اجرای همگام‌سازی منقضی شد.');
        const remote = byOrderId.get(invoice.tapinShipment!.orderId);
        if (!remote) {
          failed += 1;
          await recordTapinSyncFailure(
            String(invoice._id),
            new Error('وضعیت این مرسوله در پاسخ تاپین موجود نبود.'),
          );
          continue;
        }
        try {
          const persisted = await persistTapinStatus({
          invoiceId: String(invoice._id),
          status: remote.status,
          barcode: remote.barcode,
          changedAt: remote.last_change_status,
          source: 'sync',
        });
          if (persisted.changed) updated += 1;
          if (persisted.found) await advanceTapinInvoiceProgress(String(invoice._id));
        } catch (error) {
          failed += 1;
          await recordTapinSyncFailure(String(invoice._id), error);
        }
      }
    }
    const result = outcome = { checked: dueInvoices.length, updated, failed };
    state.__tapinSyncLastResult = { ...result, at: new Date().toISOString() };
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 300) : 'خطای ناشناخته';
    failure = message;
    outcome.failed = Math.max(outcome.failed, 1);
    if (selectedIds.length) {
      await InvoiceModel.updateMany(
        { _id: { $in: selectedIds } },
        {
          $inc: { 'tapinShipment.syncFailureCount': 1 },
          $set: {
            'tapinShipment.syncLastError': message,
            'tapinShipment.syncLastErrorAt': new Date(),
          },
        },
      ).catch((persistError) => {
        const persistenceMessage =
          persistError instanceof Error ? persistError.message.slice(0, 300) : 'خطای ناشناخته';
        console.error('[tapin-sync] failed to persist sync failure state', {
          invoiceIds: selectedIds.slice(0, 50),
          error: persistenceMessage,
        });
        logErrorLater({
          level: 'error',
          category: 'sync',
          source: 'tapin.status-sync.persistence',
          message: 'tapin_sync_failure_state_persist_failed',
          error: persistError,
          metadata: { invoiceIds: selectedIds.slice(0, 50) },
        });
      });
    }
    state.__tapinSyncLastResult = {
      checked: 0,
      updated: 0,
      failed: 1,
      at: new Date().toISOString(),
      error: message,
    };
    throw error;
  } finally {
    if (heartbeat) clearInterval(heartbeat);
    if (lease) await finishTapinSyncLease(lease, outcome, failure).catch(() => {
      console.error('[tapin-sync] could not save service health');
    });
    state.__tapinSyncRunning = false;
  }
}

export async function runTapinStatusSyncIfDue() {
  if (!isTapinSyncEnabled()) return { checked: 0, updated: 0, failed: 0 };
  const now = Date.now();
  if (now - (state.__tapinSyncLastRun ?? 0) < SYNC_INTERVAL_MS) {
    return { checked: 0, updated: 0, failed: 0 };
  }
  state.__tapinSyncLastRun = now;
  return runTapinStatusSync();
}
