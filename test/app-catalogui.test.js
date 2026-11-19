import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importCatalog, configureProduct, findProduct } from '../src/catalog/catalog.js';
import { dimValues, defaultConfig, groupProducts, formatMoney } from '../app/catalogUi.js';

const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));

test('dimValues lists a stepped range and an explicit list', () => {
  assert.deepEqual(dimValues({ min: 9, max: 18, step: 3 }), [9, 12, 15, 18]);
  assert.deepEqual(dimValues({ values: [15, 18] }), [15, 18]);
  assert.deepEqual(dimValues({ min: 6, max: 6.5, step: 0.25 }), [6, 6.25, 6.5]);
});

test('defaultConfig is valid for every active product in the sample catalog', () => {
  for (const prod of catalog.products.filter((p) => p.status === 'active')) {
    const cfg = defaultConfig(catalog, prod.sku);
    const r = configureProduct(catalog, prod.sku, cfg);
    assert.ok(r.valid, `${prod.sku}: ${r.problems}`);
  }
});

test('defaultConfig prefers a 24 in width when offered', () => {
  assert.equal(defaultConfig(catalog, 'B-STD').width, 24);
  assert.equal(defaultConfig(catalog, 'W-GLS').width, 24);
});

test('groupProducts groups by type and filters by code or name, case-insensitively', () => {
  const all = groupProducts(catalog, '');
  assert.ok(all.length >= 2);
  assert.equal(
    all.reduce((n, g) => n + g.products.length, 0),
    catalog.products.length,
  );
  const hit = groupProducts(catalog, 'glass');
  assert.deepEqual(
    hit.flatMap((g) => g.products.map((p) => p.sku)),
    ['W-GLS'],
  );
  assert.deepEqual(
    groupProducts(catalog, 'b-std').flatMap((g) => g.products.map((p) => p.sku)),
    ['B-STD'],
  );
  assert.deepEqual(groupProducts(catalog, 'nope'), []);
});

test('formatMoney shows dollars from integer cents', () => {
  assert.equal(formatMoney(123456, 'USD'), '$1,234.56');
  assert.equal(formatMoney(0, 'USD'), '$0.00');
  assert.ok(findProduct(catalog, 'B-STD'));
});
