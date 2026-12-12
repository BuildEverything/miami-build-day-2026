'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import type { Map as MlMap, Marker } from 'maplibre-gl';
import type { Place } from '../lib/places';
import type { VenueGraph } from '../lib/venue-graph';

const QUICK = ['Kaseya Center', 'Ball & Chain', 'The Fillmore Miami Beach', 'Vizcaya Museum and Gardens'];
// Free, keyless vector basemap (OpenFreeMap); Overture divisions drawn on top.
const BASEMAP = 'https://tiles.openfreemap.org/styles/dark';

type Phase = 'idle' | 'pinned' | 'expanding' | 'done' | 'error';

export function VenueMap() {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const lib = useRef<typeof import('maplibre-gl') | null>(null);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [venue, setVenue] = useState<Place | null>(null);
  const [graph, setGraph] = useState<VenueGraph | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [timing, setTiming] = useState<{ pin?: number; graph?: number }>({});
  const [err, setErr] = useState('');
  const picked = useRef('');

  useEffect(() => {
    let live = true;
    import('maplibre-gl').then(ml => {
      if (!live || !el.current) return;
      lib.current = ml;
      const m = new ml.Map({ container: el.current, style: BASEMAP, center: [-80.2, 25.79], zoom: 11.3,
        attributionControl: { compact: true, customAttribution: 'Places © Overture Maps Foundation' } });
      m.on('load', () => {
        m.addSource('divisions', { type: 'geojson', data: '/overture/divisions.geojson' });
        m.addLayer({ id: 'div-line', type: 'line', source: 'divisions', paint: { 'line-color': '#a8e7d7', 'line-opacity': .4, 'line-width': 1.2 } });
      });
      map.current = m;
    });
    return () => { live = false; map.current?.remove(); };
  }, []);

  useEffect(() => {
    if (q.trim().length < 2 || q === picked.current) { setResults([]); return; }
    const t = setTimeout(() => fetch('/api/places?q=' + encodeURIComponent(q)).then(r => r.json())
      .then(d => setResults(d.places ?? [])), 120);
    return () => clearTimeout(t);
  }, [q]);

  const pin = (p: { lon: number; lat: number }, kind: 'venue' | 'related', label: string, onClick?: () => void) => {
    const ml = lib.current, m = map.current;
    if (!ml || !m) return;
    const node = document.createElement('button');
    node.className = 'vm-pin vm-pin-' + kind;
    node.title = label;
    node.setAttribute('aria-label', label);
    if (onClick) node.onclick = onClick;
    markers.current.push(new ml.Marker({ element: node }).setLngLat([p.lon, p.lat])
      .setPopup(new ml.Popup({ offset: 14, closeButton: false }).setText(label)).addTo(m));
  };

  async function select(p: Place) {
    const t0 = performance.now();
    markers.current.forEach(m => m.remove());
    markers.current = [];
    setResults([]); picked.current = p.name; setQ(p.name); setVenue(p); setGraph(null); setErr('');
    // Phase 1: the pin, straight from local Overture data. No network.
    pin(p, 'venue', p.name);
    map.current?.flyTo({ center: [p.lon, p.lat], zoom: 15, duration: 700 });
    setTiming({ pin: Math.round(performance.now() - t0) });
    setPhase('expanding');
    // Phase 2: Tavily knowledge-graph expansion and suggestions.
    try {
      const r = await fetch('/api/venue-graph', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p) });
      const g = await r.json() as VenueGraph & { error?: string };
      if (!r.ok) throw new Error(g.error ?? 'failed');
      setGraph(g);
      setTiming(t => ({ ...t, graph: Math.round(performance.now() - t0) }));
      const pts = [p, ...g.related.flatMap(x => (x.place ? [x.place] : []))];
      g.related.forEach(x => x.place && pin(x.place, 'related', `${x.name} · ${x.relation}`));
      if (pts.length > 1 && lib.current && map.current) {
        const b = new lib.current.LngLatBounds();
        pts.forEach(x => b.extend([x.lon, x.lat]));
        map.current.fitBounds(b, { padding: 80, maxZoom: 15.5, duration: 900 });
      }
      setPhase('done');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'failed'); setPhase('error');
    }
  }

  const fly = (p: { lon: number; lat: number }) => map.current?.flyTo({ center: [p.lon, p.lat], zoom: 16, duration: 600 });

  return (
    <div className="vm">
      <section className="vm-panel" aria-label="Venue explorer">
        <header>
          <h1>Miami venue graph</h1>
          <p className="vm-muted">Pin from Overture Maps instantly, then expand with Tavily.</p>
        </header>
        <div className="vm-search">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search 53k Miami places…" aria-label="Search places" />
          {results.length > 0 && <ul className="vm-results">
            {results.map((p, i) => <li key={i}><button onClick={() => select(p)}>
              <strong>{p.name}</strong><span>{p.category.replace(/_/g, ' ')} · {p.address}</span></button></li>)}
          </ul>}
        </div>
        {!venue && <div className="vm-chips">{QUICK.map(n => <button key={n} className="vm-chip" onClick={() =>
          fetch('/api/places?q=' + encodeURIComponent(n)).then(r => r.json()).then(d => { const p = d.places?.find((x: Place) => x.name === n) ?? d.places?.[0]; if (p) select(p); })}>{n}</button>)}</div>}

        {venue && <div className="vm-steps">
          <Step n={1} done label="Pin from Overture" detail={`${timing.pin ?? 0} ms · local, no network`} />
          <Step n={2} done={phase === 'done'} busy={phase === 'expanding'} label="Tavily knowledge graph"
            detail={phase === 'expanding' ? 'searching the web…' : graph ? `${timing.graph} ms · ${graph.sources.length} sources · ${graph.mode}` : err} />
        </div>}

        {venue && <article className="vm-card">
          <h2>{venue.name}</h2>
          <p className="vm-muted">{venue.category.replace(/_/g, ' ')} · {[venue.address, venue.locality].filter(Boolean).join(', ')}</p>
          {graph?.summary && <p>{graph.summary}</p>}
          {graph?.facts.map((f, i) => <p key={i} className="vm-fact">{f.text} {f.url && <a href={f.url} target="_blank" rel="noreferrer">source</a>}</p>)}
        </article>}

        {graph && <Graph graph={graph} onPick={fly} />}

        {graph && graph.related.length > 0 && <>
          <h3>Suggested next stops</h3>
          <div className="vm-chips">
            {graph.related.map((r, i) => <button key={i} className={'vm-chip' + (r.place ? ' vm-chip-pinned' : '')}
              onClick={() => r.place && fly(r.place)} title={r.reason}>
              {r.place ? '📍 ' : ''}{r.name} <em>{r.relation}{r.place ? ` · ${r.place.km} km` : ''}</em></button>)}
          </div>
        </>}
        {graph && graph.sources.length > 0 && <details className="vm-sources"><summary>{graph.sources.length} sources</summary>
          <ol>{graph.sources.map(s => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></li>)}</ol></details>}
        {err && <p className="error">{err}</p>}
      </section>
      <div ref={el} className="vm-map" />
    </div>
  );
}

function Step({ n, label, detail, done, busy }: { n: number; label: string; detail?: string; done?: boolean; busy?: boolean }) {
  return <div className="vm-step" data-state={done ? 'done' : busy ? 'busy' : 'idle'}>
    <span className="vm-step-n">{done ? '✓' : n}</span><div><strong>{label}</strong><small>{detail}</small></div></div>;
}

/** Radial knowledge graph: venue in the middle, related places around it, edges labelled by relation. */
function Graph({ graph, onPick }: { graph: VenueGraph; onPick: (p: { lon: number; lat: number }) => void }) {
  const W = 340, H = 250, cx = W / 2, cy = H / 2, R = 92;
  const nodes = graph.related.slice(0, 8);
  return <svg className="vm-graph" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Knowledge graph">
    {nodes.map((r, i) => {
      const a = (i / nodes.length) * Math.PI * 2 - Math.PI / 2, x = cx + Math.cos(a) * R * 1.35, y = cy + Math.sin(a) * R;
      return <g key={i} onClick={() => r.place && onPick(r.place)} style={{ cursor: r.place ? 'pointer' : 'default' }}>
        <line x1={cx} y1={cy} x2={x} y2={y} className="vm-edge" />
        <text x={(cx + x) / 2} y={(cy + y) / 2 - 3} className="vm-edge-label">{r.relation}</text>
        <circle cx={x} cy={y} r={7} className={r.place ? 'vm-node-pinned' : 'vm-node'} />
        <text x={x} y={y + (y > cy ? 19 : -11)} className="vm-node-label">{r.name.length > 22 ? r.name.slice(0, 21) + '…' : r.name}</text>
      </g>;
    })}
    <circle cx={cx} cy={cy} r={11} className="vm-node-venue" />
  </svg>;
}
