import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  guard: vi.fn(), connect: vi.fn(), readAction: vi.fn(), findToken: vi.fn(), touchToken: vi.fn(),
}));
vi.mock('@/lib/public-write-guard', () => ({ guardPublicWrite: mocks.guard }));
vi.mock('@/lib/mongoose', () => ({ connectMongoose: mocks.connect, isMongoConfigured: () => false }));
vi.mock('@/assistant-ops/operations', () => ({ executeAssistantReadAction: mocks.readAction }));
vi.mock('@/assistant-ops/store', () => ({
  ensureAssistantIndexes: vi.fn(), findAssistantToken: mocks.findToken, touchAssistantToken: mocks.touchToken,
  createAssistantPlan: vi.fn(), getAssistantPlan: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({ hasPermission: () => true }));
vi.mock('@/models/User', () => ({ default: { findById: () => ({ exec: async () => ({ roles: ['admin'] }) }) } }));

import { POST } from './route';

const auth = { authorization: `Bearer ta_${'a'.repeat(43)}`, 'content-type': 'application/json' };

describe('assistant MCP request boundary', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.guard.mockReturnValue(null);
    mocks.connect.mockResolvedValue({ connection: { db: {} } });
    mocks.findToken.mockResolvedValue({
      _id: 'token-id', ownerId: '0123456789abcdef01234567', scopes: ['campaigns:read'],
      expiresAt: new Date(Date.now() + 60_000), revokedAt: null,
    });
    mocks.readAction.mockResolvedValue({ campaigns: [{ slug: 'yalda', title: 'جشنواره یلدا' }] });
  });

  it('rejects a missing bearer token before opening the database', async () => {
    const request = new NextRequest('https://store.test/api/admin/assistant/mcp', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{',
    });
    const response = await POST(request);
    expect(response.status).toBe(401);
    expect(mocks.connect).not.toHaveBeenCalled();
  });

  it('returns a client error for malformed JSON without connecting to MongoDB', async () => {
    const request = new NextRequest('https://store.test/api/admin/assistant/mcp', {
      method: 'POST', headers: auth, body: '{',
    });
    const response = await POST(request);
    expect(response.status).toBe(400);
    expect(mocks.connect).not.toHaveBeenCalled();
  });

  it('rejects streamed oversized bodies before opening the database', async () => {
    const streamedRequest = new Request('https://store.test/api/admin/assistant/mcp', {
      method: 'POST', headers: auth,
      body: new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new TextEncoder().encode(' '.repeat(64_001))); } }),
      duplex: 'half',
    } as RequestInit & { duplex: 'half' });
    const request = new NextRequest(streamedRequest);
    const response = await POST(request);
    expect(response.status).toBe(413);
    expect(mocks.connect).not.toHaveBeenCalled();
  });

  it('fails closed when a read result contains a phone number', async () => {
    mocks.readAction.mockResolvedValue({ campaigns: [{ title: 'تماس 09121234567' }] });
    const request = new NextRequest('https://store.test/api/admin/assistant/mcp', {
      method: 'POST', headers: auth, body: JSON.stringify({ action: 'campaigns.list' }),
    });
    const response = await POST(request);
    const body = await response.text();
    expect(response.status).toBe(422);
    expect(body).not.toContain('09121234567');
  });
});
