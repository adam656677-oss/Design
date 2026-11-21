import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeWater, planWater, barrierChecks } from '../src/landscape/water.js';
import { planFence } from '../src/landscape/fences.js';

const rect = (x, y, w, l) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + l },
  { x, y: y + l },
];

test('a pool: surface, volume, pump and coping', () => {
  const p = planWater({ kind: 'pool', points: rect(0, 0, 32, 16), shallow: 3.5, deep: 6.5 });
  assert.equal(p.area, 512);
  // 512 sq ft x 5 ft average = 2560 cu ft = 19150 gal
  assert.equal(p.gallons, 19150);
  // eight-hour turnover
  assert.equal(p.pumpGpm, 39.9);
  assert.equal(p.rows.find((r) => /Coping/.test(r.item)).qty, 96);
  assert.equal(p.needsBarrier, true);
  assert.equal(normalizeWater({ kind: 'pool', shallow: 5, deep: 3 }).deep, 5);
});

test('a pond gets a liner size and a barrier note when it is deep', () => {
  const p = planWater({ kind: 'pond', points: rect(0, 0, 10, 8), deep: 2 });
  // 10 + 2 x 2 + 2 = 16 by 8 + 4 + 2 = 14
  assert.deepEqual(p.liner, { w: 16, l: 14 });
  assert.equal(p.needsBarrier, true);
  assert.match(p.notes.join(' '), /treat water 2 ft deep/);
  assert.equal(planWater({ kind: 'pond', deep: 1.5 }).needsBarrier, false);
});

test('a pool with no barrier, a low one, and a good one with a gate', () => {
  const pool = planWater({ kind: 'pool', name: 'Pool', points: rect(0, 0, 20, 10) });
  assert.match(barrierChecks([pool], []).problems.join(' '), /needs a barrier/);
  const loop = (h, gates = []) => planFence({ name: 'Pool fence', style: 'metal', height: h, gates, points: [...rect(-5, -5, 30, 20), { x: -5, y: -5 }] });
  assert.match(barrierChecks([pool], [loop(3)]).problems.join(' '), /at least 4 ft/);
  const ok = barrierChecks([pool], [loop(4, [{ at: 2, width: 4 }])]);
  assert.equal(ok.problems.length, 0);
  assert.match(ok.notes.join(' '), /self-close and self-latch/);
});

test('a fence that meets the house at both ends closes the barrier', () => {
  const pool = planWater({ kind: 'pool', points: rect(0, 2, 10, 6) });
  const house = [rect(-5, 10, 20, 10)];
  const u = planFence({
    style: 'metal',
    height: 5,
    points: [
      { x: -2, y: 10 },
      { x: -2, y: 0 },
      { x: 12, y: 0 },
      { x: 12, y: 10 },
    ],
  });
  // the run is open (a U); with the house wall along y = 10 it closes
  assert.equal(barrierChecks([pool], [u], house).problems.length, 0);
  assert.equal(barrierChecks([pool], [u], []).problems.length, 1);
});
