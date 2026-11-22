import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { previewSegment, pointAlong, closesLoop, segmentsFromPoints } from '../app/wallTool.js';
import { importCatalog } from '../src/catalog/catalog.js';

const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const empty = { walls: {} };
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test('first point snaps to the 1 inch grid', () => {
  const p = previewSegment(empty, null, { x: 3.0301, y: 4.97 });
  near(p.end.x, 3 + (1 / 12) * 0 + 0.0, 0.05);
  assert.equal(p.snap, 'grid');
  assert.equal(p.start, null);
});

test('with ortho on, the segment locks to the nearest 45 degree direction', () => {
  const h = previewSegment(empty, { x: 0, y: 0 }, { x: 10.2, y: 0.9 });
  near(h.end.y, 0);
  near(h.length, h.end.x);
  assert.equal(h.snap, 'ortho');
  near(h.angleDeg, 0);
  const d = previewSegment(empty, { x: 0, y: 0 }, { x: 7, y: 7.4 });
  near(d.angleDeg, 45);
  near(d.end.x, d.end.y);
  const v = previewSegment(empty, { x: 2, y: 2 }, { x: 2.3, y: -6 });
  near(v.end.x, 2);
  near(v.angleDeg, -90);
});

test('with ortho off the point is free (grid only)', () => {
  const p = previewSegment(empty, { x: 0, y: 0 }, { x: 7, y: 2.9 }, { ortho: false });
  near(p.end.y, 2.9, 1 / 12);
  assert.notEqual(p.angleDeg % 45, 0);
});

test('an existing wall end captures the point, so a loop can close exactly', () => {
  const project = { walls: { a: { id: 'a', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } } } };
  const p = previewSegment(project, { x: 0, y: 8 }, { x: 0.1, y: 0.15 });
  assert.equal(p.snap, 'endpoint');
  assert.deepEqual(p.end, { x: 0, y: 0 });
  // an endpoint that is NOT on a 45 degree line from the anchor is ignored while ortho is on
  const off = previewSegment(project, { x: 3, y: 8 }, { x: 0.1, y: 0.15 });
  assert.notEqual(off.snap, 'endpoint');
});

test('typed length goes along the direction of the pointer', () => {
  const e = pointAlong({ x: 1, y: 1 }, { x: 9, y: 1 }, 12.5);
  near(e.x, 13.5);
  near(e.y, 1);
  assert.throws(() => pointAlong({ x: 1, y: 1 }, { x: 1, y: 1 }, 5), /direction/i);
});

test('closesLoop needs three points and a click on the first one', () => {
  const pts = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 8 },
  ];
  assert.equal(closesLoop(pts, { x: 0, y: 0 }), true);
  assert.equal(closesLoop(pts, { x: 0.5, y: 0 }), false);
  assert.equal(closesLoop(pts.slice(0, 2), { x: 0, y: 0 }), false);
});

test('segmentsFromPoints joins consecutive points, and the last to the first when closed', () => {
  const pts = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 8 },
  ];
  assert.equal(segmentsFromPoints(pts, false).length, 2);
  const closed = segmentsFromPoints(pts, true);
  assert.equal(closed.length, 3);
  assert.deepEqual(closed[2], { start: pts[2], end: pts[0] });
});

test('drawing an L-shaped room makes six walls, one room and six runs', () => {
  const app = createApp({ catalog });
  const pts = [
    [0, 0],
    [16, 0],
    [16, 8],
    [8, 8],
    [8, 14],
    [0, 14],
  ].map(([x, y]) => ({ x, y }));
  app.addWalls(segmentsFromPoints(pts, true));
  assert.equal(Object.keys(app.view.project.walls).length, 6);
  assert.equal(app.view.rooms.length, 1);
  assert.equal(app.view.runs.length, 6);
  const gross = 16 * 8 + 8 * 6;
  assert.ok(app.view.rooms[0].area < gross && app.view.rooms[0].area > gross - 25, `area ${app.view.rooms[0].area}`);
  assert.deepEqual(app.history.labels, ['Draw walls']);
});

test('an open chain of walls is accepted but makes no room yet', () => {
  const app = createApp({ catalog });
  app.addWalls(
    segmentsFromPoints(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 8 },
      ],
      false,
    ),
  );
  assert.equal(Object.keys(app.view.project.walls).length, 2);
  assert.equal(app.view.rooms.length, 0);
  app.addWalls([
    { start: { x: 10, y: 8 }, end: { x: 0, y: 8 } },
    { start: { x: 0, y: 8 }, end: { x: 0, y: 0 } },
  ]);
  assert.equal(app.view.rooms.length, 1);
});

test('zero-length and duplicate walls are refused and change nothing', () => {
  const app = createApp({ catalog });
  app.addWalls([{ start: { x: 0, y: 0 }, end: { x: 10, y: 0 } }]);
  assert.throws(() => app.addWalls([{ start: { x: 3, y: 3 }, end: { x: 3, y: 3 } }]), /zero/i);
  assert.throws(() => app.addWalls([{ start: { x: 10, y: 0 }, end: { x: 0, y: 0 } }]), /already/i);
  assert.throws(() => app.addWalls([]), /nothing/i);
  assert.equal(Object.keys(app.view.project.walls).length, 1);
  assert.deepEqual(app.history.labels, ['Draw walls']);
});

test('cabinets can be placed on a drawn room and survive undo/redo', () => {
  const app = createApp({ catalog });
  const pts = [
    [0, 0],
    [12, 0],
    [12, 10],
    [0, 10],
  ].map(([x, y]) => ({ x, y }));
  app.addWalls(segmentsFromPoints(pts, true));
  app.place(app.view.runs[0].id, 'B-STD', { width: 24, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } }, 0);
  app.undo();
  app.undo();
  assert.equal(Object.keys(app.view.project.walls).length, 0);
  app.redo();
  app.redo();
  assert.equal(app.view.schedule.totalQty, 1);
});

test('snap switches: with wall ends off a nearby corner is not taken; with the grid off the point is left as it is', async () => {
  const { snapPoint } = await import('../src/core/snap.js');
  const project = { walls: { w: { start: { x: 0, y: 0 }, end: { x: 10, y: 0 } } } };
  assert.equal(snapPoint({ x: 0.2, y: 0.1 }, project).type, 'endpoint');
  assert.equal(snapPoint({ x: 0.2, y: 0.1 }, project, { ends: false }).type, 'grid');
  assert.deepEqual(snapPoint({ x: 3.0301, y: 4.97 }, project, { ends: false, grid: 0 }), { point: { x: 3.0301, y: 4.97 }, type: 'free' });
  // free angle and no grid: the pointer itself
  const p = previewSegment({ walls: {} }, { x: 0, y: 0 }, { x: 7.013, y: 2.9 }, { ortho: false, grid: 0 });
  assert.deepEqual(p.end, { x: 7.013, y: 2.9 });
});
