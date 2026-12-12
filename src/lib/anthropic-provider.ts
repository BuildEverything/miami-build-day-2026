import Anthropic from '@anthropic-ai/sdk';
import type { Config } from './config.ts';
import type { Message } from './contracts.ts';
import type { Provider } from './providers.ts';
import { tavilySearch } from './tavily.ts';

type AnthropicConfig = Extract<Config, { provider: 'anthropic' }>;

const MAX_TOOL_ROUNDS = 5;

// Edit this to fit the challenge. Kept stable so it caches.
export const SYSTEM_PROMPT = [
  'You are a helpful, concise assistant.',
  'When a question depends on current or factual information from the web, call the web_search tool',
  'and cite the sources you used as markdown links. Do not invent URLs.',
].join(' ');

const webSearchTool: Anthropic.Beta.BetaTool = {
  name: 'web_search',
  description: 'Search the live web with Tavily. Returns a short answer plus ranked results ' +
    '(title, url, snippet). Use for anything recent, factual, or that needs a source.',
  input_schema: {
    type: 'object',
    properties: { query: { type: 'string', description: 'A focused search query.' } },
    required: ['query'],
    additionalProperties: false,
  },
  eager_input_streaming: true,
};

function readQuery(input: unknown): string | null {
  const query = (input as { query?: unknown } | null)?.query;
  return typeof query === 'string' && query.trim() && query.length <= 400 ? query.trim() : null;
}

export function anthropicProvider(config: AnthropicConfig, client = new Anthropic()): Provider {
  return {
    async *stream(history: readonly Message[], signal: AbortSignal) {
      const messages: Anthropic.Beta.BetaMessageParam[] =
        history.map(({ role, text }) => ({ role, content: text }));
      const tools = config.webSearch ? [webSearchTool] : [];

      for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
        const stream = client.beta.messages.stream({
          model: config.model,
          max_tokens: 32000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: { effort: config.effort },
          system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
          ...(tools.length && round < MAX_TOOL_ROUNDS ? { tools } : {}),
          messages,
        }, { signal });

        for await (const event of stream) {
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta' && event.delta.text) {
            yield { type: 'delta', text: event.delta.text };
          }
        }
        const message = await stream.finalMessage();
        if (message.stop_reason === 'refusal') {
          yield { type: 'delta', text: '\n\n(Claude declined this request.)' };
          return;
        }
        if (message.stop_reason !== 'tool_use') return;

        // Keep the full assistant content (thinking blocks included) in history.
        messages.push({ role: 'assistant', content: message.content });
        const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
        const pending: Awaited<ReturnType<typeof tavilySearch>>[] = [];
        await Promise.all(message.content.map(async block => {
          if (block.type !== 'tool_use') return;
          const query = block.name === 'web_search' ? readQuery(block.input) : null;
          if (!query) {
            results.push({ type: 'tool_result', tool_use_id: block.id, is_error: true,
              content: 'Invalid input: expected {"query": string}.' });
            return;
          }
          try {
            const tool = await tavilySearch(query, { signal });
            results.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(tool.result) });
            pending.push(tool);
          } catch (error) {
            results.push({ type: 'tool_result', tool_use_id: block.id, is_error: true,
              content: 'Search failed: ' + (error instanceof Error ? error.message : 'unknown error') });
          }
        }));
        for (const tool of pending) yield { type: 'tool', tool };
        messages.push({ role: 'user', content: results });
      }
    },
  };
}
