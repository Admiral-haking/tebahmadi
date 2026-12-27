import { afterEach, describe, expect, it, vi } from 'vitest';
import { axiosRequest } from '@/utils/axios-request';
import { tapinRequest, TapinError } from './client';

vi.mock('@/utils/axios-request', () => ({ axiosRequest: vi.fn() }));
afterEach(() => { vi.unstubAllEnvs(); vi.mocked(axiosRequest).mockReset(); vi.useRealTimers(); });
describe('Tapin network failures', () => {
  it('does not retry a registration when the response is lost', async () => {
    vi.stubEnv('TAPIN_TOKEN', 'test'); vi.stubEnv('TAPIN_WEBSERVICE_TOKEN', ''); vi.stubEnv('TAPIN_SHOP_ID', 'shop');
    vi.mocked(axiosRequest).mockRejectedValue(new Error('connection lost'));
    await expect(tapinRequest('order/post/register', { manual_id: 'INV-1' })).rejects.toBeInstanceOf(TapinError);
    expect(axiosRequest).toHaveBeenCalledTimes(1);
  });
  it('retries a read after a temporary network outage', async () => {
    vi.stubEnv('TAPIN_TOKEN', 'test'); vi.stubEnv('TAPIN_WEBSERVICE_TOKEN', ''); vi.stubEnv('TAPIN_SHOP_ID', 'shop');
    vi.useFakeTimers();
    vi.mocked(axiosRequest).mockRejectedValueOnce(new Error('connection lost'))
      .mockResolvedValueOnce(Response.json({ returns: { status: 200 }, entries: { status: 7 } }) as never);
    const request = tapinRequest('order/post/detail', { order_id: 1 }, { retrySafe: true });
    const result = expect(request).resolves.toEqual({ status: 7 });
    await vi.runAllTimersAsync();
    await result;
    expect(axiosRequest).toHaveBeenCalledTimes(2);
  });
});
