// Stairs, roofs, framing and the site live in the document: undo, save and load, and their problems show up in Checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const rect = [
  { x: 0, y: 0 },
  { x: 30, y: 0 },
  { x: 30, y: 20 },
  { x: 0, y: 20 },
];

test('a stair is added, planned, changed, undone and removed', () => {
  const app = createApp({ catalog });
  const id = app.addArch('stairs', { totalRise: 108, width: 36 });
  assert.equal(app.view.arch.stairs.length, 1);
  assert.equal(app.view.arch.stairs[0].risers, 14);
  app.updateArch('stairs', id, { totalRise: 120 });
  assert.equal(app.view.arch.stairs[0].risers, 16);
  app.undo();
  assert.equal(app.view.arch.stairs[0].risers, 14);
  app.removeArch('stairs', id);
  assert.equal(app.view.arch.stairs.length, 0);
  app.undo();
  assert.equal(app.view.arch.stairs.length, 1);
});
test('problems from the engines reach Checks with the name of the thing', () => {
  const app = createApp({ catalog });
  app.addArch('stairs', { name: 'Main stair', totalRise: 108, width: 30 });
  assert.ok(app.view.warnings.some((w) => /Main stair: The stair is 30 in wide/.test(w)));
  app.addArch('roofs', { name: 'House roof', polygon: rect, pitch: 1 });
  assert.ok(app.view.warnings.some((w) => /House roof: .*under 2:12/.test(w)));
  app.addArch('floors', { name: 'Floor', rect: { x0: 0, y0: 0, x1: 14, y1: 20 }, size: '2x6' });
  assert.ok(app.view.warnings.some((w) => /Floor: The joists span 14 ft/.test(w)));
});
test('roof, framing and site are built into the view', () => {
  const app = createApp({ catalog });
  app.addArch('roofs', { polygon: rect, type: 'hip' });
  assert.equal(app.view.arch.roofs[0].faces.length, 4);
  app.addArch('floors', { rect: { x0: 0, y0: 0, x1: 12, y1: 20 }, size: '2x8' });
  assert.equal(app.view.arch.floors[0].totals.joists, 16);
  const pts = [];
  for (let x = 0; x <= 100; x += 25) for (let y = 0; y <= 100; y += 25) pts.push({ x, y, z: 0.1 * x });
  app.setSite({ points: pts, interval: 2 });
  assert.equal(app.view.arch.site.contours.length, 5);
  app.setSite({
    pad: {
      polygon: [
        { x: 40, y: 40 },
        { x: 60, y: 40 },
        { x: 60, y: 60 },
        { x: 40, y: 60 },
      ],
      elevation: 4,
    },
  });
  assert.ok(app.view.arch.site.cutFill.cutYards > 14);
  assert.equal(app.view.arch.site.contours.length, 5, 'a partial change keeps the points');
});
test('everything survives save and load, and an old file without architecture loads empty', () => {
  const app = createApp({ catalog });
  app.addArch('stairs', { totalRise: 100, shape: 'L' });
  app.addArch('roofs', { polygon: rect });
  app.setSite({
    points: [
      { x: 0, y: 0, z: 1 },
      { x: 5, y: 0, z: 2 },
      { x: 0, y: 5, z: 3 },
    ],
  });
  const other = createApp({ catalog });
  other.load(app.save());
  assert.equal(other.view.arch.stairs.length, 1);
  assert.equal(other.view.arch.stairs[0].stair.shape, 'L');
  assert.equal(other.view.arch.roofs.length, 1);
  assert.equal(other.arch.site.points.length, 3);
  const old = JSON.parse(app.save());
  delete old.arch;
  const third = createApp({ catalog });
  third.load(JSON.stringify(old));
  assert.equal(third.view.arch.stairs.length, 0);
});
test('unknown kinds and missing ids are refused', () => {
  const app = createApp({ catalog });
  assert.throws(() => app.addArch('towers'), /Unknown kind/);
  assert.throws(() => app.updateArch('stairs', 'nope', {}), /No stair/);
  assert.throws(() => app.removeArch('roofs', 'nope'), /No roof/);
});
