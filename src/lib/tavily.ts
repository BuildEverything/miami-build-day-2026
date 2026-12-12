import type { ToolResult } from './contracts.ts';

export type SearchHit = { title: string; url: string; snippet: string };

/** Tavily web search. Server-only: reads TAVILY_API_KEY from the environment. */
export async function tavilySearch(
  query: string,
  { maxResults = 5, signal, key = process.env.TAVILY_API_KEY, fetchImpl = fetch }:
    { maxResults?: number; signal?: AbortSignal; key?: string; fetchImpl?: typeof fetch } = {},
): Promise<Extract<ToolResult, { name: 'web_search' }>> {
  if (!key) throw new Error('TAVILY_API_KEY is not set');
  const response = await fetchImpl('https://api.tavily.com/search', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.any([signal ?? new AbortController().signal, AbortSignal.timeout(20_000)]),
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
    body: JSON.stringify({ query, max_results: maxResults, search_depth: 'basic', include_answer: true }),
  });
  if (!response.ok) throw new Error('Tavily search failed: ' + response.status);
  const data = await response.json() as {
    answer?: string; results?: { title?: string; url?: string; content?: string }[];
  };
  const results: SearchHit[] = (data.results ?? [])
    .filter(r => typeof r.url === 'string' && /^https?:\/\//.test(r.url))
    .map(r => ({ title: String(r.title ?? r.url), url: r.url!, snippet: String(r.content ?? '').slice(0, 500) }));
  return { name: 'web_search', result: { query, answer: data.answer ?? '', results } };
}
