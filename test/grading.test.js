import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTerrain, normalizeSite } from '../src/arch/terrain.js';
import { planGrading, normalizeSpot, normalizeGrading, proposedSurface } from '../src/site/grading.js';

const grid = (f) => {
  const pts = [];
  for (let x = 0; x <= 100; x += 20) for (let y = 0; y <= 100; y += 20) pts.push({ x, y, z: f(x, y) });
  return pts;
};
const pad = {
  polygon: [
    { x: 40, y: 40 },
    { x: 60, y: 40 },
    { x: 60, y: 60 },
    { x: 40, y: 60 },
  ],
  elevation: 101,
};

test('the proposed surface is flat on the pad and falls round it', () => {
  const site = normalizeSite({ points: grid((x) => 100 + 0.02 * x), pad, grading: { on: true } });
  const existing = buildTerrain(site);
  const { terrain: P, ring } = proposedSurface(site, [], normalizeGrading({ on: true }), existing);
  assert.equal(ring.length, 4);
  assert.equal(P.elevationAt(50, 50), 101);
  assert.equal(P.elevationAt(45, 55), 101);
  // 10 ft out on the low (west) side: the existing ground (100.6) is above 100.5, so the ring is cut to 100.5
  assert.equal(P.elevationAt(30, 50), 100.5);
  // on the high (east) side the existing ground at x = 70 is 101.4, the ring is still 100.5
  assert.equal(P.elevationAt(70, 50), 100.5);
});

test('spots, contours, arrows and earthwork', () => {
  const site = normalizeSite({ points: grid((x) => 100 + 0.02 * x), pad, interval: 0.5 });
  site.grading = { on: true };
  const existing = buildTerrain(site);
  const g = planGrading(site, [normalizeSpot({ name: 'A', x: 90, y: 90, z: 103 })], existing);
  assert.ok(g.ok, g.problems.join(' | '));
  assert.equal(g.spots[0].existing, 101.8);
  assert.equal(g.spots[0].change, 1.2);
  assert.ok(g.contours.length > 0);
  assert.ok(g.arrows.length > 10);
  assert.ok(g.arrows.every((a) => a.percent >= 0));
  assert.ok(g.earthwork.cutYards > 0 && g.earthwork.fillYards > 0);
});

test('flat and steep places are noted, and a weak ring is a problem', () => {
  const flat = normalizeSite({ points: grid(() => 100), pad: { ...pad, elevation: 100 } });
  flat.grading = { on: true, ring: false };
  assert.match(planGrading(flat, [], buildTerrain(flat)).notes.join(' '), /water may stand/);
  const steep = normalizeSite({ points: grid((x) => 0.5 * x), pad: null });
  steep.grading = { on: true };
  const gs = planGrading(steep, [], buildTerrain(steep));
  assert.match(gs.notes.join(' '), /steeper than 3:1/);
  assert.match(gs.notes.join(' '), /Set the building pad/);
  const weak = normalizeSite({ points: grid((x) => 100 + 0.02 * x), pad });
  weak.grading = { on: true, ringFall: 0.25 };
  assert.match(planGrading(weak, [], buildTerrain(weak)).problems.join(' '), /falls only 3 in/);
});
