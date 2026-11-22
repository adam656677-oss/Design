import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeHvac, planHvac, normalizeDuct, planDuct, hvacSystem, velocity, roundSizeFor } from '../src/arch/hvac.js';

const sq = (x0, y0, w, h) => [
  { x: x0, y: y0 },
  { x: x0 + w, y: y0 },
  { x: x0 + w, y: y0 + h },
  { x: x0, y: y0 + h },
];
const room = (use, x0, w, h, name = use) => ({ interior: sq(x0, 0, w, h), area: w * h, levelId: 'L1', props: { use, name } });
const u = (id, type, x, y, more = {}) => planHvac({ id, type, x, y, levelId: 'L1', ...more });
const duct = (id, kind, points, more = {}) => planDuct({ id, kind, points, levelId: 'L1', name: id, ...more });

test('units and ducts normalize', () => {
  assert.equal(normalizeHvac({ type: 'nope' }).type, 'supply');
  assert.equal(normalizeHvac({ type: 'supply' }).cfm, null);
  assert.equal(normalizeHvac({ type: 'furnace' }).tons, 3);
  assert.equal(normalizeDuct({ kind: 'return' }).size, 14);
  assert.equal(normalizeDuct({ size: 11 }).size, 8);
});

test('velocity and the round size that keeps under the limit', () => {
  // 100 CFM in 6 in round: area 0.196 sq ft, about 509 fpm
  assert.equal(Math.round(velocity(100, 6)), 509);
  assert.equal(roundSizeFor(100, 700), 6);
  // 400 CFM: 10 in runs at 733 fpm, so 12 in
  assert.equal(roundSizeFor(400, 700), 12);
  assert.equal(roundSizeFor(99999, 700), null);
});

test('room targets are shared among the room supplies; a room with none is reported', () => {
  const rooms = [room('bedroom', 0, 12, 12, 'Bed 1'), room('living', 20, 20, 15, 'Living'), room('closet', 50, 4, 4, 'Closet')];
  const sys = hvacSystem([u('s1', 'supply', 22, 5), u('s2', 'supply', 35, 5), u('r1', 'return', 30, 10), u('f', 'furnace', 60, 60)], [], { rooms });
  const living = sys.rooms.find((r) => r.name === 'Living');
  assert.equal(living.target, 300);
  assert.equal(living.cfm, 300);
  assert.deepEqual(
    sys.registers.map((r) => r.cfm),
    [150, 150],
  );
  assert.match(sys.problems.join(' | '), /Bed 1: no supply register \(about 144 CFM\)/);
  assert.doesNotMatch(sys.problems.join(' | '), /Closet/);
});

test('a register set too low, a bedroom with no return, and a level with no return', () => {
  const rooms = [room('bedroom', 0, 12, 12, 'Bed 1')];
  const sys = hvacSystem([u('s1', 'supply', 5, 5, { cfm: 60 })], [], { rooms, levels: [{ id: 'L1', name: 'First floor' }] });
  const t = sys.problems.join(' | ');
  assert.match(t, /Bed 1: its registers give 60 CFM; about 144 CFM is wanted/);
  assert.match(t, /First floor: it has supplies but no return grille/);
  assert.match(sys.notes.join(' '), /Bed 1: no return grille in the room/);
});

test('ducts carry the registers near them and are checked for velocity', () => {
  const units = [u('s1', 'supply', 2, 1, { cfm: 200 }), u('s2', 'supply', 8, 1, { cfm: 200 }), u('r', 'return', 5, 20)];
  const line = (y) => [
    { x: 0, y },
    { x: 10, y },
  ];
  const sys = hvacSystem(units, [duct('Trunk', 'supply', line(0), { size: 8, trunk: true }), duct('Ret', 'return', line(20), { size: 14 })]);
  const trunk = sys.ducts.find((d) => d.name === 'Trunk'),
    ret = sys.ducts.find((d) => d.name === 'Ret');
  assert.equal(trunk.cfm, 400);
  // 400 CFM in 8 in is about 1146 fpm, over the 900 trunk limit; 9 in is still 905 fpm, so 10 in
  assert.equal(trunk.velocity, 1146);
  assert.equal(trunk.want, 10);
  assert.match(sys.problems.join(' '), /Trunk: 400 CFM in 8 in round runs at 1146 fpm, over 900; use 10 in/);
  // the return carries the level's supply airflow
  assert.equal(ret.cfm, 400);
  assert.doesNotMatch(sys.problems.join(' '), /Ret:/);
});

test('equipment capacity against the airflow, schedule and takeoff', () => {
  const sys = hvacSystem(
    [u('s1', 'supply', 0, 0, { cfm: 800 }), u('s2', 'supply', 1, 0, { cfm: 800 }), u('r', 'return', 2, 0), u('f', 'furnace', 3, 0, { tons: 2 })],
    [
      duct('A', 'supply', [
        { x: 0, y: 0 },
        { x: 6, y: 8 },
      ]),
      duct('B', 'supply', [
        { x: 0, y: 0 },
        { x: 0, y: 5 },
      ]),
    ],
  );
  assert.equal(sys.totals.cfm, 1600);
  assert.equal(sys.totals.tonsNeeded, 4);
  assert.match(sys.problems.join(' '), /The equipment is 2 tons \(about 800 CFM\) for 1600 CFM of supply: about 4 tons are wanted/);
  assert.match(sys.notes.join(' '), /Place a thermostat/);
  assert.deepEqual(
    sys.takeoff.map((t) => [t.kind, t.size, t.feet]),
    [['supply', 8, 15]],
  );
  assert.deepEqual(
    sys.schedule.map((s) => [s.type, s.count]),
    [
      ['supply', 2],
      ['return', 1],
      ['furnace', 1],
    ],
  );
});
