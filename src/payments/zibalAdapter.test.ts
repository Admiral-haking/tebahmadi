import { describe, expect, it, vi } from 'vitest';
import { createZibalClient } from './zibalAdapter';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Zibal adapter', () => {
  it('sends the documented request payload in Rials and returns the browser URL', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({ trackId: 15966442233311, result: 100, message: 'success' }),
    );
    const client = createZibalClient({ merchant: 'merchant-123' }, fetchImpl);

    const result = await client.requestPayment({
      amountRial: 12500000,
      callbackUrl: 'https://tebahmadi.ir/api/payments/zibal/callback?invoiceId=i&tx=t',
      description: 'پرداخت سفارش 1001',
      orderId: '1001',
      mobile: '09120000000',
    });

    expect(result).toMatchObject({
      trackId: '15966442233311',
      gatewayUrl: 'https://gateway.zibal.ir/start/15966442233311',
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://gateway.zibal.ir/v1/request',
      expect.objectContaining({ method: 'POST' }),
    );
    const [, init] = fetchImpl.mock.calls[0];
    expect(JSON.parse(String(init?.body))).toEqual({
      merchant: 'merchant-123',
      amount: 12500000,
      callbackUrl: 'https://tebahmadi.ir/api/payments/zibal/callback?invoiceId=i&tx=t',
      description: 'پرداخت سفارش 1001',
      orderId: '1001',
      mobile: '09120000000',
    });
  });

  it('does not turn a provider error into a payment URL', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({ trackId: 0, result: 102, message: 'invalid merchant' }),
    );
    const client = createZibalClient({ merchant: 'merchant-123' }, fetchImpl);

    await expect(
      client.requestPayment({
        amountRial: 1000,
        callbackUrl: 'https://tebahmadi.ir/api/payments/zibal/callback',
      }),
    ).rejects.toMatchObject({ code: 102 });
  });

  it('accepts verification only when the provider reports a paid transaction', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({
        trackId: 15966442233311,
        result: 100,
        status: 1,
        amount: 12500000,
        refNumber: '987654321',
        message: 'success',
      }),
    );
    const client = createZibalClient({ merchant: 'merchant-123' }, fetchImpl);

    const result = await client.verifyPayment({ trackId: '15966442233311' });

    expect(result).toMatchObject({
      ok: true,
      code: 100,
      status: 1,
      amountRial: 12500000,
      refId: '987654321',
    });
    const [, init] = fetchImpl.mock.calls[0];
    expect(JSON.parse(String(init?.body))).toEqual({
      merchant: 'merchant-123',
      trackId: '15966442233311',
    });
  });

  it('submits a partial refund to the documented platform API with bearer auth', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({
      status: true,
      result: 1,
      data: { reversed: false, remaining: 90000, split: [{ amount: 10000, refundId: 'ref-1' }] },
    }));
    const client = createZibalClient({
      merchant: 'merchant-123',
      refundApiBaseUrl: 'https://api.zibal.test',
      refundAccountId: 'account-1',
      refundAccessToken: 'secret-token',
    }, fetchImpl);

    await expect(client.refundPayment({
      trackId: '15966442233311',
      amountRial: 10000,
      description: 'استرداد سفارش ۱۰۰۱',
    })).resolves.toMatchObject({ accepted: true, reversed: false, remainingRial: 90000, refundIds: ['ref-1'] });

    expect(fetchImpl).toHaveBeenCalledWith(
      'https://api.zibal.test/v1/account/refund',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer secret-token' }),
      }),
    );
    const [, init] = fetchImpl.mock.calls[0];
    expect(JSON.parse(String(init?.body))).toEqual({
      trackId: 15966442233311,
      accountId: 'account-1',
      amount: 10000,
      tryReverse: false,
      description: 'استرداد سفارش ۱۰۰۱',
    });
  });

  it('only returns inquiry rows belonging to the requested payment', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ result: 1, data: [
      { refundId: '123', amount: 10000, status: 2, description: 'teb-refund-1', transactionDetail: { trackId: 55 } },
      { refundId: '124', amount: 10000, status: 2, description: 'other', transactionDetail: { trackId: 56 } },
    ] }));
    const client = createZibalClient({ merchant: 'fixture', refundAccessToken: 'token' }, fetchImpl);
    await expect(client.inquireRefunds('55')).resolves.toEqual([
      { refundId: '123', trackId: '55', amountRial: 10000, status: 2, description: 'teb-refund-1' },
    ]);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.zibal.ir/v1/account/refund/inquiry');
    expect(JSON.parse(String(init.body))).toEqual({ transactionTrackId: 55 });
  });

  it('refuses to send a refund without corporate banking credentials', async () => {
    const fetchImpl = vi.fn();
    const client = createZibalClient({ merchant: 'fixture' }, fetchImpl);
    await expect(client.refundPayment({ trackId: '55', amountRial: 1000 })).rejects.toMatchObject({ code: 'zibal_refund_not_configured' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('does not accept a successful result with an unpaid status', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({ trackId: 15966442233311, result: 100, status: 2, amount: 1000 }),
    );
    const client = createZibalClient({ merchant: 'merchant-123' }, fetchImpl);

    await expect(client.verifyPayment({ trackId: '15966442233311' })).resolves.toMatchObject({
      ok: false,
      code: 100,
      status: 2,
    });
  });

  it('rejects a paid reply for a different track',async()=>{
    const client=createZibalClient({merchant:'fixture'},async()=>jsonResponse({trackId:2,result:100,status:1,amount:100}));
    await expect(client.verifyPayment({trackId:'1'})).rejects.toThrow('zibal_response_track_id_mismatch');
  });

  it('bounds provider requests with the configured timeout', async () => {
    const fetchImpl = vi.fn((_url: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        });
      }),
    );
    const client = createZibalClient({ merchant: 'merchant-123', timeoutMs: 5 }, fetchImpl);

    await expect(
      client.requestPayment({ amountRial: 1000, callbackUrl: 'https://tebahmadi.ir/callback' }),
    ).rejects.toMatchObject({ code: 'zibal_request_timeout' });
  });
});
