import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeElectric, planElectric, electricalSystem, snapToWallFace } from '../src/arch/electrical.js';

const sq = (x0, y0, w, h) => [
  { x: x0, y: y0 },
  { x: x0 + w, y: y0 },
  { x: x0 + w, y: y0 + h },
  { x: x0, y: y0 + h },
];
const room = (use, x0, w, h, extra = {}) => ({ interior: sq(x0, 0, w, h), perimeter: 2 * (w + h), levelId: 'L1', props: { use, name: extra.name ?? use } });
const dev = (id, type, x, y, more = {}) => planElectric({ id, type, x, y, levelId: 'L1', ...more });

test('devices normalize with their usual heights and only switches keep controls', () => {
  const o = normalizeElectric({ type: 'outlet', controls: ['a'] });
  assert.equal(o.height, 16);
  assert.deepEqual(o.controls, []);
  const s = normalizeElectric({ type: 'switch', controls: ['a', 'a', 'b'] });
  assert.equal(s.height, 48);
  assert.deepEqual(s.controls, ['a', 'b']);
  assert.equal(normalizeElectric({ type: 'nope' }).type, 'outlet');
});

test('legend, switch legs and circuits', () => {
  const sys = electricalSystem([
    dev('l1', 'light', 5, 5, { circuit: 2 }),
    dev('s1', 'switch', 1, 1, { circuit: 2, controls: ['l1'] }),
    dev('o1', 'outlet', 0, 4),
    dev('o2', 'outlet', 9, 4),
  ]);
  assert.deepEqual(
    sys.legend.map((r) => [r.type, r.count]),
    [
      ['outlet', 2],
      ['switch', 1],
      ['light', 1],
    ],
  );
  assert.equal(sys.legs.length, 1);
  assert.deepEqual(sys.legs[0].b, { x: 5, y: 5 });
  const c2 = sys.circuits.find((c) => c.circuit === 2);
  assert.equal(c2.lights, 1);
  assert.equal(c2.watts, 60);
});

test('a lone three-way switch and a switch to nothing are reported', () => {
  const sys = electricalSystem([dev('l1', 'light', 5, 5), dev('s1', 'switch3', 1, 1, { controls: ['l1'] }), dev('s2', 'switch', 2, 1, { controls: ['gone'] })]);
  assert.match(sys.problems.join(' '), /work in pairs/);
  assert.match(sys.problems.join(' '), /not on the plan/);
  const ok = electricalSystem([dev('l1', 'light', 5, 5), dev('s1', 'switch3', 1, 1, { controls: ['l1'] }), dev('s2', 'switch3', 9, 1, { controls: ['l1'] })]);
  assert.doesNotMatch(ok.problems.join(' '), /pairs/);
});

test('outlet spacing, GFCI, switched light and smoke alarm checks by room', () => {
  // a 12 x 12 bedroom: 48 ft of wall needs 4 outlets
  const rooms = [room('bedroom', 0, 12, 12, { name: 'Bed 1' }), room('bathroom', 20, 8, 6, { name: 'Bath' })];
  const bad = electricalSystem([dev('o1', 'outlet', 1, 1), dev('o2', 'outlet', 21, 1)], { rooms, levels: [{ id: 'L1', name: 'First floor' }] });
  const t = bad.problems.join(' | ');
  assert.match(t, /Bed 1: 1 outlet; about 4 are needed/);
  assert.match(t, /Bath: 1 outlet is not GFCI/);
  assert.match(t, /Bed 1: needs a wall switch/);
  assert.match(t, /Bed 1: a bedroom needs a smoke alarm/);
  assert.match(t, /First floor: each level needs a smoke alarm/);
  const good = electricalSystem(
    [
      dev('o1', 'outlet', 1, 1),
      dev('o2', 'outlet', 11, 1),
      dev('o3', 'outlet', 11, 11),
      dev('o4', 'outlet', 1, 11),
      dev('l1', 'light', 6, 6),
      dev('s1', 'switch', 1, 2, { controls: ['l1'] }),
      dev('sa', 'smoke', 6, 7),
      dev('g1', 'gfci', 21, 1),
      dev('l2', 'exhaust', 24, 3),
      dev('s2', 'switch', 21, 2, { controls: ['l2'] }),
    ],
    { rooms, levels: [{ id: 'L1', name: 'First floor' }] },
  );
  assert.deepEqual(good.problems, []);
  assert.equal(good.rooms.find((r) => r.name === 'Bed 1').need, 4);
});

test('outdoor outlets and carbon monoxide', () => {
  const rooms = [room('bedroom', 0, 12, 12), room('garage', 20, 20, 20)];
  const sys = electricalSystem([dev('o', 'outlet', 50, 50)], { rooms });
  const t = sys.problems.join(' | ');
  assert.match(t, /outside the rooms, so it needs to be a weatherproof GFCI/);
  assert.match(t, /attached garage: put a carbon monoxide alarm/);
  const fixed = electricalSystem([dev('o', 'wpOutlet', 50, 50), dev('c', 'combo', 6, 6)], { rooms });
  assert.doesNotMatch(fixed.problems.join(' '), /weatherproof|carbon/);
});

test('lighting over 80 % of a 15 A circuit is reported', () => {
  const lots = Array.from({ length: 25 }, (_, i) => dev('l' + i, 'light', i, 0, { circuit: 3 }));
  assert.match(electricalSystem(lots).problems.join(' '), /Circuit 3: 1500 W/);
});

test('wall devices snap to the face of the nearest wall on the clicked side', () => {
  const walls = [{ start: { x: 0, y: 0 }, end: { x: 10, y: 0 }, thickness: 0.5 }];
  assert.deepEqual(snapToWallFace({ x: 4, y: 1 }, walls), { x: 4, y: 0.25, snapped: true });
  assert.deepEqual(snapToWallFace({ x: 4, y: -1 }, walls), { x: 4, y: -0.25, snapped: true });
  assert.equal(snapToWallFace({ x: 4, y: 3 }, walls).snapped, false);
});
