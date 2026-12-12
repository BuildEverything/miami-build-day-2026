// Overture x Tavily: nearest Overture parking to each captured venue, then a live Tavily search on that spot.
// Writes artifact/parking.json. Reads TAVILY_API_KEY from .env.local (never printed).
import { readFileSync, writeFileSync } from 'node:fs';
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => /^[A-Z_]+=/.test(l)).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
const key = env.TAVILY_API_KEY; if (!key) throw new Error('TAVILY_API_KEY missing');
const d = JSON.parse(readFileSync('artifact/places.json', 'utf8')), G = JSON.parse(readFileSync('artifact/graphs.json', 'utf8'));
const [ox, oy] = d.origin, km = (a, b) => Math.hypot((a.lon - b.lon)*111.32*Math.cos(a.lat*Math.PI/180), (a.lat - b.lat)*110.57);
const lots = d.rows.map(([name, c, x, y, addr]) => ({name, cat: d.cats[c], addr, lon: ox + x/1e5, lat: oy + y/1e5})).filter(p => /^parking/.test(p.cat));
const out = {captured: new Date().toISOString(), source: 'Overture Maps places (parking) + Tavily search', venues: {}};
for (const g of G.graphs) {
  const v = g.venue, near = lots.map(p => ({...p, km: km(v, p)})).filter(p => p.km < 1.2).sort((a, b) => a.km - b.km);
  if (!near.length) { out.venues[v.name] = null; console.log(v.name, '-> no Overture parking within 1.2 km'); continue; }
  const p = near[0], query = `${p.name} ${p.addr ?? ''} Miami parking rates hours event parking near ${v.name}`;
  const t0 = Date.now();
  const r = await fetch('https://api.tavily.com/search', {method: 'POST', headers: {'content-type': 'application/json', authorization: 'Bearer ' + key},
    body: JSON.stringify({query, search_depth: 'advanced', max_results: 5, include_answer: 'basic', country: 'united states'})});
  if (!r.ok) { console.log(v.name, 'tavily', r.status); continue; }
  const j = await r.json();
  out.venues[v.name] = {lot: {...p, km: Math.round(p.km*100)/100}, alternatives: near.slice(1, 3).map(x => ({name: x.name, km: Math.round(x.km*100)/100})), query, ms: Date.now() - t0,
    answer: j.answer ?? '', results: (j.results ?? []).map(x => ({title: x.title, url: x.url, content: String(x.content ?? '').slice(0, 600)}))};
  console.log(v.name, '->', p.name, p.km.toFixed(2), 'km,', (j.results ?? []).length, 'results', j.answer ? '+answer' : '');
}
writeFileSync('artifact/parking.json', JSON.stringify(out));
