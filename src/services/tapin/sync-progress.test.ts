import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ find: vi.fn(), update: vi.fn() }));
vi.mock('@/lib/mongoose', () => ({ connectMongoose: vi.fn() }));
vi.mock('@/orders/models/Invoice', () => ({ InvoiceModel: { findById: mocks.find } }));
vi.mock('@/orders/services/invoiceService', () => ({ updateInvoiceProgress: mocks.update, attachDeliveredTapinTracking: vi.fn() }));
vi.mock('@/observability/error-log', () => ({ logErrorLater: vi.fn() }));
vi.mock('./orders', () => ({ getTapinOrderStatuses: vi.fn() }));
vi.mock('./persist-status', () => ({ persistTapinStatus: vi.fn(), recordTapinSyncFailure: vi.fn() }));

import { advanceTapinInvoiceProgress } from './sync';

describe('Tapin progress reconciliation', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.update.mockResolvedValue({ ok: true });
  });
  function invoice(status: number, history: number[], current = 'in-progress', barcode: string | null = '0451234567') {
    mocks.find.mockReturnValue({
      select: () => ({ lean: async () => ({
        status: 'paid',
        progress: { current },
        tapinShipment: { status, barcode, statusHistory: history.map(status => ({ status })) },
      }) }),
    });
  }
  it('does not infer handover from a barcode or a preparation status', async () => {
    invoice(2, [0, 1, 2]);
    await advanceTapinInvoiceProgress('id');
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('uses the postal event even if the latest event is financial', async () => {
    invoice(70, [0, 2, 5, 70]);
    await advanceTapinInvoiceProgress('id');
    expect(mocks.update).toHaveBeenCalledWith('id', 'packaged-posted', { trackingCode: '0451234567', source: 'tapin' });
    expect(mocks.update).toHaveBeenCalledTimes(1);
  });
  it('completes a shipped order after confirmed delivery followed by a financial event', async () => {
    invoice(71, [2, 5, 7, 71], 'packaged-posted');
    await advanceTapinInvoiceProgress('id');
    expect(mocks.update).toHaveBeenCalledWith('id', 'order-finished', { source: 'tapin' });
  });
  it('does not treat a financial event as proof of handover', async () => {
    invoice(70, [0, 2, 70]);
    await advanceTapinInvoiceProgress('id');
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('records confirmed delivery even when the carrier has not supplied a barcode', async () => {
    invoice(7, [7], 'in-progress', null);
    await advanceTapinInvoiceProgress('id');
    expect(mocks.update).toHaveBeenCalledWith('id','packaged-posted',{trackingCode:undefined,source:'tapin'});
    expect(mocks.update).toHaveBeenCalledWith('id','order-finished',{source:'tapin'});
  });
});
