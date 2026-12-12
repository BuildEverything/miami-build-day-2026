import test from "node:test";
import assert from "node:assert/strict";
import { buildStyle, tokensFromComputedStyle, resultsToGeoJSON, TOKEN_DEFAULTS, EMPTY_FC, ATTRIBUTION } from "../src/optional/maps/style.js";

const paint = (style, id, key) => style.layers.find((l) => l.id === id).paint[key];

test("skin tokens drive colours", () => {
  const s = buildStyle({ tokens: { surface: "#111111", accent: "#ff00ff", water: "#002233" } });
  assert.equal(paint(s, "background", "background-color"), "#111111");
  assert.equal(paint(s, "places-suggested", "circle-color"), "#ff00ff");
  assert.equal(paint(s, "water", "fill-color"), "#002233");
});

test("defaults fill missing tokens", () => {
  assert.equal(paint(buildStyle(), "roads", "line-color"), TOKEN_DEFAULTS.muted);
});

test("no glyphs, sprites or symbol layers (no font server fetch)", () => {
  const s = buildStyle();
  assert.equal(s.glyphs, undefined);
  assert.equal(s.sprite, undefined);
  assert.ok(s.layers.every((l) => l.type !== "symbol"));
});

test("geojson sources are same-origin; places start empty", () => {
  const s = buildStyle();
  assert.match(s.sources.base.data, /^\/map\/data\//);
  assert.match(s.sources.divisions.data, /^\/map\/data\//);
  assert.deepEqual(s.sources.places.data, EMPTY_FC);
});

test("pmtiles mode uses a local archive with source layers", () => {
  const s = buildStyle({ pmtilesUrl: "/tiles/harbor-vale.pmtiles" });
  assert.equal(s.sources.base.url, "pmtiles:///tiles/harbor-vale.pmtiles");
  for (const [id, layer] of [["roads", "roads"], ["water", "water"], ["buildings", "buildings"], ["land-green", "land_use"]]) {
    assert.equal(s.layers.find((l) => l.id === id)["source-layer"], layer, id);
  }
  assert.ok(!buildStyle().layers.some((l) => l.id === "buildings"), "geojson mode has no building layer");
});

test("third-party URLs are refused", () => {
  assert.throws(() => buildStyle({ dataBase: "https://tiles.example.com" }));
  assert.throws(() => buildStyle({ pmtilesUrl: "//cdn.example.com/x.pmtiles" }));
});

test("tokens read from CSS custom properties", () => {
  const cs = { getPropertyValue: (v) => ({ "--accent": " #abcdef ", "--surface": "" })[v] ?? "" };
  const t = tokensFromComputedStyle(cs);
  assert.equal(t.accent, "#abcdef");
  assert.equal(t.surface, TOKEN_DEFAULTS.surface);
});

test("results become point features", () => {
  const fc = resultsToGeoJSON([{ id: "a", name: "A", lon: 1, lat: 2 }]);
  assert.deepEqual(fc.features[0].geometry.coordinates, [1, 2]);
  assert.equal(fc.features[0].properties.id, "a");
});

test("areas and links are drawn from empty sources the app fills", () => {
  const s = buildStyle({ tokens: { accent: "#ff00ff" } });
  for (const src of ["areas", "links"]) assert.deepEqual(s.sources[src].data.features, []);
  assert.equal(s.layers.find((l) => l.id === "area-fill").source, "areas");
  assert.equal(s.layers.find((l) => l.id === "link-line").source, "links");
  // Results sit above everything the user drags.
  const ids = s.layers.map((l) => l.id);
  assert.ok(ids.indexOf("link-line") < ids.indexOf("places-suggested"));
});

test("areaDisc is a closed ring around the coarse cell, never the raw point", async () => {
  const { areaDisc, coarseCell } = await import("../src/optional/maps/style.js");
  const c = coarseCell([-116.2034, 43.6171]);
  assert.deepEqual(c, [-116.205, 43.615]);
  const ring = areaDisc([-116.2034, 43.6171]).geometry.coordinates[0];
  assert.deepEqual(ring[0], ring.at(-1));
  assert.ok(ring.length > 24);
});

test("attribution credits Overture and OpenStreetMap (ODbL)", () => {
  assert.match(ATTRIBUTION, /Overture Maps Foundation/);
  assert.match(ATTRIBUTION, /OpenStreetMap contributors/);
});
