import { connectMongoose } from '@/lib/mongoose';
import { InvoiceModel } from '@/orders/models/Invoice';
import { updateInvoiceProgress } from '@/orders/services/invoiceService';
const notifyAdminInventoryAlertLater = (..._args: unknown[]) => undefined;
import { logErrorLater } from '@/observability/error-log';
import { getTapinOrderStatuses } from './orders';
import { persistTapinStatus, recordTapinSyncFailure } from './persist-status';
import {
  TAPIN_TERMINAL_STATUSES,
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

export async function advanceTapinInvoiceProgress(
  invoiceId: string,
  tapinStatus: number,
  barcode?: string,
) {
  if (!tapinStatusAdvancesToShipment(tapinStatus)) return;
  const invoice = await InvoiceModel.findById(invoiceId).select('status progress').lean();
  if (!invoice || invoice.status !== 'paid') return;
  let current = invoice.progress?.current;
  if (!current) {
    const initialized = await updateInvoiceProgress(invoiceId, 'in-progress');
    if (initialized.ok) current = 'in-progress';
  }

  if (current === 'in-progress' && barcode) {
    const shipped = await updateInvoiceProgress(invoiceId, 'packaged-posted', { trackingCode: barcode });
    if (shipped.ok) current = 'packaged-posted';
  }

  if (tapinStatusMeansDelivered(tapinStatus)) {
    const fresh = await InvoiceModel.findById(invoiceId).select('progress.current').lean();
    if (fresh?.progress?.current === 'packaged-posted') {
      await updateInvoiceProgress(invoiceId, 'order-finished');
    }
  }
}

export async function runTapinStatusSync(options: { forceRetryFailures?: boolean } = {}): Promise<{
  checked: number;
  updated: number;
  failed: number;
}> {
  if (!isTapinSyncEnabled() || state.__tapinSyncRunning)
    return { checked: 0, updated: 0, failed: 0 };
  state.__tapinSyncRunning = true;
  let selectedIds: string[] = [];
  try {
    await connectMongoose();
    const invoices = await InvoiceModel.find(({
      'tapinShipment.orderId': { $type: 'number' },
      'tapinShipment.status': { $nin: TAPIN_TERMINAL_STATUSES },
    } as import("mongoose").QueryFilter<Record<string, unknown>>))
      .select('_id tapinShipment')
      .sort({ 'tapinShipment.syncedAt': 1 })
      .limit(500)
      .lean();
    const dueInvoices = invoices
      .filter(
        (invoice) =>
          options.forceRetryFailures || isTapinSyncCandidateDue(invoice.tapinShipment ?? {}),
      )
      .slice(0, 200);
    selectedIds = dueInvoices.map((invoice) => String(invoice._id));
    if (!dueInvoices.length) return { checked: 0, updated: 0, failed: 0 };

    let updated = 0;
    let failed = 0;
    for (const batch of chunks(dueInvoices, SYNC_BATCH_SIZE)) {
      let byOrderId = new Map<
        number,
        Awaited<ReturnType<typeof getTapinOrderStatuses>>['list'][number]
      >();
      try {
        const response = await getTapinOrderStatuses(
          batch.map((invoice) => invoice.tapinShipment!.orderId),
        );
        byOrderId = new Map((response.list ?? []).map((item) => [item.order_id, item]));
      } catch (error) {
        const message = error instanceof Error ? error.message.slice(0, 300) : 'خطای ناشناخته';
        failed += batch.length;
        await InvoiceModel.updateMany(
          { _id: { $in: batch.map((invoice) => invoice._id) } },
          {
            $inc: { 'tapinShipment.syncFailureCount': 1 },
            $set: {
              'tapinShipment.syncLastError': message,
              'tapinShipment.syncLastErrorAt': new Date(),
            },
          },
        );
        continue;
      }
      for (const invoice of batch) {
        const remote = byOrderId.get(invoice.tapinShipment!.orderId);
        if (!remote) {
          failed += 1;
          await recordTapinSyncFailure(
            String(invoice._id),
            new Error('وضعیت این مرسوله در پاسخ تاپین موجود نبود.'),
          );
          continue;
        }
        const persisted = await persistTapinStatus({
          invoiceId: String(invoice._id),
          status: remote.status,
          barcode: remote.barcode,
          changedAt: remote.last_change_status,
          source: 'sync',
        });
        if (persisted.changed) updated += 1;
        if (persisted.found) {
          await advanceTapinInvoiceProgress(String(invoice._id), remote.status, persisted.barcode ?? undefined);
        }
        if (persisted.changed && remote.status === 102) {
          const key = invoice.tapinShipment?.orderId ?? invoice._id;
          notifyAdminInventoryAlertLater({
            title: 'مرسوله تاپین عودت داده شد — دریافت کالا لازم است',
            dedupeKey: `tapin-return-receive:${String(key)}`,
            payloadSummary: `tapin order ${String(key)} returned`,
            lines: [
              `شناسه سفارش تاپین: ${String(key)}`,
              `بارکد مرسوله: ${persisted.barcode || 'ثبت نشده'}`,
              'وضعیت مرسوله عودت داده شده است؛ موجودی به‌صورت خودکار آزاد نشد.',
              'پس از دریافت فیزیکی کالا، آن را در انبار دریافت و تطبیق کنید.',
            ],
          });
        }
      }
    }
    const result = { checked: dueInvoices.length, updated, failed };
    state.__tapinSyncLastResult = { ...result, at: new Date().toISOString() };
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 300) : 'خطای ناشناخته';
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
