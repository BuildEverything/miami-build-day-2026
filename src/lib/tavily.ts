import type { ToolResult } from './contracts.ts';

export type SearchHit = { title: string; url: string; snippet: string };
export type SearchOptions = {
  timeRange?: 'day' | 'week' | 'month' | 'year';
  topic?: 'general' | 'news';
  includeDomains?: string[];
  excludeDomains?: string[];
};
type Call = { signal?: AbortSignal; key?: string; fetchImpl?: typeof fetch };

const API = 'https://api.tavily.com';
const MAX_EXTRACT_CHARS = 8000;

async function post<T>(path: string, body: unknown, { signal, key = process.env.TAVILY_API_KEY, fetchImpl = fetch }: Call,
  timeoutMs: number): Promise<T> {
  if (!key) throw new Error('TAVILY_API_KEY is not set');
  const response = await fetchImpl(API + path, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.any([signal ?? new AbortController().signal, AbortSignal.timeout(timeoutMs)]),
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Tavily ${path} failed: ${response.status}`);
  return await response.json() as T;
}

const isHttp = (url: unknown): url is string => typeof url === 'string' && /^https?:\/\//.test(url);

/** Tavily search, biased to the US and tuned for precise, local, recent results. */
export async function tavilySearch(query: string, options: SearchOptions = {}, call: Call = {}):
  Promise<Extract<ToolResult, { name: 'web_search' }>> {
  const data = await post<{ results?: { title?: string; url?: string; content?: string }[] }>('/search', {
    query,
    search_depth: 'advanced',
    chunks_per_source: 3,
    max_results: 6,
    country: 'united states',
    topic: options.topic ?? 'general',
    ...(options.timeRange ? { time_range: options.timeRange } : {}),
    ...(options.includeDomains?.length ? { include_domains: options.includeDomains } : {}),
    ...(options.excludeDomains?.length ? { exclude_domains: options.excludeDomains } : {}),
  }, call, 30_000);
  const results: SearchHit[] = (data.results ?? []).filter(r => isHttp(r.url))
    .map(r => ({ title: String(r.title || r.url), url: r.url!, snippet: String(r.content ?? '').slice(0, 1500) }));
  return { name: 'web_search', result: { query, answer: '', results } };
}

export type ExtractedPage = { url: string; content: string };

/** Tavily extract: read specific pages. Retries failures once with advanced depth (JS-heavy pages). */
export async function tavilyExtract(urls: string[], query?: string, call: Call = {}):
  Promise<{ tool: Extract<ToolResult, { name: 'web_extract' }>; pages: ExtractedPage[] }> {
  type Response = { results?: { url?: string; raw_content?: string }[]; failed_results?: { url?: string }[] };
  const run = (targets: string[], depth: 'basic' | 'advanced') => post<Response>('/extract', {
    urls: targets, extract_depth: depth, format: 'markdown',
    ...(query ? { query, chunks_per_source: 5 } : {}),
  }, call, 60_000);
  const pages = new Map<string, string>();
  const collect = (data: Response) => {
    for (const r of data.results ?? []) {
      if (isHttp(r.url) && r.raw_content) pages.set(r.url, r.raw_content.slice(0, MAX_EXTRACT_CHARS));
    }
  };
  collect(await run(urls, 'basic'));
  const missing = urls.filter(url => !pages.has(url));
  if (missing.length) collect(await run(missing, 'advanced').catch(() => ({})));
  const read = [...pages].map(([url, content]) => ({ url, content }));
  return {
    pages: read,
    tool: { name: 'web_extract', result: { read: read.map(p => p.url), failed: urls.filter(u => !pages.has(u)) } },
  };
}
