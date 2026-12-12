// Long-horizon venue knowledge graph: append-only JSONL under data/kg (venues, facts, sources, relations, runs).
// Clean boundary: this module is the only reader/writer, so the store can move to a data orchestration platform later.
import { appendFileSync, existsSync, readFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const DIR = process.env.KG_DIR ?? 'data/kg';
mkdirSync(DIR, { recursive: true });
export const id = (...parts) => createHash('sha1').update(parts.join('|')).digest('hex').slice(0, 16);
const file = kind => `${DIR}/${kind}.jsonl`;
export function put(kind, rec) { const r = { ...rec, at: rec.at ?? new Date().toISOString() }; appendFileSync(file(kind), JSON.stringify(r) + '\n'); return r; }
export function all(kind) { return existsSync(file(kind)) ? readFileSync(file(kind), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []; }
/** Latest record per id (records are append-only; newer wins). */
export function latest(kind) { const m = new Map(); for (const r of all(kind)) m.set(r.id, r); return m; }
/** Cache: reuse a skill run for this venue when it is younger than maxAgeMs. */
export function cached(skill, venueId, maxAgeMs) {
  const runs = all('runs').filter(r => r.skill === skill && r.venue === venueId);
  const last = runs.at(-1); return last && Date.now() - Date.parse(last.at) < maxAgeMs ? last : null;
}
export function venue(v) { return put('venues', { id: id(v.name, v.lon.toFixed(4), v.lat.toFixed(4)), name: v.name, category: v.category ?? v.cat, lon: v.lon, lat: v.lat, address: v.address ?? v.addr ?? null }); }
export function source(s) { return put('sources', { id: id(s.url), url: s.url, title: s.title ?? null, published: s.published ?? null }); }
export function fact(venueId, f) { return put('facts', { id: id(venueId, f.kind, f.text), venue: venueId, kind: f.kind, text: f.text, source: f.url ? id(f.url) : null, skill: f.skill }); }
export function relation(a, b, kind, why) { return put('relations', { id: id(a, b, kind), from: a, to: b, kind, why }); }
export function run(skill, venueId, payload) { return put('runs', { id: id(skill, venueId, Date.now()), skill, venue: venueId, ...payload }); }
