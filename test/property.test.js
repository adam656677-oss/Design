// Property lines from deed calls, closure, area, setbacks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBearing, formatBearing, planLot, insetPolygon, setbackChecks } from '../src/site/property.js';

const close = (a, b, e = 1e-6) => Math.abs(a - b) < e;

test('bearings: quadrant forms and azimuths to degrees from north, and back', () => {
  assert.equal(parseBearing('N 45°30\'00" E'), 45.5);
  assert.equal(parseBearing('S 45 E'), 135);
  assert.equal(parseBearing('S 12-05-00 W'), 192 + 5 / 60);
  assert.equal(parseBearing('N 10 W'), 350);
  assert.equal(parseBearing('n90e'), 90);
  assert.equal(parseBearing('123.5'), 123.5);
  assert.ok(close(parseBearing('N 0°00\'36" E'), 0.01));
  assert.throws(() => parseBearing('N 95 E'), /at most 90/);
  assert.throws(() => parseBearing('NE 45'), /not a bearing/);
  assert.equal(formatBearing(45.5), 'N 45°30\'00" E');
  assert.equal(formatBearing(192 + 5 / 60), 'S 12°05\'00" W');
});

const rect = (setbacks = [25, 8, 25, 8]) => ({
  name: 'Lot 7',
  calls: [
    { bearing: 'N 0 E', distance: 100, setback: setbacks[0] },
    { bearing: 'N 90 E', distance: 60, setback: setbacks[1] },
    { bearing: 'S 0 E', distance: 100, setback: setbacks[2] },
    { bearing: 'S 90 W', distance: 60, setback: setbacks[3] },
  ],
});

test('a 60 x 100 lot closes, with area, acres, perimeter and the setback line', () => {
  const p = planLot(rect());
  assert.ok(p.ok, p.problems.join());
  assert.equal(p.misclosure, 0);
  assert.equal(p.area, 6000);
  assert.equal(p.acres, 0.1377);
  assert.equal(p.perimeter, 320);
  // the west line (going north) has a 25 ft setback, the north line 8 ft, and so on
  const xs = p.setbackLine.map((q) => q.x),
    ys = p.setbackLine.map((q) => q.y);
  assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [25, 35, 8, 92]);
  assert.equal(p.buildableArea, 10 * 84);
});

test('a small miss is spread over the corners; a big miss or a bad call is a problem', () => {
  const r = rect();
  r.calls[1].distance = 60.02;
  const p = planLot(r);
  assert.ok(p.ok);
  assert.ok(p.misclosure > 0.019 && p.misclosure < 0.021);
  assert.match(p.notes.join(), /1 in 16001/);
  const b = rect();
  b.calls[1].distance = 70;
  assert.match(planLot(b).problems.join(), /do not close/);
  const bad = rect();
  bad.calls[2].bearing = 'south';
  assert.match(planLot(bad).problems.join(), /Line 3: "south" is not a bearing/);
  assert.match(planLot(rect([40, 40, 40, 40])).problems.join(), /larger than the lot/);
});

test('inset works the same for clockwise and counter-clockwise outlines', () => {
  const sq = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ];
  const a = insetPolygon(sq, [1, 1, 1, 1]),
    b = insetPolygon([...sq].reverse(), [1, 1, 1, 1]);
  for (const P of [a, b]) {
    assert.deepEqual([Math.min(...P.map((q) => q.x)), Math.max(...P.map((q) => q.x))], [1, 9]);
  }
});

test('structures outside the lot or inside the setbacks are flagged', () => {
  const p = planLot(rect());
  const box = (x0, y0, x1, y1) => [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
  assert.deepEqual(setbackChecks(p, [{ name: 'House', points: box(26, 10, 34, 90) }]), []);
  assert.match(setbackChecks(p, [{ name: 'House', points: box(20, 10, 34, 90) }]).join(), /House is inside the setbacks of Lot 7/);
  assert.match(setbackChecks(p, [{ name: 'Shed', points: box(55, 10, 65, 20) }]).join(), /Shed is outside the property lines/);
});

test('in the app: the house inside the setbacks passes, moved into them it is flagged, and the property sheet lists the calls', async () => {
  const { readFileSync } = await import('node:fs');
  const { createApp } = await import('../app/store.js');
  const { importCatalog } = await import('../src/catalog/catalog.js');
  const { buildSheets } = await import('../app/sheets.js');
  const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
  const app = createApp({ catalog });
  app.newRoom(8, 20); // 0..8 x 0..20
  app.addArch('lots', { ...rect(), start: { x: -30, y: -40 } }); // lot -30..30 x -40..60, setback line -5..5 x -32..52
  const probs = () => app.view.arch.problems.filter((t) => /^Property/.test(t));
  assert.match(probs().join(), /The house is inside the setbacks/, 'x 0..8 reaches past x 5');
  const lot = Object.values(app.arch.lots)[0];
  app.updateArch('lots', lot.id, { start: { x: -26, y: -40 } }); // setback line -1..9
  assert.deepEqual(probs(), []);
  const page = buildSheets(app.view, { catalog }).find((p) => p.title === 'Property plan');
  assert.match(page.html, /N 0°00/);
  assert.match(page.html, /6000 sq ft/);
  assert.match(page.html, /class="lot-line/);
});
