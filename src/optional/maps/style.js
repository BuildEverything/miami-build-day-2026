// Stylized MapLibre style built from skin tokens. Pure: no DOM, no network.
// No symbol/text layers, so no glyph server is ever fetched.

export const TOKEN_DEFAULTS = Object.freeze({
  surface: "#0f1720",
  surfaceRaised: "#16212c",
  ink: "#e8eef3",
  muted: "#a4aeb9",
  accent: "#5cd3e6",
  accentLine: "rgba(92, 211, 230, 0.28)",
  water: "#12303d",
});

// Skin CSS custom properties -> token keys.
export const CSS_VARS = Object.freeze({
  surface: "--surface",
  surfaceRaised: "--surface-raised",
  ink: "--ink",
  muted: "--muted",
  accent: "--accent",
  accentLine: "--accent-line",
  water: "--map-water",
});

export function tokensFromComputedStyle(cs) {
  const out = { ...TOKEN_DEFAULTS };
  for (const [key, cssVar] of Object.entries(CSS_VARS)) {
    const v = cs && typeof cs.getPropertyValue === "function" ? cs.getPropertyValue(cssVar).trim() : "";
    if (v) out[key] = v;
  }
  return out;
}

/**
 * @param {object} opts
 * @param {object} [opts.tokens]  skin tokens (merged over defaults)
 * @param {string} [opts.dataBase] base URL for GeoJSON layers (same origin)
 * @param {string} [opts.pmtilesUrl] if set, base/roads come from a local PMTiles archive
 */
export function buildStyle({ tokens = {}, dataBase = "/map/data", pmtilesUrl = null } = {}) {
  const t = { ...TOKEN_DEFAULTS, ...tokens };
  for (const url of [dataBase, pmtilesUrl]) {
    if (url && (!url.startsWith("/") || url.startsWith("//") || /[\\\s]/.test(url))) {
      throw new Error("map sources must be same-origin paths, never third-party URLs");
    }
  }
  const geo = (name) => ({ type: "geojson", data: `${dataBase}/${name}.geojson` });
  // Places are not a full layer: the component fills this source with results only.
  const results = { type: "geojson", data: EMPTY_FC };
  const sources = pmtilesUrl
    ? { base: { type: "vector", url: `pmtiles://${pmtilesUrl}`, attribution: ATTRIBUTION }, divisions: geo("divisions"), places: results }
    : { base: geo("base"), divisions: geo("divisions"), places: results };
  sources.areas = { type: "geojson", data: EMPTY_FC };
  sources.links = { type: "geojson", data: EMPTY_FC };
  sources.ripple = { type: "geojson", data: EMPTY_FC };
  const fromBase = (layer) => (pmtilesUrl ? { source: "base", "source-layer": layer } : { source: "base" });
  const vectorOnly = (layer) => (pmtilesUrl ? [layer] : []);

  return {
    version: 8,
    name: "overture-core-stylized",
    sources,
    layers: [
      { id: "background", type: "background", paint: { "background-color": t.surface } },
      { id: "division-fill", type: "fill", source: "divisions", filter: ["==", ["get", "subtype"], "locality"],
        paint: { "fill-color": t.surfaceRaised, "fill-opacity": 0.6 } },
      ...vectorOnly({ id: "land-green", type: "fill", ...fromBase("land_use"),
        filter: ["in", ["get", "subtype"], ["literal", ["park", "recreation", "golf", "cemetery", "agriculture", "protected"]]],
        paint: { "fill-color": t.accent, "fill-opacity": 0.06 } }),
      { id: "water", type: "fill", ...fromBase("water"),
        ...(pmtilesUrl ? { filter: ["==", ["geometry-type"], "Polygon"] } : { filter: ["==", ["get", "class"], "water"] }),
        paint: { "fill-color": t.water } },
      ...vectorOnly({ id: "waterways", type: "line", ...fromBase("water"), filter: ["==", ["geometry-type"], "LineString"],
        paint: { "line-color": t.water, "line-width": 1.5 } }),
      ...vectorOnly({ id: "buildings", type: "fill", ...fromBase("buildings"), minzoom: 14,
        paint: { "fill-color": t.muted, "fill-opacity": 0.12 } }),
      { id: "division-line", type: "line", source: "divisions", paint: { "line-color": t.accentLine, "line-width": 1 } },
      {
        id: "roads", type: "line", ...fromBase("roads"),
        filter: ["==", ["geometry-type"], "LineString"],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": t.muted,
          "line-opacity": 0.55,
          "line-width": ["match", ["get", "class"], ["motorway", "trunk"], 3.5, ["primary", "secondary"], 2.5, "tertiary", 1.5, 0.8],
        },
      },
      { id: "area-fill", type: "fill", source: "areas", paint: { "fill-color": t.accent, "fill-opacity": 0.2 } },
      { id: "area-edge", type: "line", source: "areas",
        paint: { "line-color": t.accent, "line-width": 2, "line-dasharray": [2, 1.5], "line-opacity": 0.95 } },
      { id: "ripple-line", type: "line", source: "ripple",
        paint: { "line-color": t.accent, "line-width": 2, "line-opacity": 0 } },
      { id: "link-glow", type: "line", source: "links", layout: { "line-cap": "round" },
        paint: { "line-color": t.accent, "line-width": 8, "line-opacity": 0.18, "line-blur": 4 } },
      { id: "link-line", type: "line", source: "links", layout: { "line-cap": "round" },
        paint: { "line-color": t.accent, "line-width": 2.5 } },
      // Soft halo under the HTML pins; the pins themselves are DOM markers.
      {
        id: "places-suggested", type: "circle", source: "places",
        paint: { "circle-radius": 16, "circle-color": t.accent, "circle-opacity": 0.16, "circle-blur": 0.6 },
      },
    ],
  };
}

// Use coarse cells when the map needs approximate locations.
export const COARSE_STEP_DEG = 0.01;
export function coarseCell([lon, lat], step = COARSE_STEP_DEG) {
  const snap = (v) => Math.round((Math.floor(v / step) + 0.5) * step * 1e6) / 1e6;
  return [snap(lon), snap(lat)];
}

/** A ~1.2 km disc around the coarse cell centre, as a GeoJSON polygon feature. */
export function areaDisc(point, radiusM = 1200, steps = 48) {
  const [lon, lat] = coarseCell(point);
  const dLat = radiusM / 111320, dLon = dLat / Math.cos((lat * Math.PI) / 180);
  const ring = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    ring.push([lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  ring[steps] = ring[0];
  return { type: "Feature", geometry: { type: "Polygon", coordinates: [ring] }, properties: {} };
}

export const ATTRIBUTION = "© Overture Maps Foundation · © OpenStreetMap contributors (ODbL)";
export const EMPTY_FC = Object.freeze({ type: "FeatureCollection", features: [] });

/** Results (objects with id, name, lon, lat) as the GeoJSON the places source draws. */
export function resultsToGeoJSON(places) {
  return {
    type: "FeatureCollection",
    features: places.map((p) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [p.lon, p.lat] },
      properties: { id: p.id, name: p.name },
    })),
  };
}
