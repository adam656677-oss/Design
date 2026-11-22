import test from 'node:test';
import assert from 'node:assert/strict';
import { exitDoorCheck, hallCheck, smokeVicinityCheck, codeReport, splitRoomChecks, CODE_RULES } from '../src/arch/codeChecks.js';

const sq = (x0, y0, w, h) => [
  { x: x0, y: y0 },
  { x: x0 + w, y: y0 },
  { x: x0 + w, y: y0 + h },
  { x: x0, y: y0 + h },
];
const room = (use, x0, y0, w, h, name = use) => ({ polygon: sq(x0, y0, w, h), interior: sq(x0, y0, w, h), props: { use, name } });
// a 20 x 12 box of walls around one room
const walls = [
  { id: 'a', start: { x: 0, y: 0 }, end: { x: 20, y: 0 }, thickness: 0.5 },
  { id: 'b', start: { x: 20, y: 0 }, end: { x: 20, y: 12 }, thickness: 0.5 },
  { id: 'c', start: { x: 20, y: 12 }, end: { x: 0, y: 12 }, thickness: 0.5 },
  { id: 'd', start: { x: 0, y: 12 }, end: { x: 0, y: 0 }, thickness: 0.5 },
];

test('an exit door: an outside door at least 36 x 80, not a garage door', () => {
  const rooms = [room('living', 0, 0, 20, 12)];
  assert.match(exitDoorCheck(walls, [], rooms).problems[0], /no outside door other than a garage door/);
  const narrow = exitDoorCheck(walls, [{ id: 'd1', kind: 'door', wallId: 'a', width: 2.5, height: 6.67 }], rooms);
  assert.match(narrow.problems[0], /widest now 30 in/);
  assert.deepEqual(exitDoorCheck(walls, [{ id: 'd1', kind: 'door', wallId: 'a', width: 3, height: 6 + 8 / 12 }], rooms).problems, []);
  const garage = exitDoorCheck(walls, [{ id: 'g', kind: 'door', wallId: 'a', width: 9, height: 7, type: 'g' }], rooms, () => ({ operation: 'garage' }));
  assert.equal(garage.problems.length, 1);
  assert.equal(exitDoorCheck(walls, [], []).checked, 0);
});

test('hallways at least 36 in across', () => {
  const r = hallCheck([room('hall', 0, 0, 2.5, 10, 'Hall'), room('hall', 5, 0, 3, 10, 'Wide hall'), room('living', 10, 0, 2, 2)]);
  assert.equal(r.checked, 2);
  assert.deepEqual(r.problems, ['Hall: 30 in across: a hallway needs at least 36 in']);
});

test('a smoke alarm outside each bedroom, within 10 ft', () => {
  const rooms = [room('bedroom', 0, 0, 12, 12, 'Bed 1'), room('bedroom', 40, 0, 12, 12, 'Bed 2'), room('hall', 12, 0, 4, 12)];
  const alarms = [
    { type: 'smoke', x: 6, y: 6 },
    { type: 'smoke', x: 46, y: 6 },
    { type: 'smoke', x: 14, y: 6 },
  ];
  const r = smokeVicinityCheck(rooms, alarms);
  // the hall alarm is 2 ft from Bed 1 but 26 ft from Bed 2; the alarms inside the bedrooms do not count
  assert.deepEqual(r.problems, ['Bed 2: no smoke alarm outside it within 10 ft (one is needed outside each sleeping area)']);
  assert.deepEqual(smokeVicinityCheck(rooms, []).problems, []);
});

test('the report lists every rule with what was checked', () => {
  const rep = codeReport({ exit: { checked: 1, problems: ['x'] }, stairs: { checked: 2, problems: [] } });
  assert.equal(rep.rules.length, CODE_RULES.length);
  const by = Object.fromEntries(rep.rules.map((r) => [r.id, r.status]));
  assert.equal(by.exit, 'issues');
  assert.equal(by.stairs, 'ok');
  assert.equal(by.co, 'not checked');
  assert.equal(rep.issues, 1);
  const split = splitRoomChecks([
    'Bed: a bedroom needs a window or door to the outside that people can escape through (none found)',
    'Den: the ceiling is 6.5 ft',
  ]);
  assert.equal(split.egress.length, 1);
  assert.equal(split.rooms.length, 1);
});
