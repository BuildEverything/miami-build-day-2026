import Anthropic from '@anthropic-ai/sdk';
import { allPlaces, km, nearby, norm, resolvePlace, type Place } from './places.ts';
import { tavilySearch, type SearchHit } from './tavily.ts';

export type Source = { title: string; url: string };
export type Related = {
  name: string; relation: string; reason: string; sources: Source[];
  place: (Place & { km: number }) | null;
};
export type VenueGraph = {
  venue: Place; mode: 'claude' | 'match' | 'offline';
  summary: string; facts: { text: string; url: string }[]; related: Related[]; sources: Source[];
  queries: string[]; ms: number;
};

const where = (v: Place) => [v.address, v.locality || 'Miami', 'FL'].filter(Boolean).join(', ');

/** Phase 2: expand a pinned venue into a small knowledge graph with Tavily (+ Claude when keyed). */
export async function buildVenueGraph(venue: Place, signal?: AbortSignal): Promise<VenueGraph> {
  const started = Date.now();
  const queries = [
    `${venue.name} ${where(venue)} what's happening, events, news`,
    `best places near ${venue.name} ${venue.locality || 'Miami'} before or after a visit`,
  ];
  if (!process.env.TAVILY_API_KEY?.trim()) return offlineGraph(venue, queries, started);

  const [a, b] = await Promise.all(queries.map((q, i) =>
    tavilySearch(q, i === 0 ? { timeRange: 'month' } : {}, { signal }).catch(() => null)));
  const hits = [...(a?.result.results ?? []), ...(b?.result.results ?? [])]
    .filter((h, i, all) => all.findIndex(x => x.url === h.url) === i);
  const sources = hits.map(h => ({ title: h.title, url: h.url }));

  const extracted = process.env.ANTHROPIC_API_KEY?.trim()
    ? await claudeExtract(venue, hits, signal).catch(() => null) : null;
  const base = extracted ?? matchExtract(venue, hits);
  const related = base.related
    .map(r => {
      const p = resolvePlace(r.name, venue);
      return { ...r, place: p && norm(p.name) !== norm(venue.name) ? { ...p, km: round(km(venue, p)) } : null };
    })
    .filter((r, i, all) => all.findIndex(x => norm(x.name) === norm(r.name)) === i)
    .slice(0, 10);
  return { venue, mode: extracted ? 'claude' : 'match', summary: base.summary, facts: base.facts, related, sources,
    queries, ms: Date.now() - started };
}

const round = (n: number) => Math.round(n * 10) / 10;

type Extracted = { summary: string; facts: { text: string; url: string }[];
  related: { name: string; relation: string; reason: string; sources: Source[] }[] };

async function claudeExtract(venue: Place, hits: SearchHit[], signal?: AbortSignal): Promise<Extracted> {
  const client = new Anthropic();
  const docs = hits.map((h, i) => `[${i}] ${h.title}\n${h.url}\n${h.snippet.slice(0, 1200)}`).join('\n\n');
  const msg = await client.messages.create({
    model: process.env.VENUE_GRAPH_MODEL?.trim() || 'claude-sonnet-5-5',
    max_tokens: 2000,
    system: 'You build small, factual knowledge graphs of real places from web search results. Use only the given sources. Reply with JSON only.',
    messages: [{ role: 'user', content:
      `Venue: ${venue.name} (${venue.category}), ${where(venue)}. Today: ${new Date().toDateString()}.\n\nSources:\n${docs}\n\n` +
      'Return JSON: {"summary": one sentence of fresh, useful info about the venue, ' +
      '"facts": [{"text": short current fact (event, hours, news), "url": source url}] (max 4), ' +
      '"related": [{"name": exact name of a real nearby place, "relation": 1-3 word edge label like "next door", "pairs well", "hosts", "same owner", ' +
      '"reason": one short sentence, "source": index of the source}] (4-8 places in Miami named in the sources, not the venue itself)}' }],
  }, { signal });
  const text = msg.content.map(c => (c.type === 'text' ? c.text : '')).join('');
  const json = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as {
    summary?: string; facts?: { text?: string; url?: string }[];
    related?: { name?: string; relation?: string; reason?: string; source?: number }[] };
  return {
    summary: String(json.summary ?? ''),
    facts: (json.facts ?? []).filter(f => f.text).slice(0, 4).map(f => ({ text: String(f.text), url: String(f.url ?? '') })),
    related: (json.related ?? []).filter(r => r.name).map(r => {
      const h = hits[Number(r.source)];
      return { name: String(r.name), relation: String(r.relation ?? 'related'), reason: String(r.reason ?? ''),
        sources: h ? [{ title: h.title, url: h.url }] : [] };
    }),
  };
}

/** No Claude key: find Overture places near the venue whose names appear in the Tavily results. */
function matchExtract(venue: Place, hits: SearchHit[]): Extracted {
  const docs = hits.map(h => ({ h, text: ' ' + norm(h.title + ' ' + h.snippet) + ' ' }));
  const seen = new Set<string>([norm(venue.name)]);
  const related: Extracted['related'] = [];
  for (const p of nearby(venue, 4)) {
    const n = norm(p.name);
    if (n.length < 7 || !n.includes(' ') || seen.has(n) || GENERIC.test(p.category) || chains().has(n)) continue;
    const found = docs.filter(d => d.text.includes(' ' + n + ' '));
    if (!found.length) continue;
    seen.add(n);
    related.push({ name: p.name, relation: p.category.replace(/_/g, ' ').split(' ').slice(-2).join(' '), reason: `Named alongside ${venue.name} in ${found[0].h.title}.`,
      sources: found.slice(0, 2).map(d => ({ title: d.h.title, url: d.h.url })) });
  }
  // Sentences that name the venue, cleaned of page chrome.
  const key = norm(venue.name);
  const sentences = hits.flatMap(h => h.snippet.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/)
    .filter(t => t.length > 50 && t.length < 260 && !/[#|\[\]{}@]/.test(t) && norm(t).includes(key))
    .map(text => ({ text, url: h.url })));
  const facts = sentences.filter((f, i) => sentences.findIndex(x => x.text === f.text) === i).slice(0, 4);
  return {
    summary: facts[0]?.text ?? '',
    facts: facts.slice(1),
    related: related.slice(0, 8),
  };
}

const GENERIC = /(neighborhood|^city|region|county|historic|landmark|government|tour|travel)/;
let chainSet: Set<string> | null = null;
/** Names that occur 3+ times in the extract are chains (Domino's etc.), not useful suggestions. */
function chains() {
  if (chainSet) return chainSet;
  const counts = new Map<string, number>();
  for (const p of allPlaces()) { const n = norm(p.name); counts.set(n, (counts.get(n) ?? 0) + 1); }
  chainSet = new Set([...counts].filter(([, c]) => c >= 3).map(([n]) => n));
  return chainSet;
}

/** No Tavily key: still show the two-phase flow, using only the local Overture data. */
function offlineGraph(venue: Place, queries: string[], started: number): VenueGraph {
  const picked = new Map<string, Place>();
  for (const p of nearby(venue, 1.5).filter(p => km(venue, p) > 0.15).sort((a, b) => km(venue, a) - km(venue, b))) {
    if (norm(p.name) === norm(venue.name) || picked.has(p.category)) continue;
    picked.set(p.category, p);
    if (picked.size >= 6) break;
  }
  return {
    venue, mode: 'offline', queries, ms: Date.now() - started, sources: [],
    summary: 'Offline: add TAVILY_API_KEY to .env.local for live web results. Showing nearby Overture places.',
    facts: [],
    related: [...picked.values()].map(p => ({ name: p.name, relation: 'nearby', reason: p.category.replace(/_/g, ' '),
      sources: [], place: { ...p, km: round(km(venue, p)) } })),
  };
}
