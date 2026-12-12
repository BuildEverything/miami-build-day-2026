import test from 'node:test';
import assert from 'node:assert/strict';
import { POST } from '../src/app/api/chat/route.ts';
import { readChat } from '../src/lib/chat-stream.ts';
import { readConfig } from '../src/lib/config.ts';
import { selectProvider } from '../src/lib/providers.ts';
import { STREAM_TYPE } from '../src/lib/contracts.ts';
import { lineSplitter, parseUnique } from '../src/lib/ndjson.ts';

process.env.ASSISTANT_PROVIDER = 'mock';
process.env.ASSISTANT_ALLOW_NETWORK = '0';

test('route streams ordered mock deltas and a typed tool result', async () => {
  const request = new Request('http://127.0.0.1/api/chat', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', text: 'red green blue' }] }),
  });
  const response = await POST(request);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const events = [];
  await readChat(response, event => events.push(event));
  assert.deepEqual(events.map(event => event.type), ['delta', 'tool', 'delta']);
  assert.deepEqual(events[1].tool, { name: 'word_count', result: { words: 3 } });
});

test('chat refuses foreign origins and invalid messages', async () => {
  for (const [origin, status] of [['https://example.invalid', 403], ['http://127.0.0.1', 400]]) {
    const response = await POST(new Request('http://127.0.0.1/api/chat', {
      method: 'POST', headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({ messages: [{ role: 'tool', text: 'example' }] }),
    }));
    assert.equal(response.status, status);
  }
});

test('bounded NDJSON handles split Unicode and rejects duplicates and truncation', async () => {
  const lines = lineSplitter();
  const bytes = new TextEncoder().encode('{"text":"é"}\n');
  assert.deepEqual(lines.push(bytes.subarray(0, 10)), []);
  assert.deepEqual(lines.push(bytes.subarray(10)), ['{"text":"é"}']);
  assert.throws(() => parseUnique('{"text":"a","text":"b"}'), /duplicate_key/);
  const response = new Response('{"type":"delta","text":"partial"}\n', { headers: { 'content-type': STREAM_TYPE } });
  await assert.rejects(readChat(response, () => {}), /interrupted/);
});

test('provider selection requires explicit opt-in and streams through an injected fetch', async () => {
  assert.deepEqual(readConfig({ ASSISTANT_API_KEY: 'unused-fixture' }), { provider: 'mock' });
  assert.throws(() => readConfig({ ASSISTANT_PROVIDER: 'openai-compatible' }));
  const config = readConfig({
    ASSISTANT_PROVIDER: 'openai-compatible', ASSISTANT_ALLOW_NETWORK: '1',
    ASSISTANT_API_URL: 'https://example.invalid/chat/completions', ASSISTANT_MODEL: 'fixture',
  });
  const provider = selectProvider(config, async (url, init) => {
    assert.equal(url, config.url);
    assert.equal(JSON.parse(init.body).stream, true);
    return new Response('data: {"choices":[{"delta":{"content":"fixture"}}]}\n\ndata: [DONE]\n\n',
      { headers: { 'content-type': 'text/event-stream' } });
  });
  const events = await Array.fromAsync(provider.stream([{ role: 'user', text: 'hello' }], new AbortController().signal));
  assert.deepEqual(events, [{ type: 'delta', text: 'fixture' }]);
});

test('Anthropic is selected when its key is present, with Tavily search only when that key is too', () => {
  assert.deepEqual(readConfig({ ANTHROPIC_API_KEY: 'fixture' }),
    { provider: 'anthropic', model: 'claude-opus-5-5', effort: 'medium', webSearch: false,
      locale: 'Miami-Dade County, Florida (Miami, Miami Beach, Hialeah and nearby)' });
  assert.equal(readConfig({ ANTHROPIC_API_KEY: 'fixture', APP_LOCALE: 'Tampa, FL' }).locale, 'Tampa, FL');
  assert.equal(readConfig({ ANTHROPIC_API_KEY: 'fixture', TAVILY_API_KEY: 'fixture' }).webSearch, true);
  assert.equal(readConfig({ ANTHROPIC_API_KEY: 'fixture', ASSISTANT_PROVIDER: 'mock' }).provider, 'mock');
  assert.throws(() => readConfig({ ASSISTANT_PROVIDER: 'anthropic' }));
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: 'fixture', ANTHROPIC_EFFORT: 'turbo' }));
});

test('Tavily search sends local filters and extract retries failures with advanced depth', async () => {
  const { tavilySearch, tavilyExtract } = await import('../src/lib/tavily.ts');
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body });
    if (url.endsWith('/search')) return Response.json({ results: [
      { title: 'Outage map', url: 'https://www.fpl.com/outages', content: 'x' }, { title: 'bad', url: 'javascript:1' }] });
    return Response.json(body.extract_depth === 'basic'
      ? { results: [{ url: 'https://a.test/', raw_content: 'A' }], failed_results: [{ url: 'https://b.test/' }] }
      : { results: [{ url: 'https://b.test/', raw_content: 'B' }] });
  };
  const search = await tavilySearch('power outages Miami', { timeRange: 'day', includeDomains: ['fpl.com'] },
    { key: 'fixture', fetchImpl });
  assert.equal(calls[0].body.country, 'united states');
  assert.equal(calls[0].body.time_range, 'day');
  assert.deepEqual(calls[0].body.include_domains, ['fpl.com']);
  assert.deepEqual(search.result.results.map(r => r.url), ['https://www.fpl.com/outages']);
  const { tool, pages } = await tavilyExtract(['https://a.test/', 'https://b.test/'], undefined, { key: 'fixture', fetchImpl });
  assert.deepEqual(calls.slice(1).map(c => c.body.extract_depth), ['basic', 'advanced']);
  assert.deepEqual(pages.map(p => p.content), ['A', 'B']);
  assert.deepEqual(tool.result, { read: ['https://a.test/', 'https://b.test/'], failed: [] });
});
