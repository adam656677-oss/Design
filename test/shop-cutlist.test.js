import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { defaultConfig } from '../app/catalogUi.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { buildProjectCutList, normalizeShop, shopInput, cutListRows, CUT_LIST_COLUMNS, isShopItem, SHOP_VENDOR } from '../src/cabinets/shopCutList.js';
import { buildCabinet } from '../src/cabinets/custom.js';
import { toCsv } from '../src/cabinets/schedule.js';

const shop = importCatalog(readFileSync(new URL('../data/shop-catalog.json', import.meta.url), 'utf8'));
const sample = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const room = (cat = shop) => {
  const app = createApp({ catalog: cat });
  app.newRoom(14, 10);
  return app;
};
const put = (app, sku, width, options = {}, u) => {
  const cfg = defaultConfig(shop, sku);
  cfg.width = width ?? cfg.width;
  cfg.options = { ...cfg.options, ...options };
  app.place(app.view.runs[0].id, sku, cfg, u);
};

test('the shop catalog loads, is unpriced, and every product configures at its default', () => {
  assert.equal(shop.vendor.id, SHOP_VENDOR);
  assert.equal(shop.priced, false);
  for (const p of shop.products) assert.ok(defaultConfig(shop, p.sku).width > 0);
});

test('a placed shop cabinet becomes construction input: carcass 3/4 in shallower, options as counts', () => {
  const app = room();
  put(app, 'SB-BASE', 30, { construction: 'frameless', doors: '2', drawers: '1', shelves: '2' });
  const it = app.view.runs[0].items[0];
  assert.equal(isShopItem(it), true);
  assert.deepEqual(shopInput(it), { type: 'base', construction: 'frameless', width: 30, height: 34.5, depth: 23.25, doors: 2, shelves: 2, drawerFronts: [6] });
  put(app, 'SB-BASE', 24, { construction: 'face-frame', doors: '0', drawers: '3', shelves: '0' }, 30);
  const ff = shopInput(app.view.runs[0].items[1]);
  assert.equal(ff.drawerOpenings.length, 3);
  assert.equal(ff.drawerFronts, undefined);
  assert.ok(ff.drawerOpenings.every((h) => h === ff.drawerOpenings[0]));
});

test('the parts are exactly what the construction engine makes (after joinery allowances)', () => {
  const app = room();
  put(app, 'SB-BASE', 24, { doors: '2', drawers: '0', shelves: '1' });
  const cl = app.view.cutList;
  const direct = buildCabinet({ type: 'base', width: 24, height: 34.5, depth: 23.25, doors: 2, shelves: 1 });
  const names = (xs) => xs.map((p) => `${p.name}:${p.qty}`).sort();
  assert.deepEqual(names(cl.cutList), names(direct.parts));
  assert.equal(cl.cutList.find((r) => r.name === 'Side').length, 34.5);
  assert.equal(cl.cutList.find((r) => r.name === 'Door').qty, 2);
  assert.ok(cl.cutList.find((r) => r.name === 'Back').length !== direct.parts.find((p) => p.name === 'Back').length); // the joinery allowance is in
});

test('identical cabinets share cut-list lines and keep their marks', () => {
  const app = room();
  put(app, 'SB-BASE', 24);
  put(app, 'SB-BASE', 24, {}, 24);
  put(app, 'SB-BASE', 18, {}, 48);
  const cl = app.view.cutList;
  assert.equal(cl.totals.cabinets, 3);
  const bottoms = cl.cutList.filter((r) => r.name === 'Bottom');
  assert.deepEqual(bottoms.map((r) => r.qty).sort(), [1, 2]);
  const two = bottoms.find((r) => r.qty === 2);
  assert.deepEqual(
    two.sources.map((x) => x.mark),
    ['B2', 'B2'],
  ); // two items, one schedule row (the 18 in cabinet is B1)
  assert.equal(two.sources.length, 2);
});

test('sheets are counted by material and thickness, with how much of each is used', () => {
  const app = room();
  put(app, 'SB-BASE', 24, { doors: '0', drawers: '2', shelves: '0' });
  const cl = app.view.cutList;
  const labels = cl.sheets.map((x) => x.label);
  assert.deepEqual(labels, ['Plywood 3/4"', 'Plywood 1/2"', 'Back panel 1/4"']); // drawer boxes are 1/2 in
  for (const x of cl.sheets) {
    assert.ok(x.sheets >= 1);
    assert.ok(x.usedPct > 0 && x.usedPct <= 100);
  }
  assert.equal(
    cl.totals.sheets,
    cl.sheets.reduce((a, x) => a + x.sheets, 0),
  );
});

test('hardware, fasteners, banding and solid wood are totalled', () => {
  const app = room();
  put(app, 'SB-BASE', 24, { doors: '2', drawers: '1', shelves: '2' });
  const cl = app.view.cutList,
    hw = (k) => cl.hardware.find((x) => x.key === k)?.qty;
  assert.equal(hw('hinges'), 4);
  assert.equal(hw('slidePairs'), 1);
  assert.equal(hw('pulls'), 3);
  assert.equal(hw('shelfPins'), 8);
  assert.ok(cl.fasteners.find((x) => x.key === 'backFasteners').qty > 0);
  assert.ok(cl.totals.bandingIn > 0);
  assert.equal(cl.totals.boardFeet, 0);
});

test('prices turn the totals into money; unpriced items stay at zero', () => {
  const app = room();
  put(app, 'SB-BASE', 24, { doors: '2', drawers: '0', shelves: '1' });
  assert.equal(app.view.cutList.totals.cents, 0);
  app.setShop({ prices: { sheets: { 'plywood:0.75': 6000, 'back:0.25': 2500 }, hardware: { hinges: 300, pulls: 450 } } });
  const cl = app.view.cutList,
    ply = cl.sheets.find((x) => x.key === 'plywood:0.75'),
    back = cl.sheets.find((x) => x.key === 'back:0.25');
  assert.equal(ply.cents, ply.sheets * 6000);
  assert.equal(back.cents, back.sheets * 2500);
  assert.equal(cl.hardware.find((x) => x.key === 'hinges').cents, 4 * 300);
  assert.equal(cl.totals.cents, cl.totals.sheetCents + cl.totals.hardwoodCents + cl.totals.hardwareCents);
  assert.ok(Number.isSafeInteger(cl.totals.cents) && cl.totals.cents > 0);
  assert.equal(app.history.labels.at(-1), 'Shop prices');
  app.undo();
  assert.equal(app.view.cutList.totals.cents, 0);
});

test('mullion-free hardwood is not counted; face-frame frames are hardwood and are', () => {
  const app = room();
  put(app, 'SB-BASE', 24, { construction: 'face-frame', doors: '2', drawers: '0', shelves: '0' });
  assert.ok(app.view.cutList.totals.boardFeet > 0);
  assert.ok(app.view.cutList.cutList.some((r) => r.material === 'hardwood'));
});

test('a cabinet that cannot be built is reported, not fatal; the others still get parts', () => {
  const app = room();
  put(app, 'SB-BASE', 24, { construction: 'face-frame', doors: '2', drawers: '4' });
  put(app, 'SB-BASE', 24, {}, 24);
  const cl = app.view.cutList;
  assert.equal(cl.failed.length, 1);
  assert.equal(cl.totals.cabinets, 1);
  assert.match(cl.failed[0].message, /no room for doors/);
  assert.ok(app.view.warnings.some((w) => /^Cut list: B\d CB24 \(wall 1\): no parts/.test(w)));
});

test('only shop cabinets are built; a vendor catalog gets no cut list', () => {
  const app = room(sample);
  app.place(app.view.runs[0].id, 'B-STD', { width: 24, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } });
  assert.equal(app.view.cutList, null);
  assert.equal(buildProjectCutList(app.view.runs).totals.cabinets, 0);
});

test('settings are checked; save and load keep them', () => {
  assert.throws(() => normalizeShop({ sheet: { width: 0 } }), /Sheet width/);
  assert.throws(() => normalizeShop({ prices: { sheets: { 'plywood:0.75': 1.5 } } }), /integer cents/);
  assert.throws(() => normalizeShop({ drawerFrontHeight: -1 }), /Drawer front/);
  const app = room();
  put(app, 'SB-BASE', 24);
  app.setShop({ sheet: { length: 120 }, prices: { hardwoodBoardFootCents: 900 } });
  const b = createApp({ catalog: shop });
  b.load(app.save());
  assert.equal(b.shopSettings.sheet.length, 120);
  assert.equal(b.shopSettings.sheet.width, 48);
  assert.equal(b.shopSettings.prices.hardwoodBoardFootCents, 900);
  const old = JSON.parse(app.save());
  delete old.shop;
  const c = createApp({ catalog: shop });
  c.load(JSON.stringify(old));
  assert.equal(c.shopSettings.sheet.length, 96);
});

test('the CSV has one line per part with sizes in fractional inches', () => {
  const app = room();
  put(app, 'SB-BASE', 24);
  put(app, 'SB-BASE', 24, {}, 24);
  const csv = toCsv(cutListRows(app.view.cutList.cutList), CUT_LIST_COLUMNS).split('\n');
  assert.equal(csv[0], 'qty,part,length_in,width_in,thickness_in,material,grain,cabinets');
  assert.equal(csv.length, 1 + app.view.cutList.cutList.length);
  assert.ok(csv.includes('4,Side,34 1/2,23 1/4,3/4,plywood,length,B1 x4'), csv.join('\n'));
});
