// Shared venue logic: category groups, association matrix, significance ranking.
// Loaded by the page (window.VG) and by scripts/build-artifact.mjs (globalThis.VG).
(function (root) {
  // Overture taxonomy.primary -> broad group, first match wins.
  const GROUPS = [
    ['arts', /museum|gallery|theat(er|re)$|theatre|music_venue|performing|cinema|concert|opera|art_|arts|cultural|landmark|historic|monument|aquarium|zoo|attraction/],
    ['sports', /stadium|arena|(^|_)sport|golf|tennis|marina|bowling|skat|martial|gym|fitness|yoga|pilates/],
    ['outdoors', /park|beach|garden|trail|playground|plaza|waterfront|nature|botanical|pier/],
    ['nightlife', /bar$|_bar|pub|lounge|night|club|brewery|winery|cocktail|karaoke|hookah/],
    ['food', /restaurant|cafe|coffee|bakery|food|pizza|burger|taco|sushi|ice_cream|dessert|juice|smoothie|deli|sandwich|bistro|grill|diner|steak|seafood|tea_|donut/],
    ['lodging', /hotel|motel|hostel|lodging|resort|inn|bed_and_breakfast|vacation/],
    ['shopping', /store|shop|boutique|mall|market|outlet|retail|florist|jewel|shopping/],
    ['transit', /station|airport|transit|bus_|train|parking|ferry|rental|metromover/],
    ['education', /school|college|university|library|academy|education|preschool|tutor/],
    ['religion', /worship|church|temple|synagogue|mosque|religious/],
    ['health', /health|clinic|hospital|doctor|dental|medical|pharmacy|therapy|care|surgery|dermat|cardio|neuro|pediatric|nursing|chiropract|optomet|veterin|psych|counsel/],
    ['civic', /government|police|fire_|post_office|community|social|charity|city_hall|court|embassy/],
    ['finance', /bank|atm|financ|insurance|mortgage|tax|account|credit|money|invest|trust/],
    ['auto', /auto|car_|gas_station|tire|vehicle|motorcycle/],
  ];
  const groupOf = (cat) => { cat = String(cat || ''); if (/(store|stores)$|_store_/.test(cat)) return 'shopping'; for (const [g, re] of GROUPS) if (re.test(cat)) return g; return 'services'; };

  // How likely a visitor at one kind of place cares about another kind nearby (0..1, symmetric).
  const A = {
    'food|food': .7, 'food|nightlife': .85, 'food|arts': .7, 'food|outdoors': .6, 'food|lodging': .55, 'food|shopping': .5, 'food|sports': .55,
    'nightlife|nightlife': .7, 'nightlife|arts': .75, 'nightlife|lodging': .55, 'nightlife|sports': .5, 'nightlife|outdoors': .35,
    'arts|arts': .85, 'arts|outdoors': .7, 'arts|shopping': .45, 'arts|lodging': .45, 'arts|education': .35, 'arts|sports': .35,
    'outdoors|outdoors': .7, 'outdoors|sports': .65, 'outdoors|lodging': .45, 'outdoors|shopping': .35,
    'shopping|shopping': .55, 'shopping|lodging': .35, 'lodging|lodging': .3, 'lodging|transit': .5, 'sports|sports': .6,
    'transit|arts': .3, 'transit|sports': .4, 'transit|food': .25,
  };
  const assocGroups = (a, b) => A[a + '|' + b] ?? A[b + '|' + a] ?? (a === b ? .3 : .05);
  const assoc = (catA, catB) => Math.min(1, assocGroups(groupOf(catA), groupOf(catB)) + (catA === catB ? .1 : 0));

  // Significance for a visitor: kind of place, iconic categories, not a chain, closer is better.
  const W = { arts: 1, sports: .9, outdoors: .85, nightlife: .8, food: .65, lodging: .55, shopping: .45, transit: .35, education: .35, religion: .3, civic: .25, health: .1, finance: .05, auto: .05, services: .05 };
  const ICONIC = /stadium|arena|museum|music_venue|theat|landmark|aquarium|zoo|beach|park$|performing|concert/;
  const MILE = 1.609;
  const km = (a, b) => { const r = Math.PI / 180, dl = (b.lat - a.lat) * r, dn = (b.lon - a.lon) * r; const h = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
  const norm = s => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

  function significance(p, center, chainCount) {
    const d = km(center, p);
    if (d > MILE) return 0;
    const g = groupOf(p.cat);
    let s = W[g] + (ICONIC.test(p.cat) ? .35 : 0);
    if ((chainCount.get(norm(p.name)) ?? 1) >= 3) s *= .35;
    if (p.name.length < 4 || /^\d/.test(p.name)) s *= .5;
    if (/festival|parade|new year|eve|event|tour|party|inc|llc|corp/i.test(p.name)) s *= .4;
    return s * (1 - .35 * d / MILE);
  }

  /** Top N significant places within one mile, at most 3 per group so the list stays varied. */
  function topSignificant(places, center, chainCount, n = 10) {
    const near = places.filter(p => Math.abs(p.lat - center.lat) < .016 && Math.abs(p.lon - center.lon) < .018);
    const scored = near.map(p => ({ p, s: significance(p, center, chainCount) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
    const per = {}, out = [], seen = new Set();
    for (const { p, s } of scored) {
      const g = groupOf(p.cat), k = norm(p.name);
      if ((per[g] ?? 0) >= 3 || seen.has(k) || out.some(o => km(o, p) < .04)) continue;
      per[g] = (per[g] ?? 0) + 1; seen.add(k); out.push({ ...p, score: s });
      if (out.length >= n) break;
    }
    return out;
  }

  /** Rank candidates for a selected venue: association x distance decay, boosted when the web named them. */
  function rankRelated(venue, candidates, mentioned = new Set()) {
    return candidates.map(c => {
      const d = km(venue, c);
      const p = assoc(venue.cat, c.cat) * Math.exp(-d / 1.2) * (mentioned.has(norm(c.name)) ? 1.6 : 1);
      return { ...c, km: Math.round(d * 10) / 10, prob: Math.min(.99, p) };
    }).sort((a, b) => b.prob - a.prob);
  }

  function chainCounts(places) { const m = new Map(); for (const p of places) { const k = norm(p.name); m.set(k, (m.get(k) ?? 0) + 1); } return m; }

  root.VG = { W, GROUPS, groupOf, assoc, assocGroups, significance, topSignificant, rankRelated, chainCounts, km, norm, MILE };
})(typeof window !== 'undefined' ? window : globalThis);
