import { readConfig } from '../../../lib/config.ts';
import { readMessages, STREAM_TYPE, type ChatEvent } from '../../../lib/contracts.ts';
import { selectProvider } from '../../../lib/providers.ts';

const MAX_REQUEST_BYTES = 256 * 1024;

async function readBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Missing body');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text = '';
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      size += value.length;
      if (size > MAX_REQUEST_BYTES) throw new Error('Request too large');
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  // The browser posts JSON from the same origin. CLI callers may omit Origin.
  const origin = request.headers.get('origin');
  if ((origin && origin !== new URL(request.url).origin) ||
      request.headers.get('sec-fetch-site') === 'cross-site') {
    return Response.json({ error: 'Request refused.' }, { status: 403 });
  }
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return Response.json({ error: 'Expected JSON.' }, { status: 415 });
  }
  let messages;
  try {
    messages = readMessages(await readBody(request));
  } catch {
    return Response.json({ error: 'Invalid chat messages.' }, { status: 400 });
  }
  let provider;
  try {
    provider = selectProvider(readConfig());
  } catch {
    return Response.json({ error: 'Assistant unavailable.' }, { status: 503 });
  }
  const abort = new AbortController();
  const iterator = provider.stream(messages, AbortSignal.any([request.signal, abort.signal]));
  const encoder = new TextEncoder();
  const encode = (event: ChatEvent) => encoder.encode(JSON.stringify(event) + '\n');
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await iterator.next();
        controller.enqueue(encode(next.done ? { type: 'done' } : next.value));
        if (next.done) controller.close();
      } catch {
        if (abort.signal.aborted) return;
        controller.enqueue(encode({ type: 'error' }));
        controller.close();
      }
    },
    async cancel() {
      abort.abort();
      await iterator.return(undefined).catch(() => undefined);
    },
  });
  return new Response(stream, { headers: { 'content-type': STREAM_TYPE, 'cache-control': 'no-store' } });
}
