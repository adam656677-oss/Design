import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { planView } from '../app/planView.js';
import { importCatalog, validateCatalog, configureProduct, findProduct } from '../src/catalog/catalog.js';
import { elevationData } from '../src/cabinets/elevation.js';
import { bomLines } from '../src/cabinets/run.js';

const raw = () => JSON.parse(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const coded = () => {
  const c = raw();
  findProduct(c, 'B-STD').codePattern = 'B{width}';
  findProduct(c, 'W-GLS').codePattern = 'W{width}{height}';
  c.options.hand = { L: { name: 'Left' }, R: { name: 'Right' } };
  const bb = findProduct(c, 'BB-BLIND'); bb.options.hand = ['L', 'R']; bb.codePattern = 'BBC{width} {hand}';
  return c;
};
const std = (w) => ({ width: w, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } });

test('codePattern is validated: only known tokens', () => {
  assert.deepEqual(validateCatalog(coded()), []);
  const c = coded(); findProduct(c, 'B-STD').codePattern = 'B{size}';
  assert.match(validateCatalog(c).join('\n'), /codePattern/);
  const d = coded(); findProduct(d, 'B-STD').codePattern = 42;
  assert.match(validateCatalog(d).join('\n'), /codePattern/);
});

test('the snapshot carries the order code built from size and hand, and only when a pattern is set', () => {
  const c = importCatalog(JSON.stringify(coded()));
  assert.equal(configureProduct(c, 'B-STD', std(24)).snapshot.code, 'B24');
  assert.equal(configureProduct(c, 'W-GLS', { width: 30, height: 36, depth: 12, options: { doorStyle: 'glass', finish: 'white' } }).snapshot.code, 'W3036');
  assert.equal(configureProduct(c, 'BB-BLIND', { ...std(42), options: { ...std(42).options, hand: 'R' } }).snapshot.code, 'BBC42 R');
  const plain = importCatalog(JSON.stringify(raw()));
  assert.equal('code' in configureProduct(plain, 'B-STD', std(24)).snapshot, false);
});

test('the code shows in the plan label, elevation, item list and quote while the sku stays the lookup key', () => {
  const c = importCatalog(JSON.stringify(coded()));
  const app = createApp({ catalog: c }); app.newRoom(12, 10);
  const run = app.view.runs[0];
  app.place(run.id, 'B-STD', std(24), 0);
  const it = app.view.runs[0].items[0];
  assert.equal(it.sku, 'B-STD'); assert.equal(it.code, 'B24');
  assert.match(planView(app.view).svg, />B24</);
  assert.equal(elevationData(app.view.runs[0]).items[0].label, 'B24');
  assert.equal(app.view.schedule.rows[0].sku, 'B24');
  assert.equal(bomLines(app.view.runs)[0].sku, 'B24');
  app.resize(run.id, it.id, 30);                                    // still found by sku, code follows the size
  assert.equal(app.view.runs[0].items[0].code, 'B30');
});

test('an item without a pattern falls back to the sku everywhere', () => {
  const app = createApp({ catalog: importCatalog(JSON.stringify(raw())) }); app.newRoom(12, 10);
  app.place(app.view.runs[0].id, 'B-STD', std(24), 0);
  assert.equal(app.view.runs[0].items[0].code, undefined);
  assert.match(planView(app.view).svg, />B-STD</);
  assert.equal(app.view.schedule.rows[0].sku, 'B-STD');
});

test('messages name the cabinet by its code', () => {
  const app = createApp({ catalog: importCatalog(JSON.stringify(coded())) }); app.newRoom(12, 10);
  const [a, , , d] = app.view.runs;
  app.placeCorner(a.id, 'BB-BLIND', { ...std(36), options: { ...std(36).options, hand: 'R' } }, 'start');
  assert.throws(() => app.placeCorner(d.id, 'BB-BLIND', { ...std(36), options: { ...std(36).options, hand: 'L' } }, 'end'), /BBC36 R already stands in that corner/);
});

test('heightCodes map a real height to the digits used in the order code (23.5 in high is ordered as 24)', () => {
  const c = raw();
  const w = findProduct(c, 'W-GLS'); w.codePattern = '{sku}{height}'; w.heightCodes = { '30': '30', '36': '36' };
  findProduct(c, 'W-GLS').dims.height = { values: [23.5, 30, 36] }; w.heightCodes['23.5'] = '24';
  assert.deepEqual(validateCatalog(c), []);
  const cat = importCatalog(JSON.stringify(c));
  const sel = (h) => ({ width: 24, height: h, depth: 12, options: { doorStyle: 'glass', finish: 'white' } });
  assert.equal(configureProduct(cat, 'W-GLS', sel(23.5)).snapshot.code, 'W-GLS24');
  assert.equal(configureProduct(cat, 'W-GLS', sel(36)).snapshot.code, 'W-GLS36');
  const bad = raw(); findProduct(bad, 'W-GLS').heightCodes = { '30': 30 };
  assert.match(validateCatalog(bad).join('\n'), /heightCodes/);
});
