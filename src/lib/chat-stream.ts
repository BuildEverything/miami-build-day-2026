import { readEvent, STREAM_TYPE, type ChatEvent } from './contracts.ts';
import { lineSplitter, parseUnique } from './ndjson.ts';

export async function readChat(response: Response, handle: (event: ChatEvent) => void) {
  if (!response.ok || !response.body || response.headers.get('content-type') !== STREAM_TYPE) {
    void response.body?.cancel().catch(() => undefined);
    throw new Error('Chat unavailable');
  }
  const reader = response.body.getReader();
  const lines = lineSplitter();
  let done = false;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      for (const line of lines.push(chunk.value)) {
        if (done) throw new Error('Unexpected event');
        const event = readEvent(parseUnique(line));
        if (event.type === 'error') throw new Error('Chat unavailable');
        done = event.type === 'done';
        if (!done) handle(event);
      }
    }
    lines.end();
    if (!done) throw new Error('Reply interrupted');
  } finally {
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
