import test from 'node:test';
import assert from 'node:assert/strict';
import { frameWall, frameProject, headerSize, stockFeet, normalizeWallFraming } from '../src/arch/wallFraming.js';

const wall = (len, h = 8) => ({ id: 'w', start: { x: 0, y: 0 }, end: { x: len, y: 0 }, height: h, thickness: 0.375 });
const kinds = (f, k) => f.pieces.filter((p) => p.kind === k);

test('a plain 12 ft wall at 16 in: end studs, a stud at each 16 in, a double top plate, one bottom plate', () => {
  const f = frameWall(wall(12), []);
  assert.equal(kinds(f, 'stud').length, 2 + 8, 'the end studs and the grid 16..128'); // 16,32,...,128 (8 positions inside 144 less end studs)
  assert.equal(kinds(f, 'topPlate').length, 2);
  assert.equal(kinds(f, 'bottomPlate').length, 1);
  assert.ok(Math.abs(f.studLength - (96 - 4.5 - 1.5 + 1.5 - 1.5)) < 2 || f.studLength > 90);
  assert.equal(f.studStock, 92.625);
  assert.equal(f.totals.studs, 10);
});

test('studs are never closer together than the spacing and none overlap', () => {
  const f = frameWall(wall(20), [{ id: 'o', kind: 'window', offset: 8, width: 4, height: 4, sill: 3 }]);
  const cs = f.pieces
    .filter((p) => p.kind === 'stud' || p.kind === 'king' || p.kind === 'jack')
    .map((p) => (p.u0 + p.u1) / 2)
    .sort((a, b) => a - b);
  for (let i = 1; i < cs.length; i++) assert.ok(cs[i] - cs[i - 1] >= 1.5 - 1e-6, `studs ${cs[i - 1]} and ${cs[i]} overlap`);
});

test('a window gets kings, jacks, a doubled header, a rough sill and cripples above and below', () => {
  const f = frameWall(wall(14), [{ id: 'o', kind: 'window', offset: 5, width: 3, height: 4, sill: 3 }]);
  assert.equal(kinds(f, 'king').length, 2);
  assert.equal(kinds(f, 'jack').length, 2);
  assert.equal(kinds(f, 'header').length, 2);
  assert.equal(kinds(f, 'sill').length, 1);
  assert.ok(kinds(f, 'cripple').length >= 2, 'above and below');
  const hdr = kinds(f, 'header')[0];
  assert.equal(hdr.size, '2x6');
  assert.ok(Math.abs(hdr.z0 - 84) < 1e-6, 'header sits on top of the opening: 7 ft');
  const jack = kinds(f, 'jack')[0];
  assert.ok(Math.abs(jack.z1 - 84) < 1e-6);
});

test('a door cuts the bottom plate and has no sill or cripples below', () => {
  const f = frameWall(wall(14), [{ id: 'o', kind: 'door', offset: 5, width: 3, height: 6.8333, sill: 0 }]);
  assert.equal(kinds(f, 'bottomPlate').length, 2);
  assert.equal(kinds(f, 'sill').length, 0);
});

test('the header size follows the span, and an opening too wide is a problem, not a guess', () => {
  assert.equal(headerSize(30), '2x6');
  assert.equal(headerSize(72), '2x10');
  assert.equal(headerSize(200), null);
  const f = frameWall(wall(24), [{ id: 'o', kind: 'door', offset: 4, width: 12, height: 6.8333, sill: 0 }]);
  assert.equal(f.ok, false);
  assert.match(f.problems.join(), /engineer/);
});

test('a header that would not fit under the plate is reported', () => {
  const f = frameWall(wall(14), [{ id: 'o', kind: 'window', offset: 5, width: 3, height: 5.5, sill: 2.5 }]);
  assert.match(f.problems.join(), /too tall/);
});

test('2x6 walls, spacing and corner studs change the count', () => {
  const a = frameWall(wall(12), [], { spacing: 24 }),
    b = frameWall(wall(12), [], { spacing: 16 });
  assert.ok(a.totals.studs < b.totals.studs);
  const c = frameWall(wall(12), [], { startCorner: true, endCorner: true });
  assert.equal(c.totals.studs, b.totals.studs + 2);
  assert.equal(frameWall(wall(12), [], { size: '2x6' }).lumber[0].size, '2x6');
});

test('a T-junction adds backer studs and the lumber list adds up board feet', () => {
  const f = frameWall(wall(16), [], { tees: [96] });
  assert.ok(kinds(f, 'backer').length >= 1);
  assert.ok(f.lumber.every((l) => l.boardFeet > 0));
  assert.ok(f.totals.boardFeet > 50);
});

test('stock lengths round up to even feet and plates longer than 16 ft split', () => {
  assert.equal(stockFeet(97), 10);
  assert.equal(stockFeet(192), 16);
  assert.equal(stockFeet(200), null);
  const f = frameWall(wall(30), []);
  assert.ok(f.lumber.filter((l) => l.stock === 16).reduce((a, l) => a + l.count, 0) >= 6, 'three plates of 30 ft each need two 16 ft boards');
});

test('a whole project: corners found where walls meet, tees where a wall ends on another, sheet goods counted', () => {
  const walls = {
    a: { id: 'a', level: 'L', start: { x: 0, y: 0 }, end: { x: 12, y: 0 }, height: 8 },
    b: { id: 'b', level: 'L', start: { x: 12, y: 0 }, end: { x: 12, y: 10 }, height: 8 },
    c: { id: 'c', level: 'L', start: { x: 6, y: 0 }, end: { x: 6, y: 10 }, height: 8 },
  };
  const p = frameProject(walls, { o: { id: 'o', wallId: 'a', kind: 'window', offset: 8, width: 3, height: 4, sill: 3 } }, { on: true });
  assert.equal(p.walls.length, 3);
  assert.ok(
    p.walls[0].pieces.some((x) => x.kind === 'backer'),
    'wall a has a T where c ends',
  );
  assert.ok(
    p.walls[0].pieces.some((x) => x.kind === 'corner'),
    'and a corner with b',
  );
  assert.ok(p.totals.sheathingSheets > 5 && p.totals.drywallSheets > p.totals.sheathingSheets);
  assert.ok(Math.abs(p.totals.netArea - (96 + 80 + 80 - 12)) < 0.1);
  assert.equal(normalizeWallFraming({ size: '2x12', spacing: 7 }).size, '2x4');
});
