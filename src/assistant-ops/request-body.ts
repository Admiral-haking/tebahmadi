export class AssistantRequestBodyError extends Error {
  constructor(readonly status: 400 | 413) {
    super(status === 413 ? 'assistant_request_too_large' : 'assistant_request_invalid');
  }
}

export async function readAssistantJsonBody(request: Request, maxBytes: number): Promise<unknown> {
  const declaredLength = request.headers.get('content-length');
  if (declaredLength && /^\d+$/.test(declaredLength) && Number(declaredLength) > maxBytes) {
    throw new AssistantRequestBodyError(413);
  }
  if (!request.body || !Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new AssistantRequestBodyError(400);
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        try { await reader.cancel(); } catch { /* The size limit still applies if cancellation races the stream. */ }
        throw new AssistantRequestBodyError(413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new AssistantRequestBodyError(400);
  }
}
