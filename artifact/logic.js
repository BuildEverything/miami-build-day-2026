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
    if (/festival|parade|new year|beveb|event|tour|party|incb|llc|corp/i.test(p.name)) s *= .4;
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

  // Overture category -> icon id in the Pro 6 sheet (interim rules; replaced by the sheet's own mapping when it lands).
  const ICON_RULES = [
    ['pizza', /pizza/], ['burger', /burger/], ['sandwich', /sandwich|deli|hot_dog/], ['sushi', /sushi|japanese/], ['seafood', /seafood|fish/],
    ['ice-cream', /ice_cream|frozen_yogurt|dessert|gelato/], ['juice-bar', /juice|smoothie|bubble_tea/], ['bakery', /bakery|bagel|donut/],
    ['cafe', /cafe|coffee|tea_room/], ['cocktail-bar', /cocktail|wine_bar/], ['nightclub', /night|dance_club|club$/], ['bar', /bar$|_bar|pub|lounge|brewery|beer/],
    ['restaurant', /restaurant|food|bistro|grill|diner|steak|taco|eatery/],
    ['art-gallery', /gallery/], ['museum', /museum/], ['cinema', /cinema|movie/], ['live-music', /music|concert|jazz/], ['theater', /theat|performing|opera|comedy/],
    ['historic-site', /historic|monument|landmark|memorial/], ['attraction', /attraction|amusement|aquarium|zoo|tour/], ['events', /event|festival|party|wedding|banquet/], ['arts', /art/],
    ['grocery', /grocery|supermarket|market/], ['convenience-store', /convenience|gas_and_convenience/], ['clothing', /clothing|boutique|fashion|apparel/], ['shoes', /shoe/],
    ['jewelry', /jewel|watch/], ['furniture', /furniture|home_decor|interior/], ['electronics', /electronic|computer_store/], ['mobile-phone', /mobile_phone|cell/],
    ['florist', /flor|flower|garden_center/], ['hardware', /hardware|building_supply/], ['liquor-store', /liquor|wine_store|tobacco|vape/], ['shopping', /store|shop|mall|retail|outlet/],
    ['hospital', /hospital|emergency_room/], ['dentist', /dent|orthodont/], ['pharmacy', /pharmac|drugstore/], ['cardiology', /cardio/], ['mental-health', /psych|counsel|mental|neurolog/],
    ['physical-therapy', /physical_therapy|chiropract|orthoped|rehab/], ['pediatrics', /pediatric|preschool|child_care|daycare/], ['eyecare', /eye|optom|ophthal/],
    ['veterinarian', /veterin|animal_hospital/], ['pet-care', /pet/], ['clinic', /clinic|doctor|medical|surgery|dermat|care_facility|urgent|nursing|obstetric/], ['health', /health|therapy|spa_medical/],
    ['legal', /law|legal|attorney|notary/], ['consulting', /consult/], ['technology', /software|information_technology|tech/], ['computer-repair', /computer_repair|it_service/],
    ['marketing', /marketing|advertis|media/], ['printing', /print|sign/], ['property-management', /property_management/], ['real-estate', /real_estate|realtor|apartment|condo/],
    ['architecture', /architect|design/], ['engineering', /engineer/], ['bank', /bank|credit_union/], ['atm', /atm/], ['money-transfer', /money|check_cash|currency/],
    ['insurance', /insurance/], ['accounting', /account|tax|bookkeep/], ['mortgage', /mortgage|loan/], ['finance', /financ|invest|trust|wealth/],
    ['hair-salon', /hair/], ['barber', /barber/], ['nail-salon', /nail/], ['spa', /spa|massage|sauna|wellness/], ['beauty', /beauty|cosmetic|skin_care|makeup|lash|brow/], ['tattoo', /tattoo|piercing/],
    ['laundry', /laundr|dry_clean/], ['employment', /employment|staffing|recruit/], ['construction', /construct|contractor|roofing|remodel/], ['hvac', /hvac|air_condition|heating/],
    ['locksmith', /lock/], ['home-services', /home_service|plumb|electrician|clean|pest|landscap|handyman/], ['industry', /manufactur|industrial|factory|wholesale/],
    ['storage', /storage|warehouse/], ['freight', /freight|cargo|logistic|trucking/], ['shipping', /shipping|courier|delivery|moving/], ['post-office', /post_office|mail/],
    ['ev-charging', /ev_charging|charging/], ['fuel', /gas_station|fuel/], ['parking', /parking/], ['tires', /tire/], ['car-rental', /car_rental|rental/], ['car-dealer', /dealer/],
    ['auto-repair', /auto_repair|automotive_repair|body_shop|car_wash|mechanic|oil/], ['auto', /auto|car|vehicle|motorcycle/],
    ['airport', /airport|airline/], ['ferry', /ferry|boat|cruise/], ['bus', /bus_/], ['rail', /train|rail|metro|subway/], ['bicycle', /bicycle|bike/], ['transit', /transit|station|transport|taxi/],
    ['travel', /travel|tour_agen/], ['lodging', /hotel|motel|hostel|lodging|resort|inn|bed_and_breakfast|vacation/],
    ['beach', /beach/], ['marina', /marina|harbor|dock|pier/], ['playground', /playground/], ['park', /park|garden|plaza/], ['outdoors', /trail|nature|outdoor|camp/],
    ['yoga', /yoga|pilates|meditation/], ['gym', /gym|fitness|crossfit|martial|boxing/], ['sports', /sport|stadium|arena|golf|tennis|soccer|basketball|baseball|bowling|skat/],
    ['school', /school|academy|tutor/], ['university', /college|university/], ['library', /library|book/], ['church', /church|christian|baptist|catholic|methodist|pentecost/],
    ['synagogue', /synagogue|jewish/], ['mosque', /mosque|islam/], ['worship', /worship|religio|temple/], ['emergency', /police|fire_station|emergency/],
    ['government', /government|city_hall|court|embassy|dmv/], ['community', /community|social|charity|non_profit|volunteer/], ['restroom', /restroom|toilet/], ['civic', /public|civic/],
    ['office', /office|coworking|business|b2b|professional/],
  ];
  const iconCache = new Map(); let MAP = null;
  // The Pro 6 icon chat's Overture taxonomy -> icon mapping (2,302 exact + 1,486 ordered rules); interim regex rules as fallback.
  const setIconMap = (m) => { MAP = m; iconCache.clear(); };
  const byMap = (cat) => { if (!MAP) return null; if (MAP.exact[cat]) return MAP.exact[cat];
    for (const r of MAP.rules) if (r.match === 'prefix' ? cat.startsWith(r.value) : r.match === 'suffix' ? cat.endsWith(r.value) : cat.includes(r.value)) return r.icon;
    return MAP.group_fallback[groupOf(cat)] ?? null; };
  const iconOfCat = (cat) => { cat = String(cat || ''); if (iconCache.has(cat)) return iconCache.get(cat);
    let id = byMap(cat); if (!id) { id = 'place'; for (const [i, re] of ICON_RULES) if (re.test(cat)) { id = i; break; } }
    iconCache.set(cat, id); return id; };
  // Overture sometimes files a campus building under a venue category (Miami Dade College ... as music_venue): the name wins for schools.
  const iconOf = (cat, name) => name && /\b(college|university|school|academy)\b/i.test(name) && !/school_|_school|education|university|college/.test(String(cat)) ? 'university' : iconOfCat(cat);

  root.VG = { iconOf, setIconMap, ICON_RULES, W, GROUPS, groupOf, assoc, assocGroups, significance, topSignificant, rankRelated, chainCounts, km, norm, MILE };
})(typeof window !== 'undefined' ? window : globalThis);
