import { describe, expect, it } from 'vitest';
import { AssistantRequestBodyError, readAssistantJsonBody } from './request-body';

describe('bounded assistant JSON body reader', () => {
  it('parses valid JSON and rejects malformed JSON with a client error', async () => {
    const request = new Request('https://store.test/api/admin/assistant', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"ok":true}',
    });
    await expect(readAssistantJsonBody(request, 32)).resolves.toEqual({ ok: true });
    const malformed = new Request('https://store.test/api/admin/assistant', { method: 'POST', body: '{' });
    await expect(readAssistantJsonBody(malformed, 32)).rejects.toMatchObject({ status: 400 });
  });

  it('rejects a declared oversized body before reading it', async () => {
    const request = new Request('https://store.test/api/admin/assistant', {
      method: 'POST', headers: { 'content-length': '1000' }, body: '{}',
    });
    await expect(readAssistantJsonBody(request, 32)).rejects.toMatchObject({ status: 413 });
  });

  it('enforces the cap while reading a chunked body without Content-Length', async () => {
    let cancelled = false;
    const request = new Request('https://store.test/api/admin/assistant', {
      method: 'POST',
      body: new ReadableStream<Uint8Array>({
        start(controller) { controller.enqueue(new TextEncoder().encode('{"payload":"this is too large"}')); },
        cancel() { cancelled = true; },
      }),
      // Node requires duplex for streamed request bodies.
      duplex: 'half',
    } as RequestInit & { duplex: 'half' });
    await expect(readAssistantJsonBody(request, 8)).rejects.toMatchObject({ status: 413 });
    expect(cancelled).toBe(true);
  });
});
