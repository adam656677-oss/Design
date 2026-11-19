import test from 'node:test';
import assert from 'node:assert/strict';
import { groupRun, endPanels, toeKicks, crownMolding } from '../src/cabinets/trim.js';
const base = (id, x, width) => ({ id, type: 'base', x, width });
test('contiguous bases form one group', () => {
  const g = groupRun([base('a', 0, 24), base('b', 24, 30), base('c', 54, 18)]);
  assert.equal(g.length, 1);
  assert.equal(g[0].width, 72);
});
test('gap or type change splits groups', () => {
  assert.equal(groupRun([base('a', 0, 24), base('b', 30, 24)]).length, 2);
  assert.equal(groupRun([base('a', 0, 24), { id: 'w', type: 'wall', x: 24, width: 24 }]).length, 2);
});
test('wall flags decide exposed ends', () => {
  const run = { startWall: 0, endWall: 72 };
  const p = endPanels([base('a', 0, 24), base('b', 24, 48)], run);
  assert.equal(p.length, 0);
  const q = endPanels([base('a', 0, 24), base('b', 24, 40)], run);
  assert.deepEqual(
    q.map((x) => [x.side, x.cabinetId]),
    [['right', 'b']],
  );
  assert.equal(q[0].length, 34.5);
  assert.equal(q[0].width, 24);
});
test('no wall info means both ends exposed', () => {
  assert.equal(endPanels([base('a', 0, 24)]).length, 2);
});
test('toe kick lengths with returns', () => {
  const t = toeKicks([base('a', 0, 24), base('b', 24, 36)], { startWall: 0 });
  assert.equal(t.length, 1);
  assert.equal(t[0].front, 60);
  assert.equal(t[0].returns, 1);
  assert.equal(t[0].totalLength, 63);
});
test('wall cabinets get no toe kick', () => {
  assert.equal(toeKicks([{ id: 'w', type: 'wall', x: 0, width: 24 }]).length, 0);
});
test('crown on wall cabinets with waste', () => {
  const w = (id, x, width) => ({ id, type: 'wall', x, width });
  const c = crownMolding([w('a', 0, 30), w('b', 30, 30)], { startWall: 0, endWall: 60 });
  assert.equal(c.totalLength, 60);
  assert.equal(c.orderLength, 66);
  const d = crownMolding([w('a', 0, 30)], { startWall: 0 });
  assert.equal(d.totalLength, 32.75);
});
test('overlap and bad input rejected', () => {
  assert.throws(() => groupRun([base('a', 0, 24), base('b', 20, 24)]), /overlap/);
  assert.throws(() => groupRun([{ id: 'x', type: 'foo', x: 0, width: 10 }]), /Unknown/);
  assert.throws(() => groupRun([base('a', 0, 0)]), /positive/);
});
test('unsorted input is handled', () => {
  const g = groupRun([base('b', 24, 24), base('a', 0, 24)]);
  assert.equal(g.length, 1);
});
