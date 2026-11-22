import test from 'node:test';
import assert from 'node:assert/strict';
import { energyEnvelope, energyCsv, normalizeEnergy, facing, IECC_U } from '../src/arch/energy.js';

const sq = (x0, y0, w, h) => [
  { x: x0, y: y0 },
  { x: x0 + w, y: y0 },
  { x: x0 + w, y: y0 + h },
  { x: x0, y: y0 + h },
];
// one 20 x 12 room, 8 ft walls, plan +y up: wall a is the south side
const walls = [
  { id: 'a', level: 'L1', start: { x: 0, y: 0 }, end: { x: 20, y: 0 }, thickness: 0.5, height: 8 },
  { id: 'b', level: 'L1', start: { x: 20, y: 0 }, end: { x: 20, y: 12 }, thickness: 0.5, height: 8 },
  { id: 'c', level: 'L1', start: { x: 20, y: 12 }, end: { x: 0, y: 12 }, thickness: 0.5, height: 8 },
  { id: 'd', level: 'L1', start: { x: 0, y: 12 }, end: { x: 0, y: 0 }, thickness: 0.5, height: 8 },
];
const rooms = [{ polygon: sq(0, 0, 20, 12), interior: sq(0, 0, 20, 12), area: 240, levelId: 'L1', props: { use: 'living' } }];
const stack = [{ id: 'L1', name: 'First floor', kind: 'floor', height: 8 }];
const openings = [
  { id: 'w1', kind: 'window', wallId: 'a', width: 4, height: 5 },
  { id: 'w2', kind: 'window', wallId: 'b', width: 3, height: 4 },
  { id: 'd1', kind: 'door', wallId: 'c', width: 3, height: 6.75 },
];

test('facing: plan up is north unless north is turned', () => {
  assert.equal(facing({ x: 0, y: 1 }), 'N');
  assert.equal(facing({ x: 1, y: 0 }), 'E');
  assert.equal(facing({ x: 0, y: -1 }), 'S');
  // true north 90 degrees clockwise from plan up: plan right is north
  assert.equal(facing({ x: 1, y: 0 }, 90), 'N');
});

test('the envelope: ceiling, walls net of openings by side, windows by side, doors', () => {
  const env = energyEnvelope({ walls, openings, rooms, stack });
  const by = Object.fromEntries(env.rows.map((r) => [r.description, r.area]));
  assert.equal(by['Ceiling over First floor'], 240);
  // south wall 20 x 8 = 160 less the 20 sq ft window
  assert.equal(by['Above-grade walls facing S (net of openings)'], 140);
  assert.equal(by['Above-grade walls facing E (net of openings)'], 84);
  assert.equal(by['Above-grade walls facing N (net of openings)'], 139.75);
  assert.equal(by['Windows facing S'], 20);
  assert.equal(by['Windows facing E'], 12);
  assert.equal(by['Opaque doors'], 20.25);
  // 32 sq ft of windows in 512 sq ft of gross wall
  assert.equal(env.windowRatio, 6.25);
  assert.equal(env.check, null);
  assert.match(env.notes.join(' '), /Set the climate zone/);
});

test('the UA check against the code table once the zone and every U-factor are in', () => {
  const settings = { zone: 5, u: { ceiling: 0.024, wall: 0.045, window: 0.3, door: 0.3 } };
  const env = energyEnvelope({ walls, openings, rooms, stack }, settings);
  assert.equal(env.check.ok, true);
  assert.equal(env.check.ua, env.check.codeUa);
  // worse windows fail it
  const worse = energyEnvelope({ walls, openings, rooms, stack }, { ...settings, u: { ...settings.u, window: 0.5 } });
  assert.equal(worse.check.ok, false);
  // a missing U leaves the check open
  const open = energyEnvelope({ walls, openings, rooms, stack }, { zone: 5, u: { ceiling: 0.024 } });
  assert.equal(open.check.ok, null);
  assert.match(open.notes.join(' '), /Enter the U-factor for: wall, window, door/);
  assert.equal(IECC_U[5].wall, 0.045);
});

test('settings are bounded; the CSV lists every row', () => {
  assert.deepEqual(normalizeEnergy({ zone: 9, u: { wall: 5, window: '0.3' } }).u.window, 0.3);
  assert.equal(normalizeEnergy({ zone: 9 }).zone, null);
  assert.equal(normalizeEnergy({ u: { wall: 5 } }).u.wall, null);
  const csv = energyCsv(energyEnvelope({ walls, openings, rooms, stack }, { zone: 4 }));
  assert.match(csv, /^component,description,orientation,area_sqft,u_factor,ua,code_u,code_ua\n/);
  assert.match(csv, /window,Windows facing S,S,20,,,0.3,6/);
  assert.equal(energyEnvelope({ walls: [], stack }), null);
});
