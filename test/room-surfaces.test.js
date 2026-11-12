import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { buildRoomSurfaces, normalizeSurfaces, SURFACE_DEFAULTS } from '../src/cabinets/surfaces.js';
import { importCatalog } from '../src/catalog/catalog.js';

const raw = () => JSON.parse(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const sinkCatalog = () => {
  const c = raw();
  c.products.find((p) => p.sku === 'B-STD').sink = { bowls: 1 };            // every B-STD is a sink base in this catalog
  c.products.push({ ...c.products.find((p) => p.sku === 'B-STD'), sku: 'B-PLAIN', name: 'Base, no sink', sink: undefined });
  return importCatalog(JSON.stringify(c));
};
const catalog = importCatalog(JSON.stringify(raw()));
const std = (w) => ({ width: w, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } });
const LS = { width: 33, height: 34.5, depth: 33, options: { doorStyle: 'shaker', finish: 'white' } };
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const room = (cat = catalog, w = 12, d = 10) => { const app = createApp({ catalog: cat }); app.newRoom(w, d); return app; };
const area = (poly) => Math.abs(poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + (p.x * q.y - q.x * p.y); }, 0)) / 2;   // feet squared
const on = (over = {}) => normalizeSurfaces({ on: true, ...over });
const surfaces = (app, over) => buildRoomSurfaces(app.view.runs, on(over));

test('settings are merged with defaults and validated', () => {
  const s = normalizeSurfaces({ on: true, frontOverhang: 1.25, backsplash: { style: 'full' } });
  assert.equal(s.on, true); assert.equal(s.frontOverhang, 1.25); assert.equal(s.backsplash.style, 'full'); assert.equal(s.backsplash.height, SURFACE_DEFAULTS.backsplash.height);
  assert.equal(normalizeSurfaces().on, false);
  assert.throws(() => normalizeSurfaces({ frontOverhang: -1 }), /overhang/i);
  assert.throws(() => normalizeSurfaces({ seam: 'weld' }), /seam/i);
  assert.throws(() => normalizeSurfaces({ pricePerSqFtCents: 12.5 }), /integer cents/i);
  assert.throws(() => normalizeSurfaces({ backsplash: { style: 'huge' } }), /backsplash style/i);
});

test('a run of base cabinets gets a top: wall end to the wall, free end overhangs, 1 in over the front', () => {
  const app = room(); const run = app.view.runs[0];
  app.place(run.id, 'B-STD', std(24), 0); app.place(run.id, 'B-STD', std(24), 24);
  const s = surfaces(app);
  assert.equal(s.tops.length, 1); const t = s.tops[0];
  assert.equal(t.kind, 'straight'); assert.deepEqual(t.runIds, [run.id]);
  near(t.lengthIn, 49.5); near(t.depthIn, 25);                    // 0..48 cabinets, 1.5 in free-end overhang; 24 + 1 deep
  near(t.areaSqFt, 49.5 * 25 / 144);
  near(area(t.polygons[0]), 49.5 * 25 / 144, 1e-9);               // the drawn outline has the same area, in feet
  assert.deepEqual(s.problems, []);
});

test('the drawn top lies against the wall and over the cabinets, in plan coordinates', () => {
  const app = room(); const run = app.view.runs[0];
  app.place(run.id, 'B-STD', std(24), 0);
  const t = surfaces(app).tops[0], poly = t.polygons[0];
  const { origin } = run.link;                                    // inner face of the bottom wall: y = 0.1875 ft
  const ys = poly.map((p) => p.y), xs = poly.map((p) => p.x);
  near(Math.min(...ys), origin.y); near(Math.max(...ys), origin.y + 25 / 12);
  near(Math.min(...xs), origin.x); near(Math.max(...xs), origin.x + 25.5 / 12);
});

test('a gap of more than 3 in starts a second top; overhang applies at each free end', () => {
  const app = room(); const run = app.view.runs[0];
  app.place(run.id, 'B-STD', std(24), 0); app.place(run.id, 'B-STD', std(24), 60);
  const s = surfaces(app);
  assert.equal(s.tops.length, 2);
  near(s.tops[1].lengthIn, 84 + 1.5 - 58.5);                      // 60..84 cabinet plus 1.5 in at both free ends
});

test('a long top is split at a cabinet boundary within the piece limit', () => {
  const app = room(catalog, 14, 10); const run = app.view.runs[0];
  for (const w of [36, 36, 36, 36]) app.place(run.id, 'B-STD', std(w));      // 144 in
  const t = surfaces(app).tops[0];
  assert.equal(t.pieces, 2);
  assert.equal(t.polygons.length, 2);
  near(t.lengthIn, 144 + 1.5);
  const widths = t.polygons.map((p) => Math.max(...p.map((q) => q.x)) - Math.min(...p.map((q) => q.x)));
  near(widths[0] * 12, 108);                                      // seam at the last cabinet boundary within 120 in
});

test('the price is the area times the rate in whole cents', () => {
  const app = room(); const run = app.view.runs[0];
  app.place(run.id, 'B-STD', std(36), 0);
  const s = surfaces(app, { pricePerSqFtCents: 6500 });
  const sq = (37.5 * 25) / 144;
  assert.equal(s.tops[0].priceCents, Math.round(sq * 6500));
  assert.equal(s.totals.countertopCents, s.tops[0].priceCents);
  near(s.totals.countertopAreaSqFt, sq);
});

test('a sink cabinet gives the top a cutout over the cabinet, estimated as the cabinet less 3 in each side', () => {
  const app = room(sinkCatalog()); const run = app.view.runs[0];
  app.place(run.id, 'B-PLAIN', std(24), 0); app.place(run.id, 'B-STD', std(36), 24);
  const t = surfaces(app).tops[0];
  assert.equal(t.cutouts.length, 1);
  const c = t.cutouts[0];
  assert.equal(c.kind, 'sink');
  near(area(c.polygon) * 144, 30 * 16);                           // (36 - 6) wide, (24 - 8) deep
  const xs = c.polygon.map((p) => p.x), ox = run.link.origin.x;
  near(Math.min(...xs), ox + (24 + 3) / 12); near(Math.max(...xs), ox + (24 + 33) / 12);
  assert.deepEqual(surfaces(app).problems, []);
});

test('a sink cutout too close to the end of the top is reported', () => {
  const c = raw();
  c.products.find((p) => p.sku === 'B-STD').sink = { bowls: 1, byWidth: { '9': { opening: { width: 8, depth: 16 } } } };   // a printed opening almost as wide as the cabinet
  const app = room(importCatalog(JSON.stringify(c))); const run = app.view.runs[0];
  app.place(run.id, 'B-STD', std(9), 40);
  const s = surfaces(app);
  assert.ok(s.problems.some((p) => /Wall 1: sink at 40.5" is within 3" of the countertop end/.test(p)), s.problems.join('|'));
});

// BB-BLIND is a 24 in deep corner cabinet, so these layouts are a plain L; LS-CORNER (33 in deep) adds a patch, tested below
const BLIND = { width: 36, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } };
const plainL = () => {
  const app = room(); const [a, , , d] = app.view.runs;
  app.placeCorner(a.id, 'BB-BLIND', BLIND, 'start');
  app.place(a.id, 'B-STD', std(24));
  const L3 = app.view.runs[3].lengthIn;
  app.place(d.id, 'B-STD', std(24), L3 - 24 - 24); app.place(d.id, 'B-STD', std(24), L3 - 24 - 48);
  return app;
};

test('a corner cabinet joins the two walls into one L-shaped top, with the corner counted once', () => {
  const app = plainL(); const [a, , , d] = app.view.runs;
  const s = surfaces(app);
  const l = s.tops.find((t) => t.kind === 'L');
  assert.ok(l, 'an L top exists'); assert.deepEqual(l.runIds.sort(), [a.id, d.id].sort());
  assert.equal(s.tops.length, 1);                                  // no second, overlapping top for either leg
  const worldArea = l.polygons.reduce((x, p) => x + area(p), 0);
  near(worldArea, l.areaSqFt, 1e-6);                               // the drawn pieces and the reported area agree
  assert.equal(l.polygons.length, 2);                              // mitred
  assert.equal(l.outline.length, 6);
  const run0 = app.view.runs[0];
  const minX = Math.min(...l.outline.map((p) => p.x)), minY = Math.min(...l.outline.map((p) => p.y));
  near(minX, run0.link.origin.x); near(minY, run0.link.origin.y);  // the L's corner is the room corner
});

test('butt seams make two rectangles of the same total area', () => {
  const app = plainL();
  const miter = surfaces(app).tops.find((t) => t.kind === 'L'), butt = surfaces(app, { seam: 'butt' }).tops.find((t) => t.kind === 'L');
  near(butt.areaSqFt, miter.areaSqFt, 1e-9);
  assert.equal(butt.polygons.length, 2);
  assert.ok(butt.polygons.every((p) => p.length === 4));
});

test('a neighbouring wall that does not reach the corner leaves two separate tops', () => {
  const app = room(); const [a, , , d] = app.view.runs;
  app.place(a.id, 'B-STD', std(36), 0);
  app.place(d.id, 'B-STD', std(24), 20);                           // far from the corner
  assert.equal(surfaces(app).tops.filter((t) => t.kind === 'L').length, 0);
  assert.equal(surfaces(app).tops.length, 2);
});

test('wall cabinets, tall cabinets and fillers do not get a top', () => {
  const app = room(); const run = app.view.runs[0];
  app.place(run.id, 'W-GLS', { width: 24, height: 30, depth: 12, options: { doorStyle: 'glass', finish: 'white' } }, 0);
  assert.equal(surfaces(app).tops.length, 0);
});

test('a short backsplash is 4 in above the counter along each top; full runs to the wall cabinets', () => {
  const app = room(); const run = app.view.runs[0];
  app.place(run.id, 'B-STD', std(36), 0);
  const short = surfaces(app);
  assert.equal(short.backsplashes.length, 1);
  near(short.backsplashes[0].areaSqFt, 37.5 * 4 / 144);
  assert.equal(short.backsplashes[0].strips[0].z1, 40); assert.equal(short.backsplashes[0].strips[0].z0, 36);
  app.place(run.id, 'W-GLS', { width: 24, height: 30, depth: 12, options: { doorStyle: 'glass', finish: 'white' } }, 0);
  const full = surfaces(app, { backsplash: { style: 'full' } });
  const tops = full.backsplashes[0].strips.map((s) => s.z1);
  assert.ok(tops.includes(54), `strip tops ${tops}`);                // up to the bottom of the wall cabinet (54 in)
  assert.equal(surfaces(app, { backsplash: { style: 'none' } }).backsplashes.length, 0);
});

test('backsplash is priced separately', () => {
  const app = room(); app.place(app.view.runs[0].id, 'B-STD', std(36), 0);
  const s = surfaces(app, { pricePerSqFtCents: 6500, backsplash: { style: 'short', height: 4, pricePerSqFtCents: 3000 } });
  assert.equal(s.totals.backsplashCents, Math.round(37.5 * 4 / 144 * 3000));
  assert.equal(s.totals.cents, s.totals.countertopCents + s.totals.backsplashCents);
});

test('no cabinets means no surfaces and no problems', () => {
  const s = surfaces(room());
  assert.deepEqual(s.tops, []); assert.deepEqual(s.problems, []); assert.equal(s.totals.cents, 0);
});

test('the joined L has the same area and outline as the existing lShapedTop engine for the same legs', async () => {
  const { lShapedTop } = await import('../src/cabinets/lcounter.js');
  const app = plainL();
  const l = surfaces(app).tops.find((t) => t.kind === 'L');
  const L3 = app.view.runs[3].lengthIn;
  // run 0: blind corner 36 + base 24, 1.5 in overhang at the free end, 24 + 1 deep. run 3: from 1.5 in before its first base (at L3 - 72) to the corner, 24 + 1 deep
  const ref = lShapedTop({ length: 36 + 24 + 1.5, depth: 25 }, { length: L3 - (L3 - 72 - 1.5), depth: 25 }, { seam: 'miter' });
  near(l.areaSqFt, ref.areaSqFt, 1e-9);
  const ftIn = (poly) => Math.abs(poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + (p.x * q.y - q.x * p.y); }, 0)) / 2 * 144;
  near(ftIn(l.outline), ref.areaSqIn, 1e-6);
  assert.equal(l.outline.length, ref.outline.length);
});

test('a corner cabinet deeper than its neighbours does not make the whole top that deep: the extra is a patch at the corner', () => {
  const app = room(); const [a, , , d] = app.view.runs;
  app.placeCorner(a.id, 'LS-CORNER', LS, 'start');                  // 33 x 33
  app.place(a.id, 'B-STD', std(24));
  const L3 = app.view.runs[3].lengthIn;
  app.place(d.id, 'B-STD', std(24), L3 - 33 - 24 - 24); app.place(d.id, 'B-STD', std(24), L3 - 33 - 24);
  const l = surfaces(app).tops.find((t) => t.kind === 'L');
  assert.ok(l);
  l.legs.forEach((leg) => near(leg.depthIn, 25));                   // 24 in cabinets + 1 in overhang, not 33 + 1
  // legs: 33 + 24 + 1.5 = 58.5 along wall 1, and 33 + 24 + 24 + 1.5 from the corner along wall 4
  const ref = lShapedTop2(58.5, 25, 82.5, 25);
  assert.equal(l.polygons.length, 3);                               // two mitred pieces and the corner patch
  const patchIn2 = (33 - 25) * (34 - 25);                           // (width of the lazy susan - the other top's depth) x (its depth + overhang - this top's depth)
  near(l.areaSqFt * 144, ref + patchIn2, 1e-6);
  near(l.polygons.reduce((x, p) => x + area(p), 0), l.areaSqFt, 1e-9);
  assert.equal(l.outline.length, 0);                                // the 6-point outline is only given for a plain L
});
const lShapedTop2 = (aL, aD, bL, bD) => aL * aD + bD * (bL - aD);

test('a wall joined at both ends (a U-shaped room) is one top, and each corner square is counted once', () => {
  const app = createApp({ catalog }); app.newRoom(14, 12);
  const [r0, r1, r2] = app.view.runs;
  app.placeCorner(r1.id, 'LS-CORNER', LS, 'start');                // corner between wall 1 and wall 2
  app.placeCorner(r1.id, 'LS-CORNER', LS, 'end');                  // corner between wall 2 and wall 3
  // wall 1 and wall 3 stop at the lazy susans; wall 2 (the one joined at both ends) is filled between them with 36 in bases
  app.placeFlush(r0.id, 'B-STD', std(36), 'end'); app.placeFlush(r2.id, 'B-STD', std(36), 'start');
  app.place(r0.id, 'B-STD', std(36), app.view.runs[0].items[0].u - 36); app.place(r2.id, 'B-STD', std(36), app.view.runs[2].items[0].u + 36);
  const mid = app.view.runs[1];
  for (let u = 33; u + 36 <= mid.lengthIn - 33 + 1e-9; u += 36) app.place(r1.id, 'B-STD', std(36), u);
  const s = surfaces(app);
  assert.equal(s.tops.length, 1, JSON.stringify(s.tops.map((t) => t.walls)));
  const t = s.tops[0];
  assert.equal(t.kind, 'L'); assert.deepEqual(t.walls.sort(), [1, 2, 3]);
  const leg = (w) => t.legs.find((l) => l.wall === w);
  // inclusion-exclusion: the legs' rectangles minus the square where each pair overlaps (the far wall's depth by the near wall's depth)
  const rects = t.legs.reduce((x, l) => x + l.lengthIn * l.depthIn, 0);
  const overlaps = leg(2).depthIn * leg(1).depthIn + leg(3).depthIn * leg(2).depthIn;
  const patches = 2 * (33 - 25) * (34 - 25);                        // the two lazy susans stick out 8 x 9 in past the 25 in tops
  near(t.areaSqFt, (rects - overlaps + patches) / 144, 1e-9);
  const drawn = t.polygons.reduce((x, p) => x + area(p), 0);
  near(drawn, t.areaSqFt, 1e-9);
});
