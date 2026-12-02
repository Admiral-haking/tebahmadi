import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { buildZibalVerifyUrl } from './url';

const invoiceId = '507f1f77bcf86cd799439011';
const transactionId = '507f1f77bcf86cd799439012';

describe('Zibal callback bridge', () => {
  it('builds a same-site verification URL with the provider track ID', () => {
    const previous = process.env.APP_BASE_URL;
    process.env.APP_BASE_URL = 'https://tebahmadi.ir';
    try {
      expect(
        buildZibalVerifyUrl({
          invoiceId,
          transactionId,
          trackId: '15966442233311',
          success: '1',
          status: '2',
        }).toString(),
      ).toBe(
        'https://tebahmadi.ir/payments/verify?gateway=zibal&invoiceId=507f1f77bcf86cd799439011&tx=507f1f77bcf86cd799439012&trackId=15966442233311&success=1&status=2',
      );
    } finally {
      if (previous === undefined) delete process.env.APP_BASE_URL;
      else process.env.APP_BASE_URL = previous;
    }
  });

  it('rejects callbacks that do not contain the local transaction identities', async () => {
    const response = await GET(
      new NextRequest('https://tebahmadi.ir/api/payments/zibal/callback?trackId=15966442233311'),
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: 'zibal_callback_identity_invalid',
    });
  });
});
