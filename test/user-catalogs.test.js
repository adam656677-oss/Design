import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addUserCatalog, listUserCatalogs, readUserCatalog, removeUserCatalog, catalogProblems } from '../app/userCatalogs.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { createApp } from '../app/store.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};
const sample = JSON.parse(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const mine = (o = {}) =>
  JSON.stringify({ ...sample, vendor: { id: 'acme', name: 'Acme Cabinets' }, collection: 'Test', revision: '1', products: sample.products.slice(0, 2), ...o });

test('a valid catalog is kept, listed, read back, and usable', () => {
  const s = memory(),
    r = addUserCatalog(s, mine());
  assert.equal(r.id, 'user-acme-test-1');
  assert.equal(r.label, 'Acme Cabinets · Test · 1');
  assert.deepEqual(
    listUserCatalogs(s).map((c) => c.id),
    ['user-acme-test-1'],
  );
  const cat = importCatalog(readUserCatalog(s, r.id));
  assert.equal(cat.products.length, 2);
  const app = createApp({ catalog: cat });
  app.newRoom(12, 10);
  assert.equal(app.view.runs.length, 4);
  assert.equal(readUserCatalog(s, 'user-nope'), null);
});

test('the same vendor, collection and revision replaces; a new revision sits beside it', () => {
  const s = memory();
  addUserCatalog(s, mine());
  addUserCatalog(s, mine({ products: sample.products.slice(0, 3) }));
  addUserCatalog(s, mine({ revision: '2' }));
  assert.deepEqual(
    listUserCatalogs(s)
      .map((c) => c.id)
      .sort(),
    ['user-acme-test-1', 'user-acme-test-2'],
  );
  assert.equal(importCatalog(readUserCatalog(s, 'user-acme-test-1')).products.length, 3);
});

test('a file that is not a catalog is refused with the list of problems, and nothing is kept', () => {
  const s = memory();
  assert.deepEqual(catalogProblems('not json').length, 1);
  assert.throws(
    () => addUserCatalog(s, 'not json'),
    (e) => /not a valid catalog/.test(e.message) && /JSON/.test(e.problems[0]),
  );
  const bad = JSON.parse(mine());
  bad.products[0].dims.width = { min: 5 };
  delete bad.products[1].price;
  bad.vendor = {};
  assert.throws(
    () => addUserCatalog(s, JSON.stringify(bad)),
    (e) => e.problems.length >= 3,
  );
  assert.throws(() => addUserCatalog(s, 'x'.repeat(2_000_001)), /too large/);
  assert.deepEqual(listUserCatalogs(s), []);
});

test('removing one, the limit on how many, and damaged storage', () => {
  const s = memory();
  for (let i = 0; i < 8; i++) addUserCatalog(s, mine({ revision: String(i) }));
  assert.throws(() => addUserCatalog(s, mine({ revision: 'extra' })), /At most 8/);
  removeUserCatalog(s, 'user-acme-test-3');
  assert.equal(listUserCatalogs(s).length, 7);
  addUserCatalog(s, mine({ revision: 'extra' }));
  assert.equal(listUserCatalogs(s).length, 8);
  s.setItem('designapp.catalogs.v1', '{{{');
  assert.deepEqual(listUserCatalogs(s), []);
  s.setItem('designapp.catalogs.v1', JSON.stringify([{ id: 1 }, null, { id: 'a', label: 'A', text: 'x' }]));
  assert.deepEqual(
    listUserCatalogs(s).map((c) => c.id),
    ['a'],
  );
});
