import type { ChatEvent, Message } from './contracts.ts';
import type { Config } from './config.ts';
import { lineSplitter, parseUnique } from './ndjson.ts';
import { wordCount } from './tools.ts';
import { anthropicProvider } from './anthropic-provider.ts';

type Output = Extract<ChatEvent, { type: 'delta' | 'tool' }>;
export interface Provider {
  stream(messages: readonly Message[], signal: AbortSignal): AsyncGenerator<Output>;
}

const mock: Provider = {
  async *stream(messages, signal) {
    const tool = wordCount.execute({ text: messages.at(-1)!.text });
    signal.throwIfAborted();
    yield { type: 'delta', text: 'I counted the words in your message. ' };
    yield { type: 'tool', tool };
    signal.throwIfAborted();
    yield { type: 'delta', text: 'The result is shown below.' };
  },
};

export function selectProvider(config: Config, fetchImpl = fetch): Provider {
  if (config.provider === 'mock') return mock;
  if (config.provider === 'anthropic') return anthropicProvider(config);
  return {
    async *stream(messages, signal) {
      const response = await fetchImpl(config.url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]),
        headers: {
          'content-type': 'application/json',
          ...(config.key ? { authorization: 'Bearer ' + config.key } : {}),
        },
        body: JSON.stringify({
          model: config.model, stream: true,
          messages: messages.map(({ role, text }) => ({ role, content: text })),
        }),
      });
      if (!response.ok || !response.body || !response.headers.get('content-type')?.startsWith('text/event-stream')) {
        void response.body?.cancel().catch(() => undefined);
        throw new Error('Provider unavailable');
      }
      const reader = response.body.getReader();
      const lines = lineSplitter();
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          for (const line of lines.push(chunk.value)) {
            if (!line.startsWith('data:')) continue;
            const data = line.slice(5).trim();
            if (data === '[DONE]') return;
            const frame = parseUnique(data) as { error?: unknown; choices?: { delta?: { content?: unknown } }[] } | null;
            if (frame?.error) throw new Error('Provider unavailable');
            const text = frame?.choices?.[0]?.delta?.content;
            if (typeof text === 'string' && text) yield { type: 'delta', text };
          }
        }
        throw new Error('Provider stream ended early');
      } finally {
        void reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
    },
  };
}
