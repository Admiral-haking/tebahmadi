import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { middleware } from './middleware';

describe('disabled integration middleware boundary', () => {
  it('allows public favorite catalog reads while protecting account mutations', async () => {
    const url = 'http://localhost/api/favorites/catalog?ids=65a000000000000000000006';
    expect((await middleware(new NextRequest(url, { method: 'GET' }))).status).toBe(200);
    expect((await middleware(new NextRequest(url, { method: 'POST' }))).status).toBe(401);
    expect((await middleware(new NextRequest('http://localhost/api/favorites', { method: 'GET' }))).status).toBe(401);
  });
  it('allows guest cart recommendations to load on the public cart page', async () => {
    const response = await middleware(new NextRequest('http://localhost/api/cart/suggestions?limit=20', { method: 'GET' }));

    expect(response.status).toBe(200);
  });

  it('allows anonymous cart recommendation events through the guarded public endpoint', async () => {
    const response = await middleware(new NextRequest('http://localhost/api/cart/suggestions/events', { method: 'POST' }));

    expect(response.status).toBe(200);
  });

  it('allows public purchase-link lookups before a guest adds the item to cart', async () => {
    const response = await middleware(new NextRequest('http://localhost/api/store/buy-link?variant=sku-1', { method: 'GET' }));

    expect(response.status).toBe(200);
  });

  it('allows guests to load active shipping methods for checkout', async () => {
    const response = await middleware(new NextRequest('http://localhost/api/transport?isActive=true', { method: 'GET' }));

    expect(response.status).toBe(200);
  });

  it.each([
    ['/api/digikala/webhook', 'digikala'],
    ['/api/basalaam/webhook', 'basalaam'],
    ['/api/marketplace/orders', 'marketplaceIntegrations'],
    ['/api/marketplace/tracking', 'marketplaceIntegrations'],
    ['/api/marketplace/products', 'marketplaceIntegrations'],
    ['/api/admin/orders/marketplace-presence', 'marketplaceIntegrations'],
    ['/api/payments/torob/callback', 'torob'],
    ['/api/payments/digipay/callback', 'digipay'],
    ['/api/payments/snapppay/callback', 'snapppay'],
    ['/api/payments/bajetpay/callback', 'bajetpay'],
  ] as const)('returns a feature-disabled response for %s', async (pathname, feature) => {
    const response = await middleware(new NextRequest(`http://localhost${pathname}`, { method: 'POST' }));

    expect(response.status).toBe(404);
    const expected = ['torob', 'digipay', 'snapppay', 'bajetpay'].includes(feature)
      ? { error: 'feature_disabled', feature: 'paymentGateway', gateway: feature }
      : { error: 'feature_disabled', feature };
    expect(await response.json()).toMatchObject(expected);
  });
});

describe('assistant MCP authentication boundary', () => {
  it('lets POST reach the route-level bearer-token check without a browser cookie', async () => {
    const response = await middleware(new NextRequest('http://localhost/api/admin/assistant/mcp', { method: 'POST' }));

    expect(response.status).toBe(200);
  });

  it('does not bypass browser authentication for other methods', async () => {
    const response = await middleware(new NextRequest('http://localhost/api/admin/assistant/mcp', { method: 'GET' }));

    expect(response.status).toBe(401);
  });
});

describe('Yalda public boundary', () => {
  it.each([['fortune', 200], ['claim', 401], ['fortune/claim', 401]] as const)(
    'checks anonymous access to %s', async (path, status) => {
      const request = new NextRequest('http://localhost/api/campaigns/yalda/' + path, { method: 'POST' });
      expect((await middleware(request)).status).toBe(status);
    },
  );
});

describe('campaign route handler boundaries', () => {
  it.each([
    ['/api/campaigns/yalda/events', 'POST', 200],
    ['/api/campaigns/yalda/events', 'GET', 401],
    ['/api/campaigns/invalid.slug/events', 'POST', 401],
    ['/api/campaigns/cron/reconcile', 'GET', 200],
    ['/api/campaigns/cron/reconcile', 'POST', 401],
    ['/api/admin/campaigns', 'POST', 401],
  ])('passes only the intended method and path for %s', async (path, method, status) => {
    const response = await middleware(new NextRequest('http://localhost' + path, { method }));
    expect(response.status).toBe(status);
  });
});

describe('Torob attribution authorization boundary', () => {
  const clid = '123e4567-e89b-12d3-a456-426614174000';
  it('never bypasses authentication for a request carrying an attribution ID', async () => {
    const response = await middleware(new NextRequest(
      'http://localhost/api/admin/campaigns?torob_clid=' + clid, { method: 'POST' },
    ));
    expect(response.status).toBe(401);
    expect(response.cookies.get('torob_clid')).toBeUndefined();
  });
  it('still stores attribution on an authorized public request', async () => {
    const response = await middleware(new NextRequest(
      'http://localhost/api/store/buy-link?torob_clid=' + clid, { method: 'GET' },
    ));
    expect(response.status).toBe(200);
    expect(response.cookies.get('torob_clid')?.value).toBe(clid);
  });
});
