import test from 'node:test';
import assert from 'node:assert/strict';
import { detectRooms } from '../src/core/rooms.js';
import { weldWalls } from '../src/core/weld.js';
import { buildFloor, buildCeiling, roomVolume } from '../src/core/slabs.js';
const W = (id, x1, y1, x2, y2, t = 0.5) => ({ id, start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: t });
const close = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
const box = (x, y, w, h, p = 'b', t) => [
  W(p + 1, x, y, x + w, y, t),
  W(p + 2, x + w, y, x + w, y + h, t),
  W(p + 3, x + w, y + h, x, y + h, t),
  W(p + 4, x, y + h, x, y, t),
];

test('single closed room', () => {
  const r = detectRooms(box(0, 0, 12, 10));
  assert.equal(r.length, 1);
  close(r[0].grossArea, 120);
  close(r[0].area, 11.5 * 9.5);
  close(r[0].perimeter, 44);
  assert.equal(r[0].holes.length, 0);
});
test('clockwise drawing order', () => {
  const r = detectRooms([W('a', 0, 0, 0, 10), W('b', 0, 10, 12, 10), W('c', 12, 10, 12, 0), W('d', 12, 0, 0, 0)]);
  assert.equal(r.length, 1);
  close(r[0].grossArea, 120);
});
test('open loop / corner gap -> no room', () => {
  assert.equal(detectRooms(box(0, 0, 12, 10).slice(0, 3)).length, 0);
  const ws = box(0, 0, 12, 10);
  ws[3] = W('b4', 0, 9, 0, 0);
  assert.equal(detectRooms(ws).length, 0);
});
test('partition makes two rooms, no holes', () => {
  const r = detectRooms([...box(0, 0, 12, 10), W('p', 6, 0, 6, 10)]);
  assert.equal(r.length, 2);
  r.forEach((x) => {
    close(x.grossArea, 60);
    close(x.area, 5.5 * 9.5);
    assert.equal(x.holes.length, 0);
  });
});
test('crossing walls make four rooms', () => {
  const r = detectRooms([...box(0, 0, 12, 10), W('h', 0, 5, 12, 5), W('v', 6, 0, 6, 10)]);
  assert.equal(r.length, 4);
});
test('dangling walls ignored', () => {
  assert.equal(detectRooms([...box(0, 0, 12, 10), W('s', 12, 5, 20, 5), W('s2', 0, 5, 4, 5)]).length, 1);
});
test('L-shaped room', () => {
  const P = [
    [0, 0],
    [10, 0],
    [10, 5],
    [5, 5],
    [5, 10],
    [0, 10],
  ];
  const r = detectRooms(
    P.map((p, i) => {
      const q = P[(i + 1) % P.length];
      return W('l' + i, p[0], p[1], q[0], q[1]);
    }),
  );
  assert.equal(r.length, 1);
  close(r[0].grossArea, 75);
});
test('duplicate wall / no walls', () => {
  assert.equal(detectRooms([...box(0, 0, 12, 10), W('dup', 0, 0, 12, 0)]).length, 1);
  assert.deepEqual(detectRooms([]), []);
});

test('island becomes a hole in the surrounding room', () => {
  const r = detectRooms([...box(0, 0, 20, 20, 'o'), ...box(8, 8, 4, 4, 'i')]);
  assert.equal(r.length, 2);
  const big = r.find((x) => x.grossArea === 400),
    isl = r.find((x) => x.grossArea === 16);
  assert.equal(big.holes.length, 1);
  close(big.area, 19.5 ** 2 - 4.5 ** 2);
  close(isl.area, 3.5 ** 2);
  assert.equal(isl.holes.length, 0);
});
test('nested island belongs to its immediate parent only', () => {
  const r = detectRooms([...box(0, 0, 30, 30, 'o'), ...box(10, 10, 10, 10, 'm'), ...box(12, 12, 4, 4, 'n')]);
  assert.equal(r.length, 3);
  const by = (a) => r.find((x) => Math.abs(x.grossArea - a) < 1e-9);
  assert.equal(by(900).holes.length, 1);
  assert.equal(by(100).holes.length, 1);
  assert.equal(by(16).holes.length, 0);
});
test('two separate rooms are not islands', () => {
  const r = detectRooms([...box(0, 0, 5, 5, 'a'), ...box(20, 0, 6, 5, 'c')]);
  assert.ok(r.every((x) => x.holes.length === 0));
});

test('weld closes tiny corner gap', () => {
  const ws = box(0, 0, 12, 10);
  ws[1] = { ...ws[1], start: { x: 12.02, y: 0.01 } };
  assert.equal(detectRooms(ws).length, 0);
  assert.equal(detectRooms(weldWalls(ws, 0.05)).length, 1);
});
test('weld closes T-gap on partition', () => {
  const ws = [...box(0, 0, 12, 10), W('p', 6, 0.03, 6, 10)];
  assert.equal(detectRooms(ws).length, 1);
  assert.equal(detectRooms(weldWalls(ws, 0.05)).length, 2);
});
test('weld leaves distant walls and inputs untouched', () => {
  const ws = box(0, 0, 12, 10);
  const copy = structuredClone(ws);
  const out = weldWalls(ws, 0.05);
  assert.deepEqual(ws, copy);
  assert.deepEqual(out, ws);
});

test('floor and ceiling from room with hole', () => {
  const r = detectRooms([...box(0, 0, 20, 20, 'o'), ...box(8, 8, 4, 4, 'i')]).find((x) => x.grossArea === 400);
  const f = buildFloor(r, { thickness: 0.5, elevation: 0 });
  close(f.volume, r.area * 0.5);
  assert.equal(f.holes.length, 1);
  close(f.bottomElevation, -0.5);
  const c = buildCeiling(r, { height: 9, thickness: 0.1 });
  close(c.topElevation, 9.1);
  close(roomVolume(r, 8), r.area * 8);
  assert.throws(() => buildFloor(r, { thickness: 0 }));
});
