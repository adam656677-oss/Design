import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFixture, planFixture, normalizePlumbRun, planPlumbRun, plumbingSystem, distToRun } from '../src/arch/plumbing.js';

const fx = (id, type, x, y) => planFixture({ id, type, x, y });
const run = (id, kind, points, more = {}) => planPlumbRun({ id, kind, points, name: id, ...more });
const line = (x0, x1, y = 0) => [
  { x: x0, y },
  { x: x1, y },
];

test('fixtures and runs normalize with their usual sizes', () => {
  assert.equal(normalizeFixture({ type: 'nope' }).type, 'lavatory');
  const d = normalizePlumbRun({ kind: 'drain' });
  assert.equal(d.size, 3);
  assert.equal(d.slope, 0.25);
  assert.equal(normalizePlumbRun({ kind: 'cold', size: 7 }).size, 0.75);
  assert.equal(
    planPlumbRun({
      points: [
        { x: 0, y: 0 },
        { x: 3, y: 4 },
        { x: 3, y: 10 },
      ],
    }).length,
    11,
  );
  assert.equal(distToRun({ x: 5, y: 2 }, line(0, 10)), 2);
});

test('a drain carries the fixtures near it: DFU, toilet size and slope', () => {
  const f = [fx('wc', 'toilet', 2, 1), fx('lav', 'lavatory', 5, 1), fx('tub', 'bathtub', 8, 1)];
  const small = plumbingSystem(f, [run('Branch', 'drain', line(0, 10), { size: 2, slope: 0.25 }), run('Vent', 'vent', line(0, 10, 0.5))]);
  const t = small.problems.join(' | ');
  assert.equal(small.runs[0].dfu, 6);
  assert.match(t, /Branch: a drain serving a toilet needs to be at least 3 in/);
  assert.match(t, /smaller than the 3 in trap/);
  const ok = plumbingSystem(f, [run('Branch', 'drain', line(0, 10), { size: 3, slope: 0.125 }), run('Vent', 'vent', line(0, 10, 0.5))]);
  assert.deepEqual(ok.problems, []);
  assert.equal(ok.runs[0].drop, 1.25);
  const flat = plumbingSystem([fx('lav', 'lavatory', 5, 1)], [run('B', 'drain', line(0, 10), { size: 2, slope: 0.125 })]);
  assert.match(flat.problems.join(' '), /B: falls 0.125 in per ft; a 2 in drain needs at least 0.25/);
});

test('too many DFU or toilets on a branch', () => {
  const f = Array.from({ length: 4 }, (_, i) => fx('wc' + i, 'toilet', i * 2, 1));
  const r = plumbingSystem(f, [run('B', 'drain', line(0, 10), { size: 3 })]);
  const t = r.problems.join(' | ');
  // 12 DFU is within the 20 a 3 in branch carries, but it serves at most two toilets
  assert.doesNotMatch(t, /DFU on a/);
  assert.match(t, /serves at most two toilets; this one has 4/);
  const lavs = Array.from({ length: 4 }, (_, i) => fx('l' + i, 'lavatory', i * 2, 1));
  assert.match(plumbingSystem(lavs, [run('S', 'drain', line(0, 10), { size: 1.5 })]).problems.join(' '), /S: 4 DFU on a 1 1\/2 in drain, which carries 3/);
});

test('every trap needs a vent within its distance, and a drain nearby', () => {
  const r = plumbingSystem(
    [fx('ks', 'kitchenSink', 0, 1), fx('sh', 'shower', 30, 1)],
    [run('D', 'drain', line(0, 10), { size: 2 }), run('V', 'vent', line(0, 1, 5))],
  );
  const t = r.problems.join(' | ');
  // the sink's 1 1/2 in trap is 4 ft from the vent: fine; the shower has no drain near and the vent is far
  assert.doesNotMatch(t, /Kitchen sink: the nearest vent/);
  assert.match(t, /Shower: no drain run within 3 ft/);
  assert.match(t, /Shower: the nearest vent is [\d.]+ ft away; a 2 in trap needs one within 8 ft/);
});

test('supply runs: WSFU against the pipe size, hot water only to fixtures that use it', () => {
  const f = [fx('wc', 'toilet', 1, 1), fx('lav', 'lavatory', 3, 1), fx('tub', 'bathtub', 5, 1), fx('hb', 'hoseBib', 7, 1)];
  const r = plumbingSystem(f, [run('C', 'cold', line(0, 10), { size: 0.5 }), run('H', 'hot', line(0, 10, 0.5), { size: 0.5 })]);
  const cold = r.runs.find((x) => x.name === 'C'),
    hot = r.runs.find((x) => x.name === 'H');
  assert.equal(cold.wsfu, 6.8);
  // hot: lavatory and tub at 3/4 of their WSFU
  assert.equal(hot.wsfu, 1.57);
  assert.match(r.problems.join(' '), /C: about 6.8 WSFU on 1\/2 in pipe, which carries about 4/);
  assert.doesNotMatch(r.problems.join(' '), /^H:/);
});

test('schedule, takeoff and totals', () => {
  const r = plumbingSystem(
    [fx('a', 'toilet', 0, 0), fx('b', 'toilet', 1, 0), fx('c', 'waterHeater', 5, 5)],
    [run('D1', 'drain', line(0, 10)), run('D2', 'drain', line(0, 5, 3)), run('C', 'cold', line(0, 4))],
  );
  assert.deepEqual(
    r.schedule.map((s) => [s.type, s.count]),
    [
      ['toilet', 2],
      ['waterHeater', 1],
    ],
  );
  assert.deepEqual(
    r.takeoff.map((p) => [p.kind, p.size, p.material, p.feet]),
    [
      ['cold', 0.75, 'PEX', 4],
      ['drain', 3, 'PVC', 15],
    ],
  );
  assert.equal(r.totals.dfu, 6);
  assert.match(r.notes.join(' '), /relief valve/);
});
