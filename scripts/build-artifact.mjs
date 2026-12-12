// Builds the shareable, keyless demo in ./artifact from the local Overture extract and
// Tavily graphs captured from the running local app (npm run dev).
import { readFileSync, writeFileSync } from 'node:fs';

const { places } = JSON.parse(readFileSync('src/data/miami-places.json', 'utf8'));
const cats = [...new Set(places.map(p => p[1]))];
const ci = new Map(cats.map((c, i) => [c, i]));
// [name, categoryIndex, lon*1e5 offset, lat*1e5 offset, address]
const rows = places.map(([n, c, lon, lat, a]) => [n, ci.get(c), Math.round((lon + 80.32) * 1e5), Math.round((lat - 25.70) * 1e5), a]);
writeFileSync('artifact/places.json', JSON.stringify({ origin: [-80.32, 25.70], cats, rows }));

const divisions = JSON.parse(readFileSync('public/overture/divisions.geojson', 'utf8'));
const base = process.env.APP_URL ?? 'http://127.0.0.1:4317';
const QUICK = ['Kaseya Center', 'Ball & Chain', 'The Fillmore Miami Beach', 'Vizcaya Museum and Gardens'];
const graphs = [];
for (const name of QUICK) {
  const { places: hits } = await (await fetch(`${base}/api/places?q=${encodeURIComponent(name)}`)).json();
  const v = hits.find(p => p.name === name) ?? hits[0];
  const g = await (await fetch(`${base}/api/venue-graph`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(v) })).json();
  graphs.push(g);
  console.log(name, g.mode, g.related?.length, 'related', g.sources?.length, 'sources');
}
writeFileSync('artifact/graphs.json', JSON.stringify({ captured: new Date().toISOString(), graphs, divisions }));
