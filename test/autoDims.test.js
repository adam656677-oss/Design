import test from 'node:test';
import assert from 'node:assert/strict';
import { autoDimensions, AUTO_NAME } from '../src/arch/autoDims.js';
import { dimensionGeometry } from '../src/arch/annotations.js';

const sq = (x0, y0, w, h) => [
  { x: x0, y: y0 },
  { x: x0 + w, y: y0 },
  { x: x0 + w, y: y0 + h },
  { x: x0, y: y0 + h },
];
// a 20 x 12 box, 0.5 ft walls, plan +y up
const walls = [
  { id: 'a', start: { x: 0, y: 0 }, end: { x: 20, y: 0 }, thickness: 0.5 },
  { id: 'b', start: { x: 20, y: 0 }, end: { x: 20, y: 12 }, thickness: 0.5 },
  { id: 'c', start: { x: 20, y: 12 }, end: { x: 0, y: 12 }, thickness: 0.5 },
  { id: 'd', start: { x: 0, y: 12 }, end: { x: 0, y: 0 }, thickness: 0.5 },
];
const rooms = [{ polygon: sq(0, 0, 20, 12), interior: sq(0.25, 0.25, 19.5, 11.5) }];
const len = (d) => Math.round(Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y) * 1000) / 1000;

test('a plain box: the overall size on each side, outside the walls, and the room inside', () => {
  const ds = autoDimensions({ walls, rooms });
  assert.equal(ds.length, 6);
  assert.ok(ds.every((d) => d.kind === 'dimension' && d.name === AUTO_NAME));
  const outside = ds.slice(0, 4).map(len);
  // to the outer faces: 20.5 by 12.5
  assert.deepEqual(outside, [20.5, 20.5, 12.5, 12.5]);
  // the south string's line is below the house (plan +y up)
  const south = dimensionGeometry(ds[0]);
  assert.ok(south.line[0].y < -0.25);
  const north = dimensionGeometry(ds[1]);
  assert.ok(north.line[0].y > 12.25);
  assert.deepEqual(ds.slice(4).map(len), [19.5, 11.5]);
});

test('openings add marks on their side, with the overall string further out', () => {
  const ds = autoDimensions({ walls, rooms, openings: [{ id: 'w', wallId: 'a', offset: 4, width: 3 }] }, { inside: false });
  const south = ds.filter((d) => Math.abs(d.a.y - d.b.y) < 1e-9 && d.a.y < 0);
  // -0.25 to 5.5 (the window centre), 5.5 to 20.25, and the overall 20.5 further out
  assert.deepEqual(south.map(len), [5.75, 14.75, 20.5]);
  assert.equal(Math.abs(south[2].offset), 5);
  const noOpen = autoDimensions({ walls, rooms, openings: [{ id: 'w', wallId: 'a', offset: 4, width: 3 }] }, { inside: false, openings: false });
  assert.equal(noOpen.length, 4);
});

test('an L shape gets a string to its jog', () => {
  const L = [
    { id: '1', start: { x: 0, y: 0 }, end: { x: 20, y: 0 }, thickness: 0.5 },
    { id: '2', start: { x: 20, y: 0 }, end: { x: 20, y: 8 }, thickness: 0.5 },
    { id: '3', start: { x: 20, y: 8 }, end: { x: 10, y: 8 }, thickness: 0.5 },
    { id: '4', start: { x: 10, y: 8 }, end: { x: 10, y: 16 }, thickness: 0.5 },
    { id: '5', start: { x: 10, y: 16 }, end: { x: 0, y: 16 }, thickness: 0.5 },
    { id: '6', start: { x: 0, y: 16 }, end: { x: 0, y: 0 }, thickness: 0.5 },
  ];
  const poly = [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 8 },
    { x: 10, y: 8 },
    { x: 10, y: 16 },
    { x: 0, y: 16 },
  ];
  const ds = autoDimensions({ walls: L, rooms: [{ polygon: poly, interior: poly }] }, { inside: false });
  const north = ds.filter((d) => Math.abs(d.a.y - d.b.y) < 1e-9 && d.a.y > 16);
  // marks at -0.25, 10 (where the wall facing north ends at the jog), 20 and 20.25: segments then the overall
  assert.ok(north.length >= 3);
  assert.equal(len(north[north.length - 1]), 20.5);
  assert.deepEqual(autoDimensions({ walls: [] }), []);
});

test('the store runs it for the active level and replaces only its own strings', async () => {
  const { readFileSync } = await import('node:fs');
  const { createApp } = await import('../app/store.js');
  const { importCatalog } = await import('../src/catalog/catalog.js');
  const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
  const app = createApp({ catalog });
  app.newRoom(14, 10);
  app.addArch('annotations', { kind: 'dimension', a: { x: 0, y: 0 }, b: { x: 5, y: 0 }, offset: 1 });
  assert.equal(app.autoDimension(), 6);
  assert.equal(app.autoDimension({ inside: false }), 4);
  const all = Object.values(app.arch.annotations);
  assert.equal(all.filter((a) => a.name === AUTO_NAME).length, 4);
  assert.equal(all.length, 5);
});
