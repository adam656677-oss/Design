// Kitchen work checks: the work triangle (NKBA guideline legs and total) and the counter beside the sink and the range.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { dimValues, defaultConfig } from '../app/catalogUi.js';
import { kitchenRuns, planKitchen, appliancePlacement } from '../src/cabinets/kitchenLayout.js';
import { TEMPLATES } from '../src/furniture/furniture.js';
import { workTriangle, counterBeside, TRIANGLE, LANDING } from '../src/cabinets/workTriangle.js';

test('the triangle: legs between 4 and 9 ft, the total no more than 26 ft', () => {
  const ok = workTriangle({ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 5 });
  assert.deepEqual(
    ok.legs.map((l) => l.ft),
    [6, 5, 7.8],
  );
  assert.equal(ok.total, 18.8);
  assert.deepEqual(ok.problems, []);
  const tight = workTriangle({ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 10 });
  assert.match(tight.problems.join(), /sink to range is 3 ft, under the 4 ft guideline/);
  assert.match(tight.problems.join(), /range to refrigerator is 10 ft, over the 9 ft guideline/);
  const big = workTriangle({ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 9, y: 9 });
  assert.match(big.problems.join(), /total 30\.7 ft, over the 26 ft guideline/);
  assert.equal(TRIANGLE.totalMax, 26);
  assert.deepEqual(LANDING.sink, { long: 24, short: 18 });
});

test('counter beside a span: touching base cabinets out to a gap or a tall cabinet', () => {
  const base = (u, width, extra = {}) => ({ u, width, depth: 24, bottom: 0, top: 34.5, ...extra });
  const run = { items: [base(0, 18), base(18, 15), base(33, 36, { sink: true }), base(69, 24), base(93, 24, { top: 84 }), base(130, 30)] };
  // the sink at 33..69: 18 + 15 on the left, 24 on the right (then a tall cabinet stops it)
  assert.deepEqual(counterBeside(run, 33, 69), { left: 33, right: 24 });
  // a gap of more than 1 in stops the counter
  assert.deepEqual(counterBeside(run, 117, 130), { left: 0, right: 30 });
});

// an L kitchen through the store, as the Kitchen layout dialog makes it
function kitchen(choose) {
  const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8')),
    app = createApp({ catalog });
  app.newRoom(14, 11);
  const south = Object.values(app.view.project.walls).find((w) => Math.abs(w.start.y) < 1e-9 && Math.abs(w.end.y) < 1e-9);
  app.addOpening(south.id, 'window', 5.5, 3, 3.5, 3.5);
  const plan = planKitchen({ runs: kitchenRuns(app.view.runs, 'L'), catalog, dimValues, choose });
  app.placeMany(
    'Kitchen layout',
    plan.cabinets.map((c) => ({
      runId: c.runId,
      sku: c.sku,
      selection: { ...defaultConfig(catalog, c.sku), width: c.width, ...(c.height ? { height: c.height } : {}) },
      u: c.u,
    })),
    plan.appliances.map((a) => {
      const run = app.view.runs.find((r) => r.id === a.runId),
        T = TEMPLATES[a.template];
      return { template: a.template, w: a.width, d: T.d, h: T.h, ...appliancePlacement(run, a.u, a.width, T.d) };
    }),
  );
  return app;
}

test('in the app: the Kitchen layout L kitchen passes; moving the refrigerator far away breaks the triangle', () => {
  const app = kitchen();
  const work = () => app.view.warnings.filter((w) => /^Work triangle|^Sink .*counter|^Range .*counter/.test(w));
  // the layout's own L kitchen passes every check: the refrigerator goes in first, so the range keeps counter on both sides,
  // and the dishwasher counts as counter beside the sink
  assert.deepEqual(work(), []);
  const fridge = Object.values(app.arch.furniture).find((f) => f.template === 'refrigerator');
  app.updateArch('furniture', fridge.id, { x: fridge.x + 40, y: fridge.y + 40 });
  assert.ok(
    work().some((w) => /^Work triangle: .*refrigerator.*over the 9 ft guideline/.test(w)),
    work().join('\n'),
  );
});

test('a sink with no range or refrigerator on the level (a vanity, say) is not judged as a kitchen', () => {
  const app = kitchen({ range: false, fridge: false, dishwasher: false });
  assert.ok(!app.view.warnings.some((w) => /^Sink .*counter|^Work triangle/.test(w)), app.view.warnings.join('\n'));
});
