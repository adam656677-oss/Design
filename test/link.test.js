import test from 'node:test';
import assert from 'node:assert/strict';
import { detectRooms } from '../src/core/rooms.js';
import { roomWallSegments, createRunsForRoom, runPointToPlan, nearestRun, runToTrim } from '../src/cabinets/link.js';
const walls = [
  { id: 'S', start: { x: 0, y: 0 }, end: { x: 12, y: 0 }, thickness: 0.5, height: 8 },
  { id: 'E', start: { x: 12, y: 0 }, end: { x: 12, y: 10 }, thickness: 0.5, height: 8 },
  { id: 'N', start: { x: 12, y: 10 }, end: { x: 0, y: 10 }, thickness: 0.5, height: 8 },
  { id: 'W', start: { x: 0, y: 0 }, end: { x: 0, y: 10 }, thickness: 0.5, height: 8 },
];
const openings = [
  { id: 'door', wallId: 'S', offset: 2, width: 3, sill: 0, height: 6.5 },
  { id: 'win', wallId: 'W', offset: 1, width: 3, sill: 3, height: 4 },
];
const room = detectRooms(walls)[0];
const segs = roomWallSegments(room, walls, openings);
const byWall = (id) => segs.find((s) => s.wallId === id);
test('one segment per wall with finished-face lengths', () => {
  assert.equal(segs.length, 4);
  assert.ok(Math.abs(byWall('S').lengthIn - 138) < 1e-6);
  assert.ok(Math.abs(byWall('E').lengthIn - 114) < 1e-6);
});
test('opening maps in wall direction', () => {
  const o = byWall('S').openings[0];
  assert.equal(o.id, 'door');
  assert.ok(Math.abs(o.u - 21) < 1e-6 && Math.abs(o.width - 36) < 1e-6);
  assert.ok(Math.abs(o.top - 78) < 1e-6);
});
test('opening maps when run runs against wall direction', () => {
  const o = byWall('W').openings[0];
  assert.ok(Math.abs(o.u - 69) < 1e-6, String(o.u));
  assert.ok(Math.abs(o.bottom - 36) < 1e-6);
});
test('openings stay on their own wall', () => {
  assert.equal(byWall('N').openings.length, 0);
});
test('rectangular room corners all closed', () => {
  assert.ok(segs.every((s) => s.startsAtCorner && s.endsAtCorner));
});
test('runs carry link data and use injected factory', () => {
  const runs = createRunsForRoom(room, walls, openings, {
    idPrefix: 'k',
    createRun: (id, w, l) => ({ id, wallId: w, lengthIn: l, items: [], nextId: 1, tag: 'x' }),
  });
  assert.equal(runs.length, 4);
  assert.equal(runs[0].tag, 'x');
  assert.equal(runs[0].link.startWall, 0);
  assert.ok(Math.abs(runs[0].link.endWall - runs[0].lengthIn) < 1e-9);
});
test('plan points and nearest run', () => {
  const runs = createRunsForRoom(room, walls, openings);
  const s = runs.find((r) => r.wallId === 'S');
  const p = runPointToPlan(s, 12);
  assert.ok(Math.abs(p.x - 1.25) < 1e-6 && Math.abs(p.y - 0.25) < 1e-6);
  const hit = nearestRun(runs, { x: 6, y: 0.6 });
  assert.equal(hit.runId, s.id);
  assert.ok(Math.abs(hit.u - (6 - 0.25) * 12) < 1e-6);
});
test('T-junction splits a wall into two runs', () => {
  const w2 = [...walls, { id: 'M', start: { x: 6, y: 0 }, end: { x: 6, y: 10 }, thickness: 0.5, height: 8 }];
  const rooms = detectRooms(w2);
  assert.equal(rooms.length, 2);
  const all = rooms.flatMap((r) => roomWallSegments(r, w2, []));
  const southPieces = all.filter((s) => s.wallId === 'S');
  assert.equal(southPieces.length, 2);
});
test('run items convert to trim input', () => {
  const run = { ...createRunsForRoom(room, walls, [])[0] };
  run.items = [
    { id: 'a', type: 'base', u: 0, width: 24, bottom: 0, top: 34.5, depth: 24 },
    { id: 'b', type: 'tall', u: 24, width: 24, bottom: 0, top: 84, depth: 24 },
    { id: 'c', type: 'base', u: 60, width: 24, bottom: 54, top: 84, depth: 12 },
    { id: 'd', type: 'filler', u: 48, width: 3, bottom: 0, top: 34.5, depth: 24 },
  ];
  const t = runToTrim(run);
  assert.deepEqual(
    t.cabinets.map((c) => [c.id, c.type]),
    [
      ['a', 'base'],
      ['b', 'tall'],
      ['c', 'wall'],
    ],
  );
  assert.equal(t.cabinets[2].height, 30);
  assert.equal(t.run.startWall, 0);
});
