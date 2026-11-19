// The kitchen layout: runs for one-wall, galley, L and U kitchens, the sink under the window with the dishwasher beside it, appliances placed against
// the walls, the rest filled with cabinets from whichever catalog is loaded, and all of it one undo step.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { dimValues, defaultConfig } from '../app/catalogUi.js';
import { kitchenRuns, planKitchen, appliancePlacement, KITCHEN } from '../src/cabinets/kitchenLayout.js';
import { TEMPLATES } from '../src/furniture/furniture.js';
import { inchesToFeet } from '../src/core/scale.js';

const cat = (f) => importCatalog(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
// a 14 x 11 ft room with a 3 ft window centred on the long south wall, sill at 42 in
function kitchen(catalog) {
  const app = createApp({ catalog });
  app.newRoom(14, 11);
  const south = Object.values(app.view.project.walls).find((w) => Math.abs(w.start.y) < 1e-9 && Math.abs(w.end.y) < 1e-9);
  app.addOpening(south.id, 'window', 5.5, 3, 3.5, 3.5);
  return { app, south };
}
// lay the plan out through the store, as the dialog does
function apply(app, catalog, plan) {
  const cabs = plan.cabinets.map((c) => ({
    runId: c.runId,
    sku: c.sku,
    selection: { ...defaultConfig(catalog, c.sku), width: c.width, ...(c.height ? { height: c.height } : {}) },
    u: c.u,
  }));
  const pieces = plan.appliances.map((a) => {
    const run = app.view.runs.find((r) => r.id === a.runId),
      T = TEMPLATES[a.template];
    return { template: a.template, w: a.width, d: T.d, h: T.h, ...appliancePlacement(run, a.u, a.width, T.d) };
  });
  return app.placeMany('Kitchen layout', cabs, pieces);
}

test('which walls: the longest for one wall, the opposite one for a galley, the corners for L and U', () => {
  const { app } = kitchen(cat('sample-catalog.json'));
  const runs = app.view.runs;
  assert.equal(kitchenRuns(runs, 'one').length, 1);
  assert.equal(kitchenRuns(runs, 'one')[0].lengthIn, Math.max(...runs.map((r) => r.lengthIn)));
  const g = kitchenRuns(runs, 'galley');
  assert.equal(g.length, 2);
  assert.ok(g[0].link.dir.x * g[1].link.dir.x + g[0].link.dir.y * g[1].link.dir.y < -0.9, 'galley runs face each other');
  assert.equal(kitchenRuns(runs, 'L').length, 2);
  assert.equal(kitchenRuns(runs, 'U').length, 3);
});

for (const [file, label] of [
  ['kraftmaid-2022-23-slice.json', 'KraftMaid'],
  ['shop-catalog.json', 'shop-built'],
  ['sample-catalog.json', 'sample'],
]) {
  test(`an L kitchen from the ${label} catalog: sink under the window, dishwasher beside it, range and fridge placed, cabinets that do not overlap, one undo step`, () => {
    const catalog = cat(file),
      { app, south } = kitchen(catalog);
    const runs = kitchenRuns(app.view.runs, 'L'),
      plan = planKitchen({ runs, catalog, dimValues });
    const sink = plan.cabinets.find((c) => c.role === 'sink');
    assert.ok(sink, 'a sink base or a stand-in');
    const mainRun = runs[0];
    assert.equal(mainRun.wallId, south.id, 'the long wall with the window is the main run');
    const win = mainRun.openings.find((o) => o.bottom >= 36);
    assert.ok(Math.abs(sink.u + sink.width / 2 - (win.u + win.width / 2)) < 0.01, 'the sink is centred under the window');
    const dw = plan.appliances.find((a) => a.template === 'dishwasher');
    assert.ok(dw && (Math.abs(dw.u - (sink.u + sink.width)) < 1e-6 || Math.abs(dw.u + dw.width - sink.u) < 1e-6), 'the dishwasher is beside the sink');
    assert.ok(
      plan.appliances.some((a) => a.template === 'range' && a.runId === runs[1].id),
      'the range is on the second wall',
    );
    assert.ok(plan.appliances.some((a) => a.template === 'refrigerator'));
    // nothing overlaps on a run at base or wall height
    for (const r of runs)
      for (const role of [['base', 'sink'], ['wall']]) {
        const xs = [
          ...plan.cabinets.filter((c) => c.runId === r.id && role.includes(c.role)),
          ...(role[0] === 'base' ? plan.appliances.filter((a) => a.runId === r.id) : []),
        ].sort((a, b) => a.u - b.u);
        for (let i = 1; i < xs.length; i++) assert.ok(xs[i].u >= xs[i - 1].u + xs[i - 1].width - 1e-6, `${label}: overlap on ${r.id}`);
      }
    const before = app.history.labels.length;
    const skipped = apply(app, catalog, plan);
    assert.deepEqual(skipped, [], `${label}: every cabinet fits`);
    assert.equal(app.history.labels.length, before + 1, 'one undo step');
    const placed = app.view.runs.reduce((n, r) => n + r.items.length, 0);
    assert.equal(placed, plan.cabinets.length);
    assert.equal(app.view.arch.furniture.length, plan.appliances.length);
    assert.ok(!app.view.warnings.some((w) => /Furniture: .*(runs into a wall|overlap)/.test(w)), app.view.warnings.join('\n'));
    app.undo();
    assert.equal(
      app.view.runs.reduce((n, r) => n + r.items.length, 0),
      0,
    );
    assert.equal(app.view.arch.furniture.length, 0);
  });
}

test('an appliance stands with its back on the wall face, inside the room, along the run', () => {
  const { app } = kitchen(cat('sample-catalog.json'));
  for (const run of app.view.runs) {
    const p = appliancePlacement(run, 24, 30, 26);
    const f = createApp({ catalog: cat('sample-catalog.json') });
    f.newRoom(14, 11);
    f.addArch('furniture', { template: 'range', w: 30, d: 26, h: 36, ...p });
    const fp = f.view.arch.furniture[0].footprint,
      { origin, dir } = run.link,
      n = { x: -dir.y, y: dir.x };
    // every corner is between the wall face (0) and the front (26 in) and between u = 24 and 54 in
    for (const q of fp) {
      const du = ((q.x - origin.x) * dir.x + (q.y - origin.y) * dir.y) / inchesToFeet(1),
        dv = ((q.x - origin.x) * n.x + (q.y - origin.y) * n.y) / inchesToFeet(1);
      assert.ok(du > 24 - 0.01 && du < 54 + 0.01 && dv > -0.01 && dv < 26 + 0.01, JSON.stringify({ du, dv, run: run.id }));
    }
  }
});

test('one-wall and U layouts, and no sink, range or uppers when they are not wanted', () => {
  const catalog = cat('kraftmaid-2022-23-slice.json'),
    { app } = kitchen(catalog);
  const one = planKitchen({ runs: kitchenRuns(app.view.runs, 'one'), catalog, dimValues, choose: { uppers: false } });
  assert.ok(one.cabinets.every((c) => c.role !== 'wall'));
  assert.equal(new Set(one.appliances.map((a) => a.runId)).size, 1);
  const bare = planKitchen({
    runs: kitchenRuns(app.view.runs, 'U'),
    catalog,
    dimValues,
    choose: { sink: false, range: false, fridge: false, dishwasher: false },
  });
  assert.equal(bare.appliances.length, 0);
  assert.ok(!bare.cabinets.some((c) => c.role === 'sink'));
  assert.ok(bare.notes.some((n) => /corner/.test(n)));
  assert.equal(KITCHEN.cornerClear, 24);
});
