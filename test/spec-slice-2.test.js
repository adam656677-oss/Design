import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importCatalog, findProduct, configureProduct, orderCode, validateCatalog } from '../src/catalog/catalog.js';
import { createApp } from '../app/store.js';
import { defaultConfig, dimValues } from '../app/catalogUi.js';
import { composeCatalogs } from '../src/catalog/compose.js';

const km = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const code = (sku, width, height, hand) => {
  const p = findProduct(km, sku),
    d = p.dims;
  return orderCode(p, { width, height: height ?? d.height.values[0], depth: d.depth.values[0], options: hand ? { hand } : {} });
};

test('the second slice adds tall utility, oven and vanity families and changes nothing already there', () => {
  assert.deepEqual(validateCatalog(km), []);
  assert.equal(km.products.length, 133);
  for (const sku of ['B1D', 'SB2D', 'BBC', 'WBC24', 'EZR33', 'BF3']) assert.ok(findProduct(km, sku), sku);
  assert.equal(km.products.filter((p) => p.type === 'tall').length, 57);
  assert.equal(km.products.filter((p) => p.type === 'vanity').length, 8);
  assert.ok(km.products.every((p) => p.price.baseCents === 0));
});

test('utility cabinet order codes follow the book: size digits, hand or BUTT, .ET/.EB, .SH', () => {
  assert.equal(code('U66-24-1D', 9, 66, 'R'), 'U92466 R.SH');
  assert.equal(code('U66-24-1D', 24, 66, 'L'), 'U242466 L.SH');
  assert.equal(code('U66-24-2D', 24), 'U242466 BUTT.SH');
  assert.equal(code('U66-24-2D', 27), 'U272466.SH'); // "(Butt)" is printed for 27 in but is not part of the code
  assert.equal(code('U54-12-1D', 15, 54, 'L'), 'U151254 L.SH');
  assert.equal(code('UET-24-2D', 36, 93), 'U362493 BUTT.ET.SH');
  assert.equal(code('UEB-12-1D', 12, 87, 'R'), 'U121287 R.EB.SH');
});

test('utility cabinets: single doors 9 to 24, double doors 24 to 36, extended 84 to 96, 12 or 24 deep', () => {
  const s = findProduct(km, 'UET-12-1D'),
    d = findProduct(km, 'U66-24-2D');
  assert.deepEqual([s.dims.width.values, s.dims.height.values, s.dims.depth.values], [[9, 12, 15, 18, 21, 24], [84, 87, 90, 93, 96], [12]]);
  assert.deepEqual([d.dims.width.values, d.dims.height.values, d.dims.depth.values], [[24, 27, 30, 33, 36], [66], [24]]);
  assert.deepEqual(s.options, { hand: ['L', 'R'] });
  assert.deepEqual(d.options, {});
});

test('oven cabinets: 31 1/2 in wide is ordered as 31; BUTT only on 33; D for a double oven, S for a single', () => {
  assert.equal(code('OC3D', 31.5, 84), 'OC312484D');
  assert.equal(code('OC3D', 33, 93), 'OC332493 BUTTD');
  assert.equal(code('OC3D', 24, 96), 'OC242496D');
  assert.equal(code('OC3S', 27, 90), 'OC272490S');
  assert.equal(code('OC3S', 33, 87), 'OC332487 BUTTS');
  const s = findProduct(km, 'OC3S');
  assert.deepEqual(s.appliance.cutOut['24'], { minWidth: 21, maxWidth: 22, minHeight: 21, maxHeight: 33.8125 });
  assert.deepEqual(s.appliance.cutOut['31.5'], { minWidth: 25.5, maxWidth: 29.5, minHeight: 21, maxHeight: 33.8125 });
  assert.equal(findProduct(km, 'OC3D').appliance.count, 2);
});

test('vanity base drawer and sink base: 18 or 21 deep, 31 1/2 or 34 1/2 high (codes 31 and 34)', () => {
  assert.equal(code('VBD-18-31', 15, 31.5), 'VBD151831');
  assert.equal(code('VSB-21-34', 36, 34.5), 'VSB362134');
  assert.deepEqual(findProduct(km, 'VBD-21-31').dims.width.values, [12, 15, 18]); // the shorter drawer base stops at 18
  assert.deepEqual(findProduct(km, 'VSB-18-34').dims.width.values, [24, 27, 30, 33, 36, 39, 42, 45, 48, 60]);
  assert.ok(findProduct(km, 'VSB-18-34').sink && !findProduct(km, 'VBD-18-34').sink);
});

test('every new product configures at its default size and gets the code its pattern says', () => {
  for (const p of km.products.slice(45)) {
    const cfg = defaultConfig(km, p.sku),
      r = configureProduct(km, p.sku, cfg);
    assert.equal(r.valid, true, `${p.sku}: ${r.problems}`);
    assert.ok(r.snapshot.code && /^[A-Z]+\d+/.test(r.snapshot.code), `${p.sku}: ${r.snapshot.code}`);
    for (const w of dimValues(p.dims.width))
      for (const h of dimValues(p.dims.height)) assert.equal(configureProduct(km, p.sku, { ...cfg, width: w, height: h }).valid, true, `${p.sku} ${w} x ${h}`);
  }
});

test('a kitchen with a tall oven cabinet, a utility pantry and a vanity sink base: placed, no checks, a top over the vanity', () => {
  const app = createApp({ catalog: km });
  app.newRoom(14, 10);
  const run = app.view.runs[0].id,
    put = (sku, o = {}, u) => app.place(run, sku, { ...defaultConfig(km, sku), ...o }, u);
  put('OC3D', { width: 30 }, 0);
  put('U66-24-1D', { width: 18 }, 30);
  put('VSB-21-34', { width: 36 }, 48);
  const items = app.view.runs[0].items;
  assert.deepEqual(
    items.map((i) => i.code),
    ['OC302484D', 'U182466 L.SH', 'VSB362134'],
  );
  assert.deepEqual(
    items.map((i) => i.type),
    ['tall', 'tall', 'vanity'],
  );
  assert.deepEqual(
    items.map((i) => i.top - i.bottom),
    [84, 66, 34.5],
  );
  assert.equal(app.view.warnings.length, 0);
  assert.equal(app.view.conflicts.length, 0);
  app.setSurfaces({ on: true });
  assert.equal(app.view.surfaces.tops.length, 1);
  assert.equal(app.view.surfaces.tops[0].cutouts.length, 1); // the vanity gets a top with a sink cutout, the tall ones do not
  app.setTrim({ on: true });
  assert.ok(app.view.trim.toeKick.boards.length >= 1);
});

test('the second slice composes with the shop catalog and does not clash with its option groups', () => {
  const shop = importCatalog(readFileSync(new URL('../data/shop-catalog.json', import.meta.url), 'utf8'));
  const mixed = composeCatalogs(km, shop);
  assert.equal(mixed.products.length, 133 + shop.products.length);
});

test('wall microwave cabinets: 27 and 30 wide, 18-24 deep, 36-45 high; BUTT only on 30; the extended opening has its printed cut-out sizes', () => {
  assert.equal(code('WMC', 27, 36), 'WMC271836'); // depth is the first listed, 18
  const wmc = findProduct(km, 'WMC'),
    c = (w, d, h) => orderCode(wmc, { width: w, depth: d, height: h });
  assert.equal(c(27, 21, 39), 'WMC272139');
  assert.equal(c(30, 24, 45), 'WMC302445 BUTT');
  assert.equal(c(30, 18, 42), 'WMC301842 BUTT');
  assert.deepEqual(
    [wmc.dims.width.values, wmc.dims.height.values, wmc.dims.depth.values],
    [
      [27, 30],
      [36, 39, 42, 45],
      [18, 21, 24],
    ],
  );
  const e = findProduct(km, 'WMCE');
  assert.deepEqual(e.dims.depth.values, [21, 24]);
  assert.deepEqual(e.appliance.cutOut['30x36'], { minWidth: 19, maxWidth: 28, minHeight: 16, maxHeight: 22.5 });
  assert.equal(Object.keys(e.appliance.cutOut).length, 8);
  assert.equal(orderCode(e, { width: 27, depth: 24, height: 45 }), 'WMCE272445');
});

test('the third slice adds the wall top hinge cabinets; every code printed on the page is a code here and nothing else is', () => {
  assert.deepEqual(validateCatalog(km), []);
  assert.equal(km.products.length, 133);
  const codes = (prefix) =>
    km.products
      .filter((p) => p.sku.startsWith(prefix) && /\d$/.test(p.sku))
      .flatMap((p) => p.dims.width.values.map((w) => orderCode(p, { width: w, height: p.dims.height.values[0], depth: p.dims.depth.values[0], options: {} })));
  const thg = codes('WTHG'),
    rthg = km.products
      .filter((p) => p.sku.startsWith('WRTHG'))
      .flatMap((p) => p.dims.width.values.map((w) => orderCode(p, { width: w, height: p.dims.height.values[0], depth: 24, options: {} })));
  assert.equal(thg.length, 51);
  assert.equal(rthg.length, 30);
  assert.ok(thg.includes('WTHG1512') && thg.includes('WTHG4824') && thg.includes('WTHG2721') && thg.includes('WTHG3918'));
  assert.ok(!thg.includes('WTHG1521') && !thg.includes('WTHG2421'), 'a 21 in high top hinge cabinet starts at 27 in wide');
  assert.ok(
    rthg.includes('WRTHG3012') && rthg.includes('WRTHG4824') && !rthg.some((c) => /^WRTHG(15|18|21|24|27)/.test(c)),
    'refrigerator top hinge cabinets start at 30 in wide',
  );
});

test('a top hinge cabinet places on a wall like any other wall cabinet', () => {
  const app = createApp({ catalog: km });
  app.newRoom(14, 12);
  const run = app.view.runs[0];
  app.place(run.id, 'WTHG18', { ...defaultConfig(km, 'WTHG18'), width: 30 }, 0);
  const it = app.view.runs[0].items[0];
  assert.equal(it.code, 'WTHG3018');
  assert.equal(it.top - it.bottom, 18);
  assert.equal(it.depth, 12);
  assert.throws(() => app.place(run.id, 'WTHG21', { ...defaultConfig(km, 'WTHG21'), width: 24 }, 40), /width|allowed|24/i);
});

test('wall hood boxes: shallow box 30 and 36 wide, deep box 36 and 42 wide, real depths 19 and 22 5/16, nominal depth in the code', () => {
  const a = findProduct(km, 'WHB-18'),
    b = findProduct(km, 'WHB-21');
  assert.deepEqual(a.dims.width.values, [30, 36]);
  assert.deepEqual(b.dims.width.values, [36, 42]);
  assert.deepEqual(a.dims.depth.values, [19]);
  assert.deepEqual(b.dims.depth.values, [22.3125]);
  const c = (p, width, height) => orderCode(p, { width, height, depth: p.dims.depth.values[0], options: {} });
  assert.equal(c(a, 30, 18), 'WHB301818');
  assert.equal(c(a, 36, 23.5), 'WHB361824');
  assert.equal(c(b, 42, 36), 'WHB422136');
  assert.equal(c(b, 36, 30), 'WHB362130');
  const sel = (p, width) => ({ width, height: 18, depth: p.dims.depth.values[0], options: {} });
  assert.equal(configureProduct(km, 'WHB-18', sel(a, 36)).valid, true);
  assert.equal(configureProduct(km, 'WHB-18', sel(a, 42)).valid, false);
});

test('wall hood boxes with a valance: height includes the valance, .CV or .ST ends the code', () => {
  const cv = findProduct(km, 'WHB-18-CV'),
    st = findProduct(km, 'WHB-21-ST');
  assert.deepEqual(cv.dims.height.values, [21, 26.5, 33, 39]);
  assert.deepEqual(st.dims.width.values, [36, 42]);
  const c = (p, width, height) => orderCode(p, { width, height, depth: p.dims.depth.values[0], options: {} });
  assert.equal(c(cv, 30, 21), 'WHB301821.CV');
  assert.equal(c(cv, 36, 26.5), 'WHB361827.CV');
  assert.equal(c(st, 42, 39), 'WHB422139.ST');
  assert.equal(c(st, 36, 33), 'WHB362133.ST');
  assert.equal(configureProduct(km, 'WHB-21-ST', { width: 30, height: 33, depth: 22.3125, options: {} }).valid, false);
});

test('vanity wall cabinets: single door 12 and 15 with a hand, double door 24 and 27, 4 5/8 or 8 deep, 30 or 36 high', () => {
  const one = findProduct(km, 'VW-04-1D'),
    two = findProduct(km, 'VW-08-2D');
  assert.deepEqual(one.dims.width.values, [12, 15]);
  assert.deepEqual(two.dims.width.values, [24, 27]);
  assert.deepEqual(one.dims.depth.values, [4.625]);
  assert.deepEqual(two.dims.depth.values, [8]);
  assert.deepEqual(two.dims.height.values, [30, 36]);
  const c = (p, width, height, hand) => orderCode(p, { width, height, depth: p.dims.depth.values[0], options: hand ? { hand } : {} });
  assert.equal(c(one, 12, 30, 'R'), 'VW120430 R');
  assert.equal(c(one, 15, 36, 'L'), 'VW150436 L');
  assert.equal(c(two, 24, 30), 'VW240830');
  assert.equal(c(two, 27, 36), 'VW270836');
  assert.equal(configureProduct(km, 'VW-04-1D', { width: 24, height: 30, depth: 4.625, options: { hand: 'R' } }).valid, false);
});

test('vanity linen cabinets: each family keeps its own widths and depths, and the order code carries hand and drawer count', () => {
  const c = (sku, width, depth, hand) => {
    const p = findProduct(km, sku);
    return orderCode(p, { width, height: p.dims.height.values[0], depth, options: { hand } });
  };
  assert.equal(c('VLC-88', 15, 12, 'R'), 'VLC151288 R');
  assert.equal(c('VLC-88', 21, 21, 'L'), 'VLC212188 L');
  assert.equal(c('VLC-88-3DR', 18, 18, 'R'), 'VLC181888 R.3');
  assert.equal(c('VLC-88-4DR', 15, 21, 'L'), 'VLC152188 L.4');
  assert.equal(c('VLC-48', 18, 15, 'R'), 'VLC181548 R');
  assert.equal(c('VLC-52-2DR', 15, 12, 'L'), 'VLC151252 L.2');
  assert.equal(c('VLC-52-3DR', 15, 21, 'R'), 'VLC152152 R.3');
  assert.deepEqual(findProduct(km, 'VLC-88-3DR').dims.depth.values, [18, 21]);
  assert.deepEqual(findProduct(km, 'VLC-52-2DR').dims.width.values, [15]);
  assert.equal(
    configureProduct(km, 'VLC-88-3DR', { width: 15, height: 88.5, depth: 12, options: { hand: 'R' } }).valid,
    false,
    'no three-drawer linen 12 deep',
  );
});

test('vanity utility cabinets: 9 wide exists only in the shelf versions, the roll-out versions start at 15, BUTT on double doors except 27', () => {
  const code = (sku, width, height, hand) => {
    const p = findProduct(km, sku);
    return orderCode(p, { width, height, depth: p.dims.depth.values[0], options: hand ? { hand } : {} });
  };
  assert.deepEqual(findProduct(km, 'VU-21-SH-1D').dims.width.values, [9, 12, 15, 18, 21, 24]);
  assert.deepEqual(findProduct(km, 'VU-18-ROT-1D').dims.width.values, [15, 18, 21, 24]);
  assert.equal(code('VU-21-SH-1D', 9, 84, 'R'), 'VU92184 R.ET.SH');
  assert.equal(code('VU-18-ROT-1D', 24, 96, 'L'), 'VU241896 L.ET.4DXROT');
  assert.equal(code('VU-21-SH-2D', 24, 90), 'VU242190 BUTT.ET.SH');
  assert.equal(code('VU-21-SH-2D', 27, 90), 'VU272190.ET.SH');
  assert.equal(code('VU-18-ROT-2D', 36, 87), 'VU361887 BUTT.ET.4DXROT');
  assert.equal(findProduct(km, 'VU-18-SH-2D').dims.height.values.join(), '84,87,90,93,96');
});

test('stack, pantry and walk-through cabinets: every printed code is a code here (counted per family), with the right tags', () => {
  const total = (prefix) =>
    km.products.filter((p) => p.sku.startsWith(`${prefix}-`)).reduce((n, p) => n + p.dims.width.values.length * p.dims.height.values.length, 0);
  assert.deepEqual(['UST', 'PS', 'MSP', 'TPP', 'WTP'].map(total), [220, 135, 20, 30, 10]);
  const code = (sku, width, height, hand) => {
    const p = findProduct(km, sku);
    return orderCode(p, { width, height, depth: p.dims.depth.values[0], options: hand ? { hand } : {} });
  };
  assert.equal(code('UST-24-ETSH-1D', 9, 84, 'R'), 'UST92484 R.ET.SH');
  assert.equal(code('UST-12-EBSH-2D', 24, 96), 'UST241296 BUTT.EB.SH');
  assert.equal(code('UST-12-EBSH-2D', 27, 96), 'UST271296.EB.SH');
  assert.equal(code('PS-24-3-1D', 18, 90, 'L'), 'PS182490 L.3');
  assert.equal(code('PS-24-4-2D', 36, 93), 'PS362493 BUTT.4');
  assert.equal(code('MSP-24-ET-2D', 36, 87), 'MSP362487 BUTT.ET');
  assert.equal(code('MSP-24-EB-1D', 24, 84, 'R'), 'MSP242484 R.EB');
  assert.equal(code('TPP-24-ET-1D', 9, 96, 'L'), 'TPP92496 L.ET');
  assert.equal(code('WTP-24-2D', 33, 90), 'WTP332490 BUTT');
  assert.deepEqual(findProduct(km, 'WTP-24-2D').dims.width.values, [33, 36]);
  assert.deepEqual(findProduct(km, 'TPP-24-EB-1D').dims.width.values, [9, 12, 15]);
});

test('single-code vanity cabinets: hamper, top mount hamper, towel storage, double wastebasket linen and the vertical lift door', () => {
  const code = (sku, width, depth, height, hand) => {
    const p = findProduct(km, sku);
    return orderCode(p, { width, height, depth, options: hand ? { hand } : {} });
  };
  assert.equal(code('VHLC', 18, 21, 88.5, 'R'), 'VHLC182188 R');
  assert.equal(code('VHLCT', 18, 21, 88.5, 'L'), 'VHLCT182188 L');
  assert.equal(code('VTL', 24, 21, 88.5), 'VTL242188');
  assert.equal(code('VLCWBT', 15, 21, 88.5, 'R'), 'VLCWBT152188 R.2');
  assert.equal(code('VV', 18, 15, 52.5, 'L'), 'VV181552 L');
  assert.deepEqual(findProduct(km, 'VV').dims.depth.values, [12, 15, 18, 21]);
});
