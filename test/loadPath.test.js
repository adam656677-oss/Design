import test from 'node:test';
import assert from 'node:assert/strict';
import { traceLoads, planPost, normalizePost } from '../src/arch/loadPath.js';

const stack = [
  { id: 'L1', name: 'First floor' },
  { id: 'L2', name: 'Second floor' },
];
const wall = (id, level, x0, y0, x1, y1, t = 0.5) => ({ id, level, start: { x: x0, y: y0 }, end: { x: x1, y: y1 }, thickness: t });
const post = (id, level, x, y) => planPost({ id, name: id, levelId: level, x, y });

test('posts normalize', () => {
  assert.deepEqual(normalizePost({ x: 'a', load: -5 }), { id: '', name: 'Post', levelId: '', x: 0, y: 0, size: '4x4', load: 0 });
});

test('a bearing wall over an open span below needs a beam; the wall under it becomes bearing', () => {
  // upstairs: a 20 ft wall marked bearing; downstairs: only 12 ft of wall under it
  const walls = [wall('up', 'L2', 0, 10, 20, 10), wall('dn', 'L1', 0, 10, 12, 10)];
  const r = traceLoads({ walls, stack, bearing: { up: true } });
  assert.equal(r.gaps.length, 1);
  assert.equal(r.gaps[0].length, 8);
  assert.deepEqual(r.gaps[0].a, { x: 12, y: 10 });
  assert.match(r.problems.join(' | '), /8 ft of the 20 ft wall at 10, 10 on Second floor has no wall under it on First floor: it needs a beam/);
  // the wall below now carries load, so it is bearing on the first floor
  assert.ok(r.bearing.L1.includes('dn'));
  assert.match(r.notes.join(' '), /Turn the foundation on/);
});

test('a wall above that sits over a door below loads the header', () => {
  const walls = [wall('up', 'L2', 0, 0, 10, 0), wall('dn', 'L1', 0, 0, 10, 0)];
  const openings = [{ id: 'd1', wallId: 'dn', offset: 3, width: 3 }];
  const r = traceLoads({ walls, openings, stack, bearing: { up: true } });
  assert.equal(r.gaps.length, 0);
  assert.equal(r.headers.length, 1);
  assert.match(r.notes.join(' '), /The header over the 3 ft opening on First floor carries the 10 ft wall at 5, 0 on Second floor/);
  // a wall below running the other way still covers it
  const rev = traceLoads({
    walls: [wall('up', 'L2', 0, 0, 10, 0), wall('dn', 'L1', 10, 0, 0, 0)],
    openings: [{ id: 'd1', wallId: 'dn', offset: 1, width: 3 }],
    stack,
    bearing: { up: true },
  });
  assert.equal(rev.gaps.length, 0);
  assert.equal(rev.headers.length, 1);
});

test('posts: on a post, on a wall, on a header, or on nothing', () => {
  const walls = [wall('dn', 'L1', 0, 0, 10, 0)];
  const openings = [{ id: 'w1', wallId: 'dn', offset: 6, width: 3 }];
  const r = traceLoads({
    walls,
    openings,
    stack,
    posts: [post('P1', 'L2', 2, 0), post('P2', 'L2', 7, 0), post('P3', 'L2', 5, 5), post('P4', 'L2', 20, 20), post('P5', 'L1', 20, 20)],
  });
  const on = Object.fromEntries(r.rows.filter((x) => x.kind === 'post').map((x) => [x.name, x.on]));
  assert.equal(on.P1, 'a wall below');
  assert.equal(on.P2, 'a header below');
  assert.equal(on.P3, 'nothing');
  assert.equal(on.P4, 'P5 below');
  const t = r.problems.join(' | ');
  assert.match(t, /P2 on Second floor lands on the header of a 3 ft opening/);
  assert.match(t, /P3 on Second floor has nothing under it/);
  // the lowest post needs a pad
  assert.match(r.notes.join(' '), /P5 on First floor: put a pad footing under it/);
});

test('the lowest level: bearing walls need footings', () => {
  const walls = [wall('ext', 'L1', 0, 0, 10, 0), wall('int', 'L1', 0, 5, 10, 5)];
  const foundation = { settings: { interior: false }, footings: [{ id: 'ext', a: { x: 0, y: 0 }, b: { x: 10, y: 0 } }] };
  const r = traceLoads({ walls, stack: [stack[0]], bearing: { ext: true, int: true }, foundation, posts: [post('P', 'L1', 5, 0.2)] });
  const on = Object.fromEntries(r.rows.map((x) => [x.id, x.on]));
  assert.equal(on.ext, 'a footing');
  assert.equal(on.int, 'nothing');
  assert.equal(on.P, 'a footing');
  assert.match(r.problems.join(' '), /the 10 ft wall at 5, 5 on First floor carries load but has no footing under it: turn on footings under inside walls/);
});

test('nothing to trace without walls or levels', () => {
  assert.deepEqual(traceLoads({ walls: [], stack }).rows, []);
});
