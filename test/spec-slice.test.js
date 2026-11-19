import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { planView } from '../app/planView.js';
import { importCatalog, validateCatalog, configureProduct, findProduct } from '../src/catalog/catalog.js';

const text = readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8');
const raw = JSON.parse(text);
const cat = importCatalog(text);
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const sel = (sku, w, h, d, hand) => ({ width: w, height: h, depth: d, options: hand ? { hand } : {} });

test('the Spec Book slice is a valid catalog and says it has no prices', () => {
  assert.deepEqual(validateCatalog(raw), []);
  assert.equal(raw.priced, false);
  assert.equal(raw.vendor.id, 'kraftmaid');
  assert.ok(raw.products.every((p) => p.price.baseCents === 0));
});

// values below were read off the printed tables on F41 (base blind corner) and E16 (wall blind corner)
test('base blind corner table matches the printed values', () => {
  const t = findProduct(cat, 'BBC').corner.table;
  assert.deepEqual(Object.keys(t).map(Number), [39, 42, 45, 48, 51, 54, 57, 60, 63]);
  assert.deepEqual(t[39].halfInch, { wallSpace: [37.5, 40.75], exposedFront: [13.5, 16.75] });
  assert.deepEqual(t[39].full, { wallSpace: [38.25, 41.75], exposedFront: [14.25, 17.75] });
  assert.equal(t[39].doorOpen, 9);
  assert.equal(t[39].cabWidth, 36);
  assert.deepEqual(t[63].halfInch.wallSpace, [61.5, 64.75]);
  assert.equal(t[63].doorOpen, 33);
  assert.equal(t[63].cabWidth, 60);
  const u = findProduct(cat, 'BBCU').corner.table;
  assert.deepEqual(Object.keys(u).map(Number), [36, 39, 42, 45, 48]);
  assert.deepEqual(u[36].halfInch, { wallSpace: [36, 40], exposedFront: [12, 16] });
  assert.equal(u[36].cabWidth, 24);
});

test('every standard blind corner has exposed front = wall space - 24 in (base) or - 12 in (wall)', () => {
  for (const row of Object.values(findProduct(cat, 'BBC').corner.table))
    for (const k of ['halfInch', 'full']) for (const i of [0, 1]) near(row[k].wallSpace[i] - row[k].exposedFront[i], 24);
  for (const p of cat.products.filter((x) => x.sku.startsWith('WBC')))
    for (const row of Object.values(p.corner.table))
      for (const k of ['halfInch', 'full']) for (const i of [0, 1]) near(row[k].wallSpace[i] - row[k].exposedFront[i], 12);
});

test('wall blind corner values and double-door sizes', () => {
  const w24 = findProduct(cat, 'WBC24').corner.table[24];
  assert.deepEqual(w24.halfInch, { wallSpace: [21.25, 24.75], exposedFront: [9.25, 12.75] });
  assert.deepEqual(w24.full, { wallSpace: [22, 24.75], exposedFront: [10, 12.75] });
  assert.equal(w24.doorOpen, 6);
  assert.equal(w24.cabWidth, 21);
  assert.deepEqual(findProduct(cat, 'WBC45').corner.table[45].doorOpen, { doors: 2, width: 12 });
  assert.deepEqual(findProduct(cat, 'WBC48').corner.table[48].doorOpen, { doors: 2, width: 13.5 });
  assert.deepEqual(findProduct(cat, 'WBC48').dims.height.values, [23.5, 30]); // the double-door sizes come in two heights
});

test('corner geometry: arms, squares and depths from the drawings', () => {
  assert.deepEqual(findProduct(cat, 'LSA36').corner, { kind: 'diagonal', arm: 24, style: 'lazySusanAngle' });
  assert.equal(findProduct(cat, 'LS36').corner.kind, 'lazySusan');
  assert.equal(findProduct(cat, 'EZR3633').corner.square, false);
  assert.deepEqual([findProduct(cat, 'EZR3633').dims.width.values[0], findProduct(cat, 'EZR3633').dims.depth.values[0]], [36, 33]);
  assert.deepEqual([findProduct(cat, 'WA27').dims.depth.values[0], findProduct(cat, 'WA27').corner.arm], [27, 15]);
  assert.equal(findProduct(cat, 'WA21').corner.arm, 12);
  assert.equal(findProduct(cat, 'BBC').corner.blind, 24);
  assert.equal(findProduct(cat, 'WBC30').corner.blind, 12);
});

test('height 24 in the book is 23 1/2 in high, and the order code still says 24', () => {
  for (const sku of ['W12', 'W24', 'WBC27', 'WA27'])
    assert.ok(findProduct(cat, sku).dims.height.values.includes(23.5) && !findProduct(cat, sku).dims.height.values.includes(24), sku);
  assert.equal(configureProduct(cat, 'WBC27', { width: 27, height: 23.5, depth: 12, options: { hand: 'R' } }).snapshot.code, 'WBC2724 R');
  assert.equal(configureProduct(cat, 'WBC36', { width: 36, height: 30, depth: 12, options: { hand: 'L' } }).snapshot.code, 'WBC3630 L');
  assert.equal(configureProduct(cat, 'W12', { width: 12, height: 23.5, depth: 12, options: { hand: 'L' } }).snapshot.code, 'W1224 L');
});

test('base and filler sizes from F1 and F50', () => {
  assert.deepEqual(findProduct(cat, 'B1D').dims.width.values, [9, 12, 15, 18, 21, 24]);
  assert.deepEqual(findProduct(cat, 'B2D').dims.width.values, [24, 27, 30, 33, 36, 39]);
  for (const sku of ['B1D', 'B2D']) assert.deepEqual([findProduct(cat, sku).dims.height.values, findProduct(cat, sku).dims.depth.values], [[34.5], [24]]);
  assert.deepEqual(findProduct(cat, 'BF3').dims.width.values, [3]);
  assert.deepEqual(findProduct(cat, 'BF6').dims.width.values, [6]);
  assert.equal(findProduct(cat, 'BF3X3').dims.depth.values[0], 3);
  assert.equal(configureProduct(cat, 'B1D', sel('B1D', 12, 34.5, 24)).valid, false); // hand is required for a single door
  assert.equal(configureProduct(cat, 'B1D', sel('B1D', 12, 34.5, 24, 'R')).snapshot.code, 'B12 R');
});

test('real corner cabinets in a room: hand from the corner, codes, footprints and neighbours that stop at them', () => {
  const app = createApp({ catalog: cat });
  app.newRoom(12, 10);
  const [a, b, , d] = app.view.runs;
  app.placeCorner(a.id, 'BBC', sel('BBC', 42, 34.5, 24), 'start');
  const blind = app.view.runs[0].items[0];
  assert.equal(blind.code, 'BBC42 R');
  assert.equal(blind.corner.kind, 'blind');
  assert.equal(blind.type, 'corner');
  app.placeCorner(a.id, 'EZR36', sel('EZR36', 36, 34.5, 36, 'L'), 'end');
  assert.equal(app.view.runs[0].items[1].code, 'EZR36 L');
  // the cabinet that follows at the EZR36 corner stops at its edge: run 1 meets run 0's end
  app.place(b.id, 'B1D', sel('B1D', 24, 34.5, 24, 'R'), undefined);
  const first = app.view.runs[1].items.find((i) => i.sku === 'B1D');
  assert.ok(first.u >= 36 - 1e-6, `starts at ${first.u}`);
  app.placeFlush(d.id, 'B2D', sel('B2D', 36, 34.5, 24), 'end'); // run 3's end is run 0's start: the blind corner is 24 deep
  const flush = app.view.runs[3].items.find((i) => i.sku === 'B2D');
  near(flush.u + flush.width, app.view.runs[3].lengthIn - 24, 1e-6); // the blind corner is 24 in deep
  assert.equal(app.view.conflicts.length, 0);
  assert.equal(app.view.warnings.length, 0);
  assert.match(planView(app.view).svg, />BBC42 R</);
});

test('a wall blind corner and a wall angle hang at 54 in and carry their order codes', () => {
  const app = createApp({ catalog: cat });
  app.newRoom(14, 10);
  const [a, b] = app.view.runs;
  app.placeCorner(a.id, 'WBC36', sel('WBC36', 36, 30, 12), 'start');
  app.placeCorner(b.id, 'WA24', { width: 24, height: 30, depth: 24, options: { hand: 'R' } }, 'end');
  assert.equal(app.view.runs[0].items[0].bottom, 54);
  assert.equal(app.view.runs[0].items[0].code, 'WBC3630 R');
  assert.equal(app.view.runs[1].items[0].code, 'WA2430 R');
  assert.equal(app.view.conflicts.length, 0);
});

// ---- sink bases (pages F9-F13, F40). values read off the printed pages
const code = (sku, w, h, d, options = {}) => configureProduct(cat, sku, { width: w, height: h, depth: d, options }).snapshot?.code;

test('standard sink bases: widths, depths and the BUTT order nomenclature', () => {
  assert.deepEqual(findProduct(cat, 'SB1D').dims.width.values, [18, 21, 24]);
  assert.deepEqual(findProduct(cat, 'SB2D').dims.width.values, [24, 27, 30, 33, 36, 39]);
  assert.deepEqual(findProduct(cat, 'SBDF').dims.width.values, [42, 45, 48]);
  for (const sku of ['SB1D', 'SB2D', 'SBDF']) assert.deepEqual(findProduct(cat, sku).dims.depth.values, [24]);
  for (const sku of ['SB1D27', 'SB2D27', 'SBDF27']) assert.deepEqual(findProduct(cat, sku).dims.depth.values, [27]);
  assert.equal(code('SB1D', 18, 34.5, 24, { hand: 'R' }), 'SB18 R.W');
  assert.equal(code('SB2D', 24, 34.5, 24), 'SB24 BUTT.W');
  assert.equal(code('SB2D', 36, 34.5, 24), 'SB36 BUTT.W');
  assert.equal(code('SB2D', 39, 34.5, 24), 'SB39 .W');
  assert.equal(code('SBDF', 42, 34.5, 24), 'SB42 .W');
  assert.equal(code('SB1D27', 21, 34.5, 27, { hand: 'L' }), 'SB2127 L.W');
  assert.equal(code('SB2D27', 30, 34.5, 27), 'SB3027 BUTT.W');
  assert.equal(code('SBDF27', 48, 34.5, 27), 'SB4827 .W');
});

test('base double door cabinets are ordered with BUTT where the book requires it', () => {
  assert.equal(code('B2D', 24, 34.5, 24), 'B24 BUTT');
  assert.equal(code('B2D', 27, 34.5, 24), 'B27');
  assert.equal(code('B2D', 30, 34.5, 24), 'B30 BUTT');
  assert.equal(code('B2D', 36, 34.5, 24), 'B36 BUTT');
  assert.equal(code('B2D', 39, 34.5, 24), 'B39');
});

test('CoreGuard sink bases carry the printed top opening for each width', () => {
  const p = findProduct(cat, 'SBCG');
  assert.deepEqual(p.dims.width.values, [24, 27, 30, 33, 36]);
  const open = (w) => p.sink.byWidth[String(w)].opening;
  assert.deepEqual(open(24), { width: 21 + 1 / 16, depth: 22.375 });
  assert.deepEqual(open(27), { width: 24 + 1 / 16, depth: 22.375 });
  assert.deepEqual(open(36), { width: 33 + 1 / 16, depth: 22.375 });
  assert.equal(code('SBCG', 24, 34.5, 24), 'SB24 BUTT.CG');
  assert.equal(code('SBCG', 27, 34.5, 24), 'SB27 .CG');
});

test('roll-out tray and drawer sink bases: openings and the sink each is designed for', () => {
  for (const sku of ['SBROT', 'SBD']) {
    const p = findProduct(cat, sku);
    assert.deepEqual(p.dims.width.values, [36, 39, 42]);
    assert.deepEqual(
      ['36', '39', '42'].map((w) => p.sink.byWidth[w].opening.width),
      [33, 36, 39],
    );
    assert.deepEqual(
      ['36', '39', '42'].map((w) => p.sink.byWidth[w].designedFor),
      [30, 33, 36],
    );
  }
  assert.equal(code('SBROT', 36, 34.5, 24, { tray: '1U' }), 'SB36 .2SBROT.1U');
  assert.equal(code('SBD', 39, 34.5, 24, { drawers: '2U' }), 'SB39 .2D2U');
});

test('clipped-corner, wastebasket and corner sink angle cabinets', () => {
  assert.deepEqual([findProduct(cat, 'SBCC').dims.width.values, findProduct(cat, 'SBCC').dims.depth.values], [[30, 33, 36, 42], [27]]);
  assert.equal(code('SBCC', 33, 34.5, 27), 'SBCC3327 BUTT');
  assert.deepEqual(findProduct(cat, 'SBWB').dims.width.values, [30, 33, 36]);
  assert.equal(code('SBWB', 30, 34.5, 24, { hand: 'R' }), 'SBWBR30 BUTT.W');
  assert.equal(code('SBWB', 36, 34.5, 24, { hand: 'L' }), 'SBWBL36 BUTT.W');
  assert.deepEqual(findProduct(cat, 'SBA36').corner, { kind: 'diagonal', arm: 24, style: 'sinkAngle' });
  assert.deepEqual(findProduct(cat, 'SBA42').corner, { kind: 'diagonal', arm: 18, style: 'sinkAngle' });
  assert.deepEqual([findProduct(cat, 'SBA42').dims.width.values[0], findProduct(cat, 'SBA42').dims.depth.values[0]], [42, 42]);
  assert.equal(findProduct(cat, 'SBA36').sink.bowls, 1);
});

test('sink cabinets in a room: basin symbols, a corner sink, and neighbours that stop at it', () => {
  const app = createApp({ catalog: cat });
  app.newRoom(14, 10);
  const [a] = app.view.runs;
  app.placeCorner(a.id, 'SBA36', { width: 36, height: 34.5, depth: 36, options: { hand: 'R' } }, 'start');
  assert.equal(app.view.runs[0].items[0].code, 'SBA36 R');
  app.place(a.id, 'SB2D', { width: 36, height: 34.5, depth: 24, options: {} });
  const sink = app.view.runs[0].items.find((i) => i.sku === 'SB2D');
  assert.ok(sink.u >= 36 - 1e-6, `the sink base starts at ${sink.u}`);
  assert.equal(sink.code, 'SB36 BUTT.W');
  assert.ok(sink.sink);
  app.place(a.id, 'SBCG', { width: 30, height: 34.5, depth: 24, options: {} });
  const cg = app.view.runs[0].items.find((i) => i.sku === 'SBCG');
  assert.deepEqual(cg.sink.opening, { width: 27 + 1 / 16, depth: 22.375 });
  const svg = planView(app.view).svg;
  assert.equal((svg.match(/class="sink"/g) ?? []).length, 2); // the two straight sink bases; the corner sink has no symbol
  assert.equal(app.view.conflicts.length, 0);
  assert.equal(app.view.warnings.length, 0);
  app.resize(a.id, cg.id, 33); // width change keeps the printed opening for the new width
  assert.equal(app.view.runs[0].items.find((i) => i.sku === 'SBCG').sink.opening.width, 30 + 1 / 16);
});
