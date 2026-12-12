import Anthropic from '@anthropic-ai/sdk';
import type { Config } from './config.ts';
import type { Message, ToolResult } from './contracts.ts';
import type { Provider } from './providers.ts';
import { tavilyExtract, tavilySearch, type SearchOptions } from './tavily.ts';

type AnthropicConfig = Extract<Config, { provider: 'anthropic' }>;

const MAX_TOOL_ROUNDS = 6;

// Official local sources worth preferring. Hints only: the model chooses when to pass them.
export const LOCAL_DOMAINS = [
  'miamidade.gov', 'miami.gov', 'miamibeachfl.gov', 'floridadisaster.org', 'weather.gov', 'nhc.noaa.gov',
  'fl511.com', 'fdot.gov', 'fpl.com', 'floridahealth.gov', 'myflorida.com', 'sunbiz.org', 'floridarevenue.com',
];

// Edit the TASK line for the chosen track; the rest is track-agnostic. Kept stable so it caches.
export function systemPrompt(locale: string) {
  return [
    `You are a local guide for ${locale}. Help residents and small businesses act on real, current local information.`,
    'TASK: answer the user\'s local question with specific, actionable steps (who, where, when, how to contact).',
    'Use web_search for anything factual, local, or time-sensitive. Put the place in the query (city, county,',
    'neighborhood or ZIP). Set time_range to "day" or "week" for live conditions (outages, closures, weather,',
    'meetings) and topic "news" for breaking events. Prefer official sources; pass include_domains such as',
    `${LOCAL_DOMAINS.slice(0, 8).join(', ')} when an official answer is likely there.`,
    'Use web_extract to read a specific page (a permit checklist, agenda, shelter list) before quoting details from it.',
    'Cite every fact with a markdown link to its source. Never invent URLs, phone numbers, addresses or dates.',
    'Say when information may be stale and what to check. Keep answers short and skimmable.',
  ].join(' ');
}

const tools: Anthropic.Beta.BetaTool[] = [{
  name: 'web_search',
  description: 'Search the live web (Tavily), biased to the US. Returns ranked results with relevant snippets. ' +
    'Include the location in the query. Use time_range for recent/live info and include_domains for official sources.',
  input_schema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Focused search-engine query under 400 characters, including the place.' },
      time_range: { type: 'string', enum: ['day', 'week', 'month', 'year'], description: 'Optional recency filter.' },
      topic: { type: 'string', enum: ['general', 'news'], description: 'Use "news" for breaking events.' },
      include_domains: { type: 'array', items: { type: 'string' }, description: 'Optional domains to restrict to.' },
      exclude_domains: { type: 'array', items: { type: 'string' }, description: 'Optional domains to skip.' },
    },
    required: ['query'],
    additionalProperties: false,
  },
  eager_input_streaming: true,
}, {
  name: 'web_extract',
  description: 'Read the content of up to 5 specific URLs (Tavily extract), as markdown. Pass query to get only ' +
    'the most relevant passages of long pages.',
  input_schema: {
    type: 'object',
    properties: {
      urls: { type: 'array', items: { type: 'string' }, description: 'http(s) URLs to read, max 5.' },
      query: { type: 'string', description: 'Optional: what to look for on the pages.' },
    },
    required: ['urls'],
    additionalProperties: false,
  },
  eager_input_streaming: true,
}];

const str = (v: unknown, max: number) => typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : undefined;
const domains = (v: unknown) => Array.isArray(v) && v.every(d => typeof d === 'string' && /^[\w.*/-]{1,100}$/.test(d))
  ? (v as string[]).slice(0, 20) : undefined;

/** Validate tool input (eager streaming means the server does not). Returns null when invalid. */
function readSearch(input: unknown): { query: string; options: SearchOptions } | null {
  const i = input as Record<string, unknown> | null;
  const query = str(i?.query, 400);
  if (!query) return null;
  const timeRange = ['day', 'week', 'month', 'year'].includes(i?.time_range as string)
    ? i!.time_range as SearchOptions['timeRange'] : undefined;
  const topic = i?.topic === 'news' ? 'news' as const : undefined;
  return { query, options: { timeRange, topic, includeDomains: domains(i?.include_domains), excludeDomains: domains(i?.exclude_domains) } };
}

function readExtract(input: unknown): { urls: string[]; query?: string } | null {
  const i = input as Record<string, unknown> | null;
  const urls = i?.urls;
  if (!Array.isArray(urls) || !urls.length || urls.length > 5 ||
      !urls.every(u => typeof u === 'string' && /^https?:\/\/\S+$/.test(u))) return null;
  return { urls: urls as string[], query: str(i?.query, 400) };
}

async function runTool(block: Anthropic.Beta.BetaToolUseBlock, signal: AbortSignal):
  Promise<{ content: string; tool?: ToolResult; error?: boolean }> {
  try {
    if (block.name === 'web_search') {
      const input = readSearch(block.input);
      if (!input) return { error: true, content: 'Invalid input: expected {"query": string, ...}.' };
      const tool = await tavilySearch(input.query, input.options, { signal });
      return { tool, content: JSON.stringify(tool.result.results) };
    }
    if (block.name === 'web_extract') {
      const input = readExtract(block.input);
      if (!input) return { error: true, content: 'Invalid input: expected {"urls": [1-5 http(s) URLs]}.' };
      const { tool, pages } = await tavilyExtract(input.urls, input.query, { signal });
      return { tool, content: JSON.stringify({ pages, failed: tool.result.failed }) };
    }
    return { error: true, content: `Unknown tool: ${block.name}` };
  } catch (error) {
    return { error: true, content: 'Tool failed: ' + (error instanceof Error ? error.message : 'unknown error') };
  }
}

export function anthropicProvider(config: AnthropicConfig, client = new Anthropic()): Provider {
  const system = systemPrompt(config.locale);
  return {
    async *stream(history: readonly Message[], signal: AbortSignal) {
      const today = new Date().toLocaleDateString('en-US', {
        timeZone: 'America/New_York', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
      });
      const messages: Anthropic.Beta.BetaMessageParam[] = history.map(({ role, text }, index) => ({
        role,
        // Date goes on the latest user turn, not the system prompt, so the system prompt stays cached.
        content: index === history.length - 1 ? `(Today is ${today}.)\n\n${text}` : text,
      }));

      for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
        const stream = client.beta.messages.stream({
          model: config.model,
          max_tokens: 32000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: { effort: config.effort },
          system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
          ...(config.webSearch && round < MAX_TOOL_ROUNDS ? { tools } : {}),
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
        const calls = message.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
        const outcomes = await Promise.all(calls.map(block => runTool(block, signal)));
        for (const outcome of outcomes) if (outcome.tool) yield { type: 'tool', tool: outcome.tool };
        messages.push({ role: 'user', content: calls.map((block, i) => ({
          type: 'tool_result' as const, tool_use_id: block.id, content: outcomes[i].content,
          ...(outcomes[i].error ? { is_error: true } : {}),
        })) });
      }
    },
  };
}
