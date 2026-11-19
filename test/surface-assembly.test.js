import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSurfaceAssembly } from '../src/cabinets/surfaceAssembly.js';
const run = (id) => ({ id, lengthIn: 60, items: [{ id: `${id}-base`, type: 'base', u: 0, width: 60, depth: 24, bottom: 0, top: 34.5 }] });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8);
test('straight assembly includes countertops and backsplash with separate prices', () => {
  const r = buildSurfaceAssembly([run('a')], { countertop: { pricePerSqFtCents: 144 }, backsplash: { pricePerSqFtCents: 144 } });
  assert.equal(r.valid, true);
  near(r.totals.countertopAreaSqFt, (60 * 25) / 144);
  near(r.totals.backsplashAreaSqFt, (60 * 4) / 144);
  assert.equal(r.totals.cents, 1500 + 240);
});
test('L-corner replaces two straight tops and subtracts their overlap once', () => {
  const r = buildSurfaceAssembly([run('a'), run('b')], { countertop: { pricePerSqFtCents: 144 }, lCorners: [{ a: 'a', b: 'b', frame: 'local-origin' }] });
  assert.equal(r.straight.length, 0);
  assert.equal(r.corners.length, 1);
  near(r.totals.countertopAreaSqFt, (60 * 25 * 2 - 25 * 25) / 144);
  assert.equal(r.totals.countertopCents, 2375);
  near(r.totals.backsplashAreaSqFt, (120 * 4) / 144);
});
test('window holes are inherited from each run by the backsplash', () => {
  const a = run('a');
  a.openings = [{ id: 'window', kind: 'window', u: 10, width: 20, bottom: 40, top: 50 }];
  const r = buildSurfaceAssembly([a], { backsplash: { style: 'full', openAreaTop: 54 } });
  near(r.totals.backsplashAreaSqFt, (60 * 18 - 20 * 10) / 144);
});
test('unsupported or ambiguous L-pairs are refused', () => {
  const runs = [run('a'), run('b')];
  assert.throws(() => buildSurfaceAssembly(runs, { lCorners: [{ a: 'a', b: 'b' }] }), /explicit frame/);
  assert.throws(
    () => buildSurfaceAssembly(runs, { countertop: { cutouts: [{ u: 10, width: 10 }] }, lCorners: [{ a: 'a', b: 'b', frame: 'local-origin' }] }),
    /cutouts/,
  );
  assert.throws(() => buildSurfaceAssembly([run('a'), run('a')]), /unique/);
});
test('invalid backsplash prevents a misleading quote and input stays unchanged', () => {
  const a = run('a');
  a.items.push({ id: 'wall', type: 'wall', u: 0, width: 60, depth: 12, bottom: 35, top: 65 });
  const before = JSON.stringify(a);
  const r = buildSurfaceAssembly([a], { backsplash: { style: 'full' } });
  assert.equal(r.valid, false);
  assert.equal(r.totals, null);
  assert.ok(r.problems.length > 0);
  assert.equal(JSON.stringify(a), before);
});
