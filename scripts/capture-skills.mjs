// Tavily skills for the captured venues, persisted to the knowledge graph (src/kg) and exported to artifact/skills.json.
// Real endpoints: /search and /research. Entity, Monitor and List are Tavily agent skills composed from /search; labeled as such.
// Reads TAVILY_API_KEY from .env.local (never printed). Cached per venue and skill for 6 hours.
import { readFileSync, writeFileSync } from 'node:fs';
import * as kg from '../src/kg/store.mjs';
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => /^[A-Z_]+=/.test(l)).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
const KEY = env.TAVILY_API_KEY; if (!KEY) throw new Error('TAVILY_API_KEY missing');
const api = async (path, body, method = 'POST') => { const r = await fetch('https://api.tavily.com' + path, {method, headers: {'content-type': 'application/json', authorization: 'Bearer ' + KEY}, ...(body ? {body: JSON.stringify(body)} : {})}); if (!r.ok) throw new Error(`${path} ${r.status} ${(await r.text()).slice(0, 200)}`); return r.json(); };
const search = (query, extra = {}) => api('/search', {query, search_depth: 'advanced', chunks_per_source: 3, max_results: 6, include_answer: 'basic', country: 'united states', ...extra});
const G = JSON.parse(readFileSync('artifact/graphs.json', 'utf8')), d = JSON.parse(readFileSync('artifact/places.json', 'utf8'));
const [ox, oy] = d.origin, P = d.rows.map(([name, c, x, y, addr]) => ({name, cat: d.cats[c], addr, lon: ox + x/1e5, lat: oy + y/1e5}));
const km = (a, b) => Math.hypot((a.lon - b.lon)*100.4, (a.lat - b.lat)*110.6), norm = s => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const SIX_H = 6*3600e3, host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const sentences = t => String(t).replace(/\s+/g, ' ').split(/(?<=[.!?])\s+|\s[|•·]\s/).map(s => s.trim()).filter(s => s.length > 12 && s.length < 260);
const out = {captured: new Date().toISOString(), skills: {}, research: {}, lists: []};

async function entity(v, vid) {
  const hit = kg.cached('entity', vid, SIX_H); if (hit) return hit.out;
  const t0 = Date.now(), q = `"${v.name}" ${v.address ?? ''} Miami hours open today holiday hours phone instagram`;
  const r = await search(q);
  const all = (r.results ?? []).flatMap(x => sentences(x.content).map(s => ({text: s, url: x.url})));
  const hours = all.find(s => /\b(open|hours)\b/i.test(s.text) && /\d{1,2}(:\d\d)?\s?(am|pm|a\.m\.|p\.m\.)|daily|24 hours/i.test(s.text));
  const holiday = all.find(s => /christmas|new year|holiday|thanksgiving|closed on|closure|closed for/i.test(s.text));
  const socials = [...new Set((r.results ?? []).map(x => x.url).filter(u => /instagram\.com|facebook\.com|tiktok\.com|x\.com|twitter\.com/.test(u)))].slice(0, 3);
  const o = {query: q, ms: Date.now() - t0, answer: r.answer ?? '', hours, holiday, socials, sources: (r.results ?? []).map(x => ({title: x.title, url: x.url}))};
  for (const s of o.sources) kg.source(s);
  if (hours) kg.fact(vid, {kind: 'hours', text: hours.text, url: hours.url, skill: 'entity'});
  if (holiday) kg.fact(vid, {kind: 'holiday', text: holiday.text, url: holiday.url, skill: 'entity'});
  kg.run('entity', vid, {out: o}); return o;
}
async function monitor(v, vid, g) {
  const t0 = Date.now(), r = await search(g.queries[0], {topic: 'news', time_range: 'week', include_answer: false});
  const before = new Set(g.sources.map(s => s.url)), now = (r.results ?? []).map(x => ({title: x.title, url: x.url, published: x.published_date ?? null, content: String(x.content ?? '').slice(0, 300)}));
  const o = {query: g.queries[0], ms: Date.now() - t0, baseline: G.captured, added: now.filter(x => !before.has(x.url)), kept: now.filter(x => before.has(x.url)).length};
  for (const s of o.added) { kg.source(s); kg.fact(vid, {kind: 'news', text: s.title, url: s.url, skill: 'monitor'}); }
  kg.run('monitor', vid, {out: {...o, added: o.added.map(x => x.url)}}); return o;
}
async function research(v, vid) {
  const hit = kg.cached('research', vid, SIX_H); if (hit) return hit.out;
  const input = `Plan an evening around ${v.name} (${v.address ?? ''}, Miami) for tonight, ${new Date().toDateString()}: what is on there now, one place to eat before and one place for a drink after within walking distance, and parking advice. Cite sources.`;
  const t0 = Date.now(), job = await api('/research', {input, model: 'mini'});
  for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 5000)); const s = await api('/research/' + job.request_id, null, 'GET');
    if (s.status === 'completed') { const o = {input, ms: Date.now() - t0, content: s.content, sources: (s.sources ?? []).map(x => ({title: x.title, url: x.url}))}; kg.run('research', vid, {out: o}); return o; }
    if (s.status === 'failed') throw new Error('research failed'); }
  throw new Error('research timeout');
}
async function list(ask, near) {
  const t0 = Date.now(), r = await search(ask, {max_results: 8});
  const text = (r.results ?? []).map(x => ({t: norm(x.title + ' ' + x.content), url: x.url, title: x.title}));
  const cands = P.filter(p => km(p, near) < 3 && norm(p.name).length > 5 && !/parking|atm/.test(p.cat));
  const found = new Map();
  for (const p of cands) { const n = norm(p.name); const src = text.find(x => x.t.includes(n)); if (src && !found.has(n)) found.set(n, {name: p.name, cat: p.cat, lon: p.lon, lat: p.lat, addr: p.addr, url: src.url, title: src.title}); }
  return {ask, ms: Date.now() - t0, answer: r.answer ?? '', rows: [...found.values()].slice(0, 10), sources: (r.results ?? []).map(x => ({title: x.title, url: x.url}))};
}
const pool = async (xs, n, fn) => { const q = [...xs]; await Promise.all(Array.from({length: n}, async () => { while (q.length) await fn(q.shift()); })); };
const anchor = {lon: -80.1863, lat: 25.7753};
const live = G.graphs.filter(g => g.mode !== 'offline');
await Promise.all([
  pool(live, 4, async g => {
    const v = g.venue, vid = kg.venue(v).id;
    try { const [e, m] = await Promise.all([entity(v, vid), monitor(v, vid, g)]); out.skills[v.name] = {entity: e, monitor: m}; console.log('entity+monitor', v.name, e.hours ? 'hours' : '-', e.socials.length, 'socials,', m.added.length, 'new'); }
    catch (err) { console.log('skills fail', v.name, err.message); }
  }),
  pool(['Bayfront Park', 'Kaseya Center', 'The Fillmore Miami Beach'], 3, async name => {
    const g = live.find(x => x.venue.name === name); if (!g) return; const vid = kg.venue(g.venue).id;
    try { out.research[name] = await research(g.venue, vid); console.log('research', name, out.research[name].sources.length, 'sources', Math.round(out.research[name].ms/1000) + 's'); }
    catch (err) { console.log('research fail', name, err.message); }
  }),
  pool(['late-night cafes and coffee open after 10pm near Bayfront Park downtown Miami', 'best rooftop bars downtown Miami and Brickell', 'free things to do in downtown Miami this weekend'], 3, async ask => {
    try { const l = await list(ask, anchor); out.lists.push(l); console.log('list', ask, l.rows.length, 'rows'); } catch (err) { console.log('list fail', err.message); }
  }),
]);
writeFileSync('artifact/skills.json', JSON.stringify(out));
console.log('saved artifact/skills.json');
