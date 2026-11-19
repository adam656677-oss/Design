import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTerrain, buildSite, parsePoints, normalizeSite } from '../src/arch/terrain.js';
const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) < tol, `${a} is not ${b}`);
// a plane rising 10 percent toward the east, on a 5 x 5 grid of survey points over 100 x 100 ft
const plane = [];
for (let x = 0; x <= 100; x += 25) for (let y = 0; y <= 100; y += 25) plane.push({ x, y, z: 0.1 * x });

test('elevation and slope on a plane come out exact', () => {
  const t = buildTerrain({ points: plane });
  assert.equal(t.ok, true);
  near(t.elevationAt(50, 50), 5);
  near(t.elevationAt(33.3, 71), 3.33);
  assert.equal(t.elevationAt(500, 50), null);
  const s = t.slopeAt(50, 50);
  near(s.percent, 10);
  near(s.degrees, 5.711, 0.01);
  near(Math.abs(s.downhill), 180, 0.01);
  assert.deepEqual(t.range, { min: 0, max: 10 });
});
test('contours at an interval are straight lines across the plane, one for each level', () => {
  const c = buildTerrain({ points: plane }).contours(2);
  assert.deepEqual(
    c.map((l) => l.level),
    [0, 2, 4, 6, 8],
  );
  const four = c.find((l) => l.level === 4);
  assert.equal(four.lines.length, 1);
  assert.ok(
    four.lines[0].every((p) => Math.abs(p.x - 40) < 0.01),
    'the 4 ft contour is along x = 40',
  );
  near(Math.abs(four.lines[0][0].y - four.lines[0].at(-1).y), 100, 0.01);
});
test('a profile samples the surface along a line', () => {
  const p = buildTerrain({ points: plane }).profile({ x: 0, y: 50 }, { x: 100, y: 50 }, 10);
  assert.equal(p.length, 11);
  near(p[0].z, 0);
  near(p[5].z, 5);
  near(p[10].z, 10);
  near(p[10].d, 100);
});
test('cut and fill for a pad: level with the average ground cuts and fills the same, a lower pad is all cut', () => {
  const pad = (elevation) => ({
    polygon: [
      { x: 40, y: 40 },
      { x: 60, y: 40 },
      { x: 60, y: 60 },
      { x: 40, y: 60 },
    ],
    elevation,
  });
  const t = buildTerrain({ points: plane });
  const level = t.cutFill(pad(5));
  near(level.area, 400, 1);
  near(level.cutCubicFeet, level.fillCubicFeet, 1);
  near(level.netYards, 0, 0.1);
  const low = t.cutFill(pad(4));
  near(low.cutCubicFeet, 400, 2);
  assert.equal(low.fillCubicFeet, 0);
  near(low.cutYards, 14.81, 0.1);
  near(low.averageGround, 5, 0.01);
  const off = t.cutFill({
    ...pad(5),
    polygon: [
      { x: 90, y: 90 },
      { x: 120, y: 90 },
      { x: 120, y: 110 },
      { x: 90, y: 110 },
    ],
  });
  assert.ok(off.outsideSurvey > 0);
});
test('drainage: ground rising away from an edge is flagged, falling at 10 percent passes', () => {
  const site = buildSite({
    points: plane,
    pad: {
      polygon: [
        { x: 40, y: 40 },
        { x: 60, y: 40 },
        { x: 60, y: 60 },
        { x: 40, y: 60 },
      ],
      elevation: 5,
    },
  });
  const d = site.drainage;
  assert.equal(d.length, 4);
  const east = d.find((e) => e.midpoint.x === 60),
    west = d.find((e) => e.midpoint.x === 40);
  assert.equal(west.ok, true);
  near(west.percent, 20, 0.1);
  assert.equal(east.ok, false);
  assert.ok(east.percent < 0);
  assert.ok(site.problems.some((p) => /rises/.test(p)));
  assert.ok(site.notes.some((n) => /without compaction/.test(n)));
  assert.ok(
    d.filter((e) => e.midpoint.x !== 60 && e.midpoint.x !== 40).every((e) => Math.abs(e.percent) < 0.1),
    'across the slope there is no fall',
  );
});
test('too few or collinear points make no surface, and duplicate points are averaged', () => {
  assert.equal(buildTerrain({ points: [] }).ok, false);
  assert.match(
    buildTerrain({
      points: [
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 1, z: 1 },
      ],
    }).problems[0],
    /three/,
  );
  assert.match(
    buildTerrain({
      points: [
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 1, z: 1 },
        { x: 2, y: 2, z: 2 },
      ],
    }).problems[0],
    /line/,
  );
  const dup = buildTerrain({
    points: [
      { x: 0, y: 0, z: 10 },
      { x: 0, y: 0, z: 12 },
      { x: 10, y: 0, z: 0 },
      { x: 0, y: 10, z: 0 },
    ],
  });
  assert.equal(dup.points.length, 3);
  near(dup.elevationAt(0, 0), 11);
});
test('a hill: contours close into rings and cover the peak', () => {
  const pts = [];
  for (let x = -30; x <= 30; x += 10) for (let y = -30; y <= 30; y += 10) pts.push({ x, y, z: Math.max(0, 12 - Math.hypot(x, y) * 0.4) });
  const t = buildTerrain({ points: pts }),
    c = t.contours(4);
  const ring = c.find((l) => l.level === 8);
  assert.ok(ring);
  const line = ring.lines[0];
  assert.ok(Math.hypot(line[0].x - line.at(-1).x, line[0].y - line.at(-1).y) < 0.01, 'the 8 ft contour closes');
  near(t.range.max, 12);
});
test('CSV import: x,y,z rows, a point number column, comments, a header, and bad lines are reported', () => {
  const r = parsePoints('x,y,z\n# survey 1\n0,0,100.5\n10 0 101\n1,20,10,102.25\nbad row here\n\n5;5;99');
  assert.deepEqual(r.points, [
    { x: 0, y: 0, z: 100.5 },
    { x: 10, y: 0, z: 101 },
    { x: 20, y: 10, z: 102.25 },
    { x: 5, y: 5, z: 99 },
  ]);
  assert.equal(r.skipped.length, 1);
  assert.equal(r.skipped[0].line, 6);
});
test('normalizing drops bad points and bad pads', () => {
  const s = normalizeSite({ points: [{ x: 1, y: 2, z: 3 }, { x: 'a', y: 1, z: 1 }, null], interval: -4, pad: { polygon: [{ x: 0, y: 0 }], elevation: 5 } });
  assert.equal(s.points.length, 1);
  assert.equal(s.interval, 0.1);
  assert.equal(s.pad, null);
});
