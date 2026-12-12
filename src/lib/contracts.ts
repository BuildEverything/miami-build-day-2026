export type Message = Readonly<{ role: 'user' | 'assistant'; text: string }>;
export type ToolResult =
  | Readonly<{ name: 'word_count'; result: { words: number } }>
  | Readonly<{ name: 'web_search'; result: {
      query: string; answer: string; results: { title: string; url: string; snippet: string }[];
    } }>
  | Readonly<{ name: 'web_extract'; result: { read: string[]; failed: string[] } }>;
export type ChatEvent =
  | { type: 'delta'; text: string }
  | { type: 'tool'; tool: ToolResult }
  | { type: 'done' }
  | { type: 'error' };

export const MAX_MESSAGE = 2000;
export const MAX_HISTORY = 21;
export const STREAM_TYPE = 'application/x-ndjson';

export function readMessages(body: unknown): Message[] {
  const messages = (body as { messages?: unknown } | null)?.messages;
  if (!Array.isArray(messages) || !messages.length || messages.length > MAX_HISTORY ||
      messages.length % 2 !== 1) throw new Error('Invalid messages');
  return messages.map((item, index) => {
    const role = index % 2 === 0 ? 'user' : 'assistant';
    if (!item || item.role !== role || typeof item.text !== 'string' ||
        !item.text.trim() || item.text.length > (role === 'user' ? MAX_MESSAGE : 128000)) {
      throw new Error('Invalid message');
    }
    return { role, text: item.text };
  });
}

export function readEvent(value: unknown): ChatEvent {
  const event = value as Partial<Extract<ChatEvent, { type: 'delta' | 'tool' }>> | null;
  if (event?.type === 'delta' && typeof event.text === 'string') return { type: 'delta', text: event.text };
  if (event?.type === 'tool' && event.tool?.name === 'word_count') {
    const words = event.tool.result?.words;
    if (Number.isSafeInteger(words) && words >= 0) return { type: 'tool', tool: event.tool };
  }
  if (event?.type === 'tool' && event.tool?.name === 'web_search') {
    const r = event.tool.result;
    if (r && typeof r.query === 'string' && typeof r.answer === 'string' && Array.isArray(r.results) &&
        r.results.every(h => h && typeof h.title === 'string' && typeof h.url === 'string' &&
          /^https?:\/\//.test(h.url) && typeof h.snippet === 'string')) {
      return { type: 'tool', tool: event.tool };
    }
  }
  if (event?.type === 'tool' && event.tool?.name === 'web_extract') {
    const r = event.tool.result;
    const urls = (list: unknown) => Array.isArray(list) && list.every(u => typeof u === 'string' && /^https?:\/\//.test(u));
    if (r && urls(r.read) && urls(r.failed)) return { type: 'tool', tool: event.tool };
  }
  if ((value as ChatEvent | null)?.type === 'done') return { type: 'done' };
  if ((value as ChatEvent | null)?.type === 'error') return { type: 'error' };
  throw new Error('Invalid stream event');
}
