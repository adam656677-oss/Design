import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFence, planFence, along, fenceProfileSvg } from '../src/landscape/fences.js';

const run = (L) => [
  { x: 0, y: 0 },
  { x: L, y: 0 },
];

test('posts at the ends and at no more than the spacing', () => {
  const f = planFence({ style: 'privacy', points: run(24) });
  assert.deepEqual(
    f.posts.map((p) => p.s),
    [0, 8, 16, 24],
  );
  assert.equal(f.bays.length, 3);
  assert.equal(f.rows.find((r) => /^Posts/.test(r.item)).qty, 4);
  // 6 ft privacy: posts sunk 2.5 ft, three rails a bay, 5.5 in boards with 5 % extra
  assert.equal(f.postDepth, 2.5);
  assert.equal(f.rows.find((r) => r.item === 'Rails').qty, 72);
  assert.equal(f.rows.find((r) => /^Boards/.test(r.item)).qty, Math.ceil(((24 * 12) / 5.5) * 1.05));
});

test('a gate gets a post each side and is left out of the infill', () => {
  const f = planFence({ points: run(24), gates: [{ at: 10, width: 4 }], price: 30, gatePrice: 250 });
  assert.deepEqual(
    f.posts.map((p) => p.s),
    [0, 5, 10, 14, 19, 24],
  );
  assert.equal(f.bays.filter((b) => b.gate).length, 1);
  assert.equal(f.fenceLength, 20);
  assert.equal(f.cost, 20 * 30 + 250);
  assert.match(planFence({ points: run(24), gates: [{ at: 10, width: 2.5 }] }).notes.join(' '), /mower/);
});

test('corners are posts, and a gate round a corner is a problem', () => {
  const P = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
  ];
  const f = planFence({ points: P });
  assert.ok(f.posts.some((p) => p.s === 10 && p.x === 10 && p.y === 0));
  assert.deepEqual(along(P, 15), { x: 10, y: 5, seg: 1 });
  assert.match(planFence({ points: P, gates: [{ at: 8, width: 4 }] }).problems.join(' '), /round a corner/);
});

test('a racked fence follows the ground; a stepped one keeps each panel level', () => {
  const grade = (x) => x * 0.1;
  const rack = planFence({ points: run(16), follow: 'rack' }, { grade });
  assert.equal(rack.bays[0].bottomA, 0);
  assert.equal(rack.bays[0].bottomB, 0.8);
  assert.equal(rack.bays[0].topB, 6.8);
  assert.equal(rack.rise, 1.6);
  const step = planFence({ points: run(16), follow: 'step' }, { grade });
  assert.equal(step.bays[0].bottomA, 0.8);
  assert.equal(step.bays[0].bottomB, 0.8);
  assert.match(step.notes.join(' '), /steps up to 10 in/);
  const svg = fenceProfileSvg(step);
  assert.match(svg, /class="fp-ground"/);
  assert.equal((svg.match(/class="fp-bay"/g) ?? []).length, 2);
});

test('a block landscape wall counts courses, block and cap', () => {
  const w = planFence({ style: 'wall', height: 3, points: run(20) });
  assert.equal(w.wall, true);
  assert.equal(w.courses, 6);
  assert.equal(w.rows.find((r) => /Wall block/.test(r.item)).qty, 95);
  assert.equal(w.rows.find((r) => r.item === 'Cap block').qty, 20);
  assert.equal(normalizeFence({ style: 'wall', gates: [{ at: 2 }] }).gates.length, 0);
  assert.match(planFence({ style: 'wall', height: 4, points: run(20) }).notes.join(' '), /permit/);
});
