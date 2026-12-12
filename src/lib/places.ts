import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** One Overture Maps place from the local Miami extract (release 2026-11-18.0). */
export type Place = { name: string; category: string; lon: number; lat: number; address: string; locality: string };

type Row = [string, string, number, number, string, string];
let cache: Place[] | null = null;

export function allPlaces(): Place[] {
  if (cache) return cache;
  const raw = JSON.parse(readFileSync(join(process.cwd(), 'src/data/miami-places.json'), 'utf8')) as { places: Row[] };
  cache = raw.places.map(([name, category, lon, lat, address, locality]) => ({ name, category, lon, lat, address, locality }));
  return cache;
}

export const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(the|at|of|miami|fl)\b/g, ' ').replace(/\s+/g, ' ').trim();

export function km(a: { lon: number; lat: number }, b: { lon: number; lat: number }) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** Name search: every query token must prefix a word in the name; shorter names rank first. */
export function searchPlaces(q: string, limit = 12): Place[] {
  const tokens = norm(q).split(' ').filter(Boolean);
  if (!tokens.length) return [];
  const hits: Place[] = [];
  for (const p of allPlaces()) {
    const words = norm(p.name).split(' ');
    if (tokens.every(t => words.some(w => w.startsWith(t)))) hits.push(p);
  }
  return hits.sort((a, b) => a.name.length - b.name.length).slice(0, limit);
}

/** Resolve a free-text place name (from the web) to the nearest matching Overture place. */
export function resolvePlace(name: string, near: { lon: number; lat: number }, maxKm = 15): Place | null {
  const n = norm(name);
  if (n.length < 3) return null;
  let best: Place | null = null, bestScore = Infinity;
  for (const p of allPlaces()) {
    const pn = norm(p.name);
    const exact = pn === n, contains = !exact && n.length >= 5 && (pn.includes(n) || (pn.length >= 6 && n.includes(pn)));
    if (!exact && !contains) continue;
    const d = km(near, p);
    if (d > maxKm) continue;
    const score = d + (exact ? 0 : 3) + Math.abs(pn.length - n.length) * 0.05;
    if (score < bestScore) { best = p; bestScore = score; }
  }
  return best;
}

export function nearby(center: { lon: number; lat: number }, radiusKm: number) {
  return allPlaces().filter(p => km(center, p) <= radiusKm);
}
