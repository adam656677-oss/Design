import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFoundation, normalizeFoundation } from '../src/arch/foundation.js';
import { detectRooms } from '../src/core/rooms.js';

const box = (w, d, id = 'a', x0 = 0, y0 = 0) =>
  [
    [x0, y0, x0 + w, y0],
    [x0 + w, y0, x0 + w, y0 + d],
    [x0 + w, y0 + d, x0, y0 + d],
    [x0, y0 + d, x0, y0],
  ].map(([sx, sy, ex, ey], i) => ({ id: `${id}${i}`, start: { x: sx, y: sy }, end: { x: ex, y: ey }, thickness: 0.375, height: 8 }));
const house = () => {
  const walls = [...box(30, 20), { id: 'm', start: { x: 15, y: 0 }, end: { x: 15, y: 20 }, thickness: 0.375, height: 8 }];
  return { walls, rooms: detectRooms(walls) };
};

test('footings run under the exterior walls only, by default; the wall in the middle is interior', () => {
  const { walls, rooms } = house(),
    f = buildFoundation(walls, rooms, { on: true });
  assert.equal(rooms.length, 2);
  assert.equal(f.footings.length, 6, 'the two long walls are each cut where the middle wall meets them');
  assert.ok(f.footings.every((x) => x.exterior));
  assert.ok(Math.abs(f.quantities.exteriorLength - 100) < 1e-6, 'the 30 by 20 ft outside');
  assert.ok(Math.abs(f.quantities.interiorLength - 20) < 1e-6);
});

test('with interior footings on, the middle wall gets one too', () => {
  const { walls, rooms } = house(),
    a = buildFoundation(walls, rooms, { on: true }),
    b = buildFoundation(walls, rooms, { on: true, interior: true });
  assert.ok(Math.abs(b.quantities.footingLength - a.quantities.footingLength - 20) < 1e-6);
  assert.ok(b.quantities.totalYards > a.quantities.totalYards);
});

test('concrete quantities: a stem wall foundation, checked by hand', () => {
  const { walls, rooms } = house(),
    f = buildFoundation(walls, rooms, {
      on: true,
      type: 'stem',
      footingWidth: 12,
      footingDepth: 12,
      stemHeight: 36,
      stemThickness: 8,
      slabThickness: 4,
      waste: 0,
      frostDepth: 12,
    });
  // footing: 1 ft x 1 ft x 100 ft = 100 cu ft; stem: 8/12 x 3 x 100 = 200 cu ft
  assert.ok(Math.abs(f.quantities.footingYards - 100 / 27) < 0.01 + 0.005);
  assert.ok(Math.abs(f.quantities.stemYards - 200 / 27) < 0.01);
  // slab over the footprint (30.375 x 20.375 outside the centre lines) less the interior wall: about 618 sq ft at 4 in
  assert.ok(f.quantities.slabArea > 610 && f.quantities.slabArea < 625, `${f.quantities.slabArea}`);
  assert.ok(Math.abs(f.quantities.slabYards - f.quantities.slabArea / 3 / 27) < 0.02);
  assert.equal(f.quantities.anchorBolts, Math.ceil(100 / 6) + 4);
});

test('a crawl space has no slab and a slab-on-grade has no separate footing, only a thickened edge', () => {
  const { walls, rooms } = house();
  const crawl = buildFoundation(walls, rooms, { on: true, type: 'crawl' }),
    slab = buildFoundation(walls, rooms, { on: true, type: 'slab', footingDepth: 12 });
  assert.equal(crawl.quantities.slabYards, 0);
  assert.ok(crawl.quantities.stemYards > 0);
  assert.equal(slab.quantities.stemYards, 0);
  assert.ok(slab.quantities.slabYards > 0);
  assert.ok(slab.quantities.footingYards > 0);
});

test('frost depth, height above grade and a narrow footing are problems you can read', () => {
  const { walls, rooms } = house();
  assert.match(buildFoundation(walls, rooms, { on: true, frostDepth: 48 }).problems.join(), /frost depth/);
  assert.match(buildFoundation(walls, rooms, { on: true, aboveGrade: 2 }).problems.join(), /6 in of clearance/);
  assert.match(buildFoundation(walls, rooms, { on: true, footingWidth: 8, stemThickness: 8 }).problems.join(), /narrow/);
  assert.equal(buildFoundation(walls, rooms, { on: true, frostDepth: 12 }).problems.length, 0);
});

test('no rooms: nothing to build under, said plainly', () => {
  const f = buildFoundation([], [], { on: true });
  assert.equal(f.ok, false);
  assert.match(f.problems[0], /walls that make a room/);
});
test('settings are cleaned', () => {
  assert.equal(normalizeFoundation({ type: 'x', footingWidth: 'a' }).type, 'stem');
  assert.equal(normalizeFoundation({}).on, false);
});
