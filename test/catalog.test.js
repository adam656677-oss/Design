import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateCatalog, importCatalog, dimensionAllowed, configureProduct, diffCatalogs, checkSnapshot } from '../src/catalog/catalog.js';
const text = readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8');
const load = () => JSON.parse(text);
const sel = (o = {}) => ({ width: 24, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' }, ...o });

test('sample catalog is valid and imports', () => {
  assert.deepEqual(validateCatalog(load()), []);
  assert.equal(importCatalog(text).products.length, 10);
});
test('validation catches structural problems', () => {
  const c = load();
  c.products[1].sku = 'B-STD';
  c.products[0].price.baseCents = -5;
  c.products[0].options.finish.push('purple');
  c.products[0].dims.width = { min: 9, max: 3, step: 3 };
  c.products[0].price.optionCents['finish:red'] = 100;
  c.effective = 'Jan 1';
  const p = validateCatalog(c).join('|');
  for (const s of ['duplicate sku', 'non-negative integer', 'unknown value "purple"', 'min/max/step', 'not an offered option', 'effective'])
    assert.ok(p.includes(s), s);
});
test('rule referencing missing option is rejected', () => {
  const c = load();
  c.products[0].rules[0].restrict.finish = ['gold'];
  assert.ok(validateCatalog(c).some((m) => m.includes('restrict')));
});
test('import errors: bad json, newer format, invalid', () => {
  assert.throws(() => importCatalog('{nope'), /not valid JSON/);
  const c = load();
  c.formatVersion = 9;
  assert.throws(() => importCatalog(JSON.stringify(c)), /newer than supported/);
  const d = load();
  delete d.revision;
  assert.throws(() => importCatalog(JSON.stringify(d)), /revision/);
});
test('dimension rules: list and stepped range', () => {
  assert.ok(dimensionAllowed({ min: 9, max: 36, step: 3 }, 21));
  assert.ok(!dimensionAllowed({ min: 9, max: 36, step: 3 }, 22));
  assert.ok(!dimensionAllowed({ min: 9, max: 36, step: 3 }, 39));
  assert.ok(dimensionAllowed({ values: [34.5] }, 34.5));
  assert.ok(!dimensionAllowed({ values: [34.5] }, 35));
  assert.ok(!dimensionAllowed({ values: [1] }, NaN));
});
test('valid configuration prices in cents', () => {
  const r = configureProduct(load(), 'B-STD', sel());
  assert.ok(r.valid);
  assert.equal(r.priceCents, 30000);
  const r2 = configureProduct(load(), 'B-STD', sel({ width: 30, options: { doorStyle: 'shaker', finish: 'oak', hardware: 'bar' } }));
  assert.equal(r2.priceCents, 30000 + 6 * 1200 + 4500 + 1800);
  const r3 = configureProduct(load(), 'B-STD', sel({ width: 12 }));
  assert.equal(r3.priceCents, 30000 - 12 * 1200);
});
test('invalid size, option, missing and extra choices rejected', () => {
  assert.ok(!configureProduct(load(), 'B-STD', sel({ width: 25 })).valid);
  assert.ok(!configureProduct(load(), 'B-STD', sel({ options: { doorStyle: 'glass', finish: 'white', hardware: 'none' } })).valid);
  assert.ok(!configureProduct(load(), 'B-STD', sel({ options: { doorStyle: 'shaker', finish: 'white' } })).valid);
  assert.ok(!configureProduct(load(), 'B-STD', sel({ options: { doorStyle: 'shaker', finish: 'white', hardware: 'none', extra: 'x' } })).valid);
  assert.ok(!configureProduct(load(), 'NOPE', sel()).valid);
});
test('compatibility rule blocks slab + gray, allows slab + white', () => {
  const bad = configureProduct(load(), 'B-STD', sel({ options: { doorStyle: 'slab', finish: 'gray', hardware: 'none' } }));
  assert.ok(!bad.valid);
  assert.match(bad.problems[0], /not offered in gray/);
  assert.ok(configureProduct(load(), 'B-STD', sel({ options: { doorStyle: 'slab', finish: 'white', hardware: 'none' } })).valid);
});
test('discontinued product configures with a warning', () => {
  const r = configureProduct(load(), 'T-OLD', { width: 24, height: 84, depth: 24, options: { finish: 'white' } });
  assert.ok(r.valid);
  assert.deepEqual(r.warnings, ['T-OLD is discontinued']);
});
test('snapshot stores catalog revision and price', () => {
  const s = configureProduct(load(), 'W-GLS', { width: 30, height: 36, depth: 12, options: { doorStyle: 'glass', finish: 'oak' } }).snapshot;
  assert.equal(s.revision, '2026.1');
  assert.equal(s.pricedOn, '2026-01-01');
  assert.equal(s.priceCents, 31500);
});
test('diff and snapshot check against a new revision', () => {
  const old = load(),
    nu = load();
  nu.revision = '2026.2';
  nu.products[0].price.baseCents = 31000;
  nu.products[2].status = 'active';
  nu.products = nu.products.filter((x) => x.sku !== 'T-OLD');
  nu.products.push({ ...old.products[1], sku: 'W-NEW' });
  nu.products[1].options.finish = ['white'];
  delete nu.products[1].price.optionCents;
  const d = diffCatalogs(old, nu);
  assert.deepEqual(d.added, ['W-NEW']);
  assert.deepEqual(d.removed, ['T-OLD']);
  assert.deepEqual(d.priceChanged, ['B-STD', 'W-GLS']);
  assert.deepEqual(d.optionsRemoved, [{ sku: 'W-GLS', group: 'finish', value: 'oak' }]);
  const base = configureProduct(old, 'B-STD', sel()).snapshot;
  assert.deepEqual(checkSnapshot(base, old), { status: 'ok', oldCents: 30000, newCents: 30000 });
  assert.deepEqual(checkSnapshot(base, nu), { status: 'priceChanged', oldCents: 30000, newCents: 31000 });
  const oak = configureProduct(old, 'W-GLS', { width: 30, height: 36, depth: 12, options: { doorStyle: 'glass', finish: 'oak' } }).snapshot;
  assert.equal(checkSnapshot(oak, nu).status, 'invalid');
  const tall = configureProduct(old, 'T-OLD', { width: 24, height: 84, depth: 24, options: { finish: 'white' } }).snapshot;
  assert.equal(checkSnapshot(tall, nu).status, 'removed');
  assert.equal(checkSnapshot(tall, old).status, 'discontinued');
});
