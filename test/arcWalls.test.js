import test from 'node:test';
import assert from 'node:assert/strict';
import { arcFromBulge, bulgeThrough, arcPoints } from '../src/core/arcWalls.js';

test('a half circle: 10 ft span, 5 ft bulge', () => {
  const arc = arcFromBulge({ x: 0, y: 0 }, { x: 10, y: 0 }, 5);
  assert.ok(Math.abs(arc.radius - 5) < 1e-9);
  assert.deepEqual(arc.centre, { x: 5, y: 0 });
  const pts = arcPoints({ x: 0, y: 0 }, { x: 10, y: 0 }, 5);
  // a positive bulge is to the left of start-to-end: up (plan +y)
  const top = pts.reduce((m, p) => (p.y > m.y ? p : m));
  assert.ok(Math.abs(top.y - 5) < 0.05);
  // every point on the circle; segments at most 2 ft
  for (const p of pts) assert.ok(Math.abs(Math.hypot(p.x - 5, p.y) - 5) < 1e-6);
  for (let i = 1; i < pts.length; i++) assert.ok(Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) <= 2 + 1e-9);
  assert.deepEqual(pts[0], { x: 0, y: 0 });
  assert.deepEqual(pts.at(-1), { x: 10, y: 0 });
});

test('a shallow bulge to the right, and the bulge through a clicked point', () => {
  const pts = arcPoints({ x: 0, y: 0 }, { x: 12, y: 0 }, -2);
  assert.ok(pts.every((p) => p.y <= 1e-9));
  const low = pts.reduce((m, p) => (p.y < m.y ? p : m));
  assert.ok(Math.abs(low.y + 2) < 0.1);
  assert.equal(bulgeThrough({ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 6, y: -2 }), -2);
  assert.equal(bulgeThrough({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 5 }), 5);
  assert.equal(bulgeThrough({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 3, y: 0 }), 0);
  // more than a half circle is refused; no bulge is a straight wall
  assert.throws(() => arcFromBulge({ x: 0, y: 0 }, { x: 10, y: 0 }, 6), /half circle/);
  assert.deepEqual(arcPoints({ x: 0, y: 0 }, { x: 10, y: 0 }, 0).length, 2);
});

test('the store draws a curved wall as one chain, closes an arc-shaped room, and reshapes it as one', async () => {
  const { readFileSync } = await import('node:fs');
  const { createApp } = await import('../app/store.js');
  const { importCatalog } = await import('../src/catalog/catalog.js');
  const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
  const app = createApp({ catalog });
  // a straight back wall from (10, 0) to (0, 0), and a half-circle front from (0, 0) to (10, 0) bulging down
  app.addWalls([{ start: { x: 10, y: 0 }, end: { x: 0, y: 0 } }]);
  const cid = app.addCurvedWall({ x: 0, y: 0 }, { x: 10, y: 0 }, -5);
  const chain = () => Object.values(app.view.project.walls).filter((w) => w.curve?.id === cid);
  assert.ok(chain().length >= 8);
  assert.equal(app.view.rooms.length, 1, 'the half-round room closes');
  // about half of a 5 ft circle: 39.3 sq ft, less the wall thickness
  assert.ok(app.view.rooms[0].area > 30 && app.view.rooms[0].area < 40);
  app.setCurveBulge(cid, -2);
  assert.ok(chain().every((w) => w.curve.bulge === -2));
  assert.equal(app.view.rooms.length, 1);
  app.undo();
  assert.ok(chain().every((w) => w.curve.bulge === -5));
  app.addOpening(chain()[3].id, 'window', 0.2, 1.2, 3);
  assert.throws(() => app.setCurveBulge(cid, -3), /doors and windows off/);
});

test('a curved wall survives saving and loading', async () => {
  const { readFileSync } = await import('node:fs');
  const { createApp } = await import('../app/store.js');
  const { importCatalog } = await import('../src/catalog/catalog.js');
  const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
  const app = createApp({ catalog });
  const cid = app.addCurvedWall({ x: 0, y: 0 }, { x: 10, y: 0 }, 3);
  const text = app.save();
  const b = createApp({ catalog });
  b.load(text);
  assert.ok(Object.values(b.view.project.walls).filter((w) => w.curve?.id === cid).length >= 4);
});
