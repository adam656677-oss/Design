import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { defaultConfig } from '../app/catalogUi.js';
import { importCatalog, validateCatalog, configureProduct } from '../src/catalog/catalog.js';
import { composeCatalogs } from '../src/catalog/compose.js';
import { isShopItem, SHOP_VENDOR } from '../src/cabinets/shopCutList.js';

const load = (f) => importCatalog(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const km = load('kraftmaid-2022-23-slice.json'),
  shop = load('shop-catalog.json');
const mixed = composeCatalogs(km, shop, { id: 'mixed', name: 'KraftMaid + shop' });

test('the composed catalog is a valid catalog with every product and option group of both', () => {
  assert.deepEqual(validateCatalog(mixed), []);
  assert.equal(mixed.products.length, km.products.length + shop.products.length);
  for (const g of [...Object.keys(km.options), ...Object.keys(shop.options)]) assert.ok(g in mixed.options, g);
  for (const v of [...Object.keys(km.options.drawers ?? {}), ...Object.keys(shop.options.drawers)]) assert.ok(v in mixed.options.drawers, `drawers ${v}`); // a group both use is the union
  assert.equal(mixed.vendor.id, 'mixed');
  assert.equal(mixed.priced, false);
  assert.ok(mixed.products.every((p) => p.source?.vendor));
  assert.equal(mixed.products.find((p) => p.sku === 'SB-BASE').source.vendor, SHOP_VENDOR);
  assert.equal(mixed.products.find((p) => p.sku === 'B1D').source.vendor, km.vendor.id);
  assert.equal(km.products[0].source, undefined); // the inputs are not changed
});

test('clashing SKUs or option groups are refused, with what clashes', () => {
  assert.throws(() => composeCatalogs(km, km), /Both catalogs have these SKUs: /);
  const odd = JSON.parse(JSON.stringify(shop));
  odd.products = odd.products.map((p) => ({ ...p, sku: `X-${p.sku}` }));
  const hand = Object.keys(km.options.hand)[0];
  odd.options.hand = { [hand]: { name: 'something else' } };
  assert.throws(() => composeCatalogs(km, odd), new RegExp(`option "hand" value "${hand}" differently`));
  assert.throws(() => composeCatalogs({ ...km, format: 'x' }, shop), /first catalog is not valid/);
});

test('a placed cabinet remembers which catalog it came from', () => {
  const s = configureProduct(mixed, 'SB-BASE', defaultConfig(mixed, 'SB-BASE')).snapshot,
    k = configureProduct(mixed, 'B1D', defaultConfig(mixed, 'B1D')).snapshot;
  assert.equal(s.vendor, SHOP_VENDOR);
  assert.equal(k.vendor, km.vendor.id);
  assert.equal(k.collection, km.collection);
  assert.equal(s.collection, shop.collection);
});

test('one project holds vendor and shop cabinets; only the shop ones get a cut list', () => {
  const app = createApp({ catalog: mixed });
  app.newRoom(14, 10);
  const run = app.view.runs[0].id;
  app.place(run, 'B1D', defaultConfig(mixed, 'B1D'), 0);
  app.place(run, 'SB-BASE', defaultConfig(mixed, 'SB-BASE'), 24);
  app.place(run, 'SB-SINK', defaultConfig(mixed, 'SB-SINK'), 48);
  const items = app.view.runs[0].items;
  assert.deepEqual(items.map(isShopItem), [false, true, true]);
  assert.equal(app.view.cutList.totals.cabinets, 2);
  assert.equal(app.view.schedule.totalQty, 3);
  assert.equal(app.view.warnings.length, 0);
  app.setSurfaces({ on: true });
  assert.equal(app.view.surfaces.tops.length >= 1, true);
  const b = createApp({ catalog: mixed });
  b.load(app.save());
  assert.equal(b.view.cutList.totals.cabinets, 2);
});

test('the designer and resizing work on shop cabinets in a mixed project; vendor cabinets are refused', () => {
  const app = createApp({ catalog: mixed });
  app.newRoom(14, 10);
  const run = app.view.runs[0].id;
  app.place(run, 'B1D', defaultConfig(mixed, 'B1D'), 0);
  app.place(run, 'SB-BASE', defaultConfig(mixed, 'SB-BASE'), 24);
  const [v, s] = app.view.runs[0].items.map((i) => i.id);
  assert.throws(() => app.setDesign(run, v, { construction: 'frameless', doors: 1, shelves: 0, drawers: [], falseFronts: [] }), /Only shop-built/);
  app.reshape(run, s, { height: 36 });
  app.setDesign(run, s, { construction: 'frameless', doors: 2, shelves: 0, drawers: [6], falseFronts: [] });
  assert.equal(
    app.view.cutList.cutList.some((r) => r.name === 'Drawer 1 side'),
    true,
  );
});
