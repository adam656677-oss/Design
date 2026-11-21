// Play area accessibility: ADA 2010 Standards 240 and 1008 (Access Board guide, Chapter 10).
import test from 'node:test';
import assert from 'node:assert/strict';
import { planPlay, planSurfacing } from '../src/playground/playground.js';
import { accessibilityChecks, groundRequired, planRoute } from '../src/playground/access.js';

test('Table 240.2.1.2: ground-level components and types by the number of elevated components', () => {
  assert.deepEqual(groundRequired(1), { components: 0, types: 0 });
  assert.deepEqual(groundRequired(3), { components: 1, types: 1 });
  assert.deepEqual(groundRequired(9), { components: 3, types: 3 });
  assert.deepEqual(groundRequired(15), { components: 5, types: 3 });
  assert.deepEqual(groundRequired(21), { components: 7, types: 4 });
  assert.equal(groundRequired(24), null, 'the 23 to 25 row is left for the designer to confirm');
  assert.deepEqual(groundRequired(26), { components: 9, types: 5 });
  assert.deepEqual(groundRequired(31), { components: 10, types: 5 });
});

const route = (pts, width = 60) => planRoute({ name: 'Route', width, points: pts.map(([x, y]) => ({ x, y })) }).route;

test('a route is required; one of each ground-level type must be on it', () => {
  const swing = planPlay({ id: 's', template: 'swing2', x: 0, y: 0, groundType: 'swing' });
  const rider = planPlay({ id: 'r', template: 'springRider', x: 30, y: 0, groundType: 'rocking' });
  assert.match(accessibilityChecks({ play: [swing, rider] }).problems.join(), /no accessible route/);
  const toSwing = route([
    [-10, 4],
    [0, 4],
  ]);
  const r1 = accessibilityChecks({ play: [swing, rider], routes: [toSwing] });
  assert.match(r1.problems.join(), /No rocking ground-level/);
  assert.equal(r1.facts.typesOnRoute, 1);
  const both = route([
    [-10, 4],
    [0, 4],
    [31, 4],
  ]);
  assert.equal(accessibilityChecks({ play: [swing, rider], routes: [both] }).problems.length, 0);
});

test('elevated components: half reached by ramp or transfer; 20 or more need ramps to a quarter; ground-level count by the table', () => {
  const big = (elevated, ramp, transfer) => planPlay({ id: 'b', template: 'structure512', elevated, elevatedRamp: ramp, elevatedTransfer: transfer });
  const r = route([
    [-10, 0],
    [0, 0],
  ]);
  assert.match(accessibilityChecks({ play: [big(6, 0, 2)], routes: [r] }).problems.join(), /Only 2 of 6 elevated/);
  const p6 = accessibilityChecks({ play: [big(6, 0, 3)], routes: [r] }).problems.join();
  assert.doesNotMatch(p6, /elevated play components are reached/);
  assert.match(p6, /need at least 2 ground-level components/);
  assert.match(accessibilityChecks({ play: [big(20, 4, 10)], routes: [r] }).problems.join(), /ramps must reach at least a quarter/);
  assert.match(accessibilityChecks({ play: [big(24, 12, 0)], routes: [r] }).notes.join(), /confirm the ground-level count for 23 to 25/);
});

test('route width: 60 in, or 44 in in a play area under 1,000 sq ft; the surface it crosses must meet ASTM F1951', () => {
  const swing = planPlay({ id: 's', template: 'swing2', x: 0, y: 0, groundType: 'swing' });
  const r44 = route(
    [
      [-10, 4],
      [0, 4],
    ],
    44,
  );
  const small = planSurfacing({
    id: 'a',
    material: 'pouredRubber',
    rated: 10,
    points: [
      { x: -12, y: -20 },
      { x: 18, y: -20 },
      { x: 18, y: 10 },
      { x: -12, y: 10 },
    ],
  });
  assert.ok(small.area < 1000 && small.accessible);
  assert.equal(accessibilityChecks({ play: [swing], surfacing: [small], routes: [r44] }).problems.length, 0);
  const large = planSurfacing({
    id: 'a',
    material: 'pouredRubber',
    rated: 10,
    points: [
      { x: -20, y: -30 },
      { x: 30, y: -30 },
      { x: 30, y: 30 },
      { x: -20, y: 30 },
    ],
  });
  assert.match(accessibilityChecks({ play: [swing], surfacing: [large], routes: [r44] }).problems.join(), /44 in wide; .* need 60 in/);
  const sand = planSurfacing({ id: 'a', name: 'Sand', material: 'sand', points: small.surfacing.points });
  assert.equal(sand.accessible, false);
  assert.match(
    accessibilityChecks({ play: [swing], surfacing: [sand], routes: [r44] }).problems.join(),
    /crosses Sand, which is not marked as meeting ASTM F1951/,
  );
  const ewf = planSurfacing({ id: 'a', material: 'ewf', rated: 10, f1951: false, points: small.surfacing.points });
  assert.equal(ewf.accessible, false, 'the designer can say a surface is not certified');
});
