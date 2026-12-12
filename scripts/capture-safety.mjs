// Safe exchange zones: Tavily search for official police "safe exchange zone" programs in Miami-Dade, matched to Overture police places.
// Writes artifact/safety.json. Reads TAVILY_API_KEY from .env.local (never printed).
import { readFileSync, writeFileSync } from 'node:fs';
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => /^[A-Z_]+=/.test(l)).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
const search = async (query) => (await (await fetch('https://api.tavily.com/search', {method: 'POST', headers: {'content-type': 'application/json', authorization: 'Bearer ' + env.TAVILY_API_KEY},
  body: JSON.stringify({query, search_depth: 'advanced', max_results: 8, chunks_per_source: 3, include_answer: 'basic', country: 'united states'})})).json());
const d = JSON.parse(readFileSync('artifact/places.json', 'utf8')), [ox, oy] = d.origin;
const police = d.rows.map(([name, c, x, y, addr]) => ({name, cat: d.cats[c], addr, lon: ox + x/1e5, lat: oy + y/1e5})).filter(p => /police|sheriff|law_enforcement/.test(p.cat));
const qs = ['Miami police department safe exchange zone custody exchange internet purchase location', 'Miami-Dade police safe exchange zone video surveillance parking lot', 'Miami Beach police safe exchange zone'];
const out = {captured: new Date().toISOString(), queries: qs, zones: [], sources: []};
for (const q of qs) {
  const r = await search(q);
  for (const x of r.results ?? []) {
    out.sources.push({title: x.title, url: x.url, published: x.published_date ?? null});
    const t = (x.title + ' ' + x.content).toLowerCase();
    if (!/safe (exchange|trade|transaction) zone|safe exchange|exchange zone/.test(t)) continue;
    for (const p of police) { const words = p.name.toLowerCase().split(/\W+/).filter(w => w.length > 4 && !/police|department|station|miami|district/.test(w));
      const num = (p.addr ?? '').match(/^\d+/)?.[0];
      if (num && t.includes(num + ' ') && /miami/.test(t) && !/boynton|dade city|tampa/.test(t)) out.zones.push({place: p.name, addr: p.addr, lon: p.lon, lat: p.lat, url: x.url, title: x.title, recorded: /camera|video|surveil|record/.test(t), lit: /lit|lighting|24\/7|24 hours/.test(t), published: x.published_date ?? null, text: (x.content.match(/[^.]*safe[^.]*exchange[^.]*\./i) ?? [''])[0].slice(0, 240)}); }
  }
  console.log(q, '->', (r.results ?? []).length, 'results');
}
const seen = new Set(); out.zones = out.zones.filter(z => !seen.has(z.place + z.addr) && seen.add(z.place + z.addr));
writeFileSync('artifact/safety.json', JSON.stringify(out)); console.log('zones', out.zones.length, out.zones.map(z => z.place).join('; '));
