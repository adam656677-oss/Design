// Retaining walls: height from the survey, footing and stem sizes, quantities, the engineer flag, plan, 3D and the document.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { planRetainingWall, normalizeRetainingWall } from '../src/arch/retainingWalls.js';
import { buildArchNodes } from '../src/arch/archMesh.js';
import { planView } from '../app/planView.js';
import { archLayers } from '../app/archPlan.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const slope = (y) => 100 - 5 + 0.215 * y;
const withSite = () => {
  const app = createApp({ catalog });
  app.newRoom(30, 20);
  const pts = [];
  for (let x = -12; x <= 42; x += 6) for (let y = -12; y <= 60; y += 6) pts.push({ x, y, z: slope(y) });
  app.setSite({
    points: pts,
    interval: 1,
    pad: {
      elevation: 100,
      polygon: [
        { x: -2, y: -2 },
        { x: 32, y: -2 },
        { x: 32, y: 22 },
        { x: -2, y: 22 },
      ],
    },
  });
  return app;
};

test('a typed height sets the wall: sizes grow with height and a wall over 4 ft is flagged for an engineer', () => {
  const low = planRetainingWall({ a: { x: 0, y: 0 }, b: { x: 20, y: 0 }, height: 2 }),
    mid = planRetainingWall({ a: { x: 0, y: 0 }, b: { x: 20, y: 0 }, height: 3 }),
    tall = planRetainingWall({ a: { x: 0, y: 0 }, b: { x: 20, y: 0 }, height: 6 });
  assert.equal(low.quantities.maxHeight, 2);
  assert.ok(tall.quantities.stemThickness > mid.quantities.stemThickness);
  assert.ok(tall.quantities.footingWidth > mid.quantities.footingWidth && tall.quantities.totalYards > mid.quantities.totalYards * 2);
  assert.equal(low.quantities.engineer, false);
  assert.equal(low.problems.length, 0);
  assert.equal(tall.quantities.engineer, true);
  assert.ok(tall.problems.some((p) => /engineer/.test(p)));
  assert.equal(mid.quantities.drainFeet, 20);
  assert.equal(planRetainingWall({ a: { x: 0, y: 0 }, b: { x: 20, y: 0 }, height: 3, drain: false }).quantities.drainFeet, 0);
});
test('the footing has a toe on the low side and the stem sits on the retained side of the line', () => {
  const p = planRetainingWall({ a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, high: 'left', height: 3 }); // left of +x is +y
  assert.ok(p.outline.every((q) => q.y >= -1e-9) && p.outline.some((q) => q.y > 0.5));
  assert.ok(
    p.footing.some((q) => q.y < -0.3),
    'a toe past the face',
  );
  const r = planRetainingWall({ a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, high: 'right', height: 3 });
  assert.ok(r.outline.every((q) => q.y <= 1e-9));
});
test('with a survey and a pad the height is the ground on the two sides, and it changes along the wall', () => {
  const app = withSite(),
    id = app.addArch('retainingWalls', { a: { x: 40, y: 0 }, b: { x: 40, y: 20 }, high: 'left' }),
    p = app.view.arch.retainingWalls.find((x) => x.wall.id === id);
  assert.ok(p.derived === false || p.derived === true); // the wall runs up the slope (+y): both sides are at the same ground height, so nothing to hold back
  assert.ok(p.quantities.maxHeight < 0.5 && p.problems.some((x) => /nothing for it to hold back/.test(x)));
  const across = app.addArch('retainingWalls', { a: { x: 0, y: 10 }, b: { x: 30, y: 10 }, high: 'left' }),
    q = app.view.arch.retainingWalls.find((x) => x.wall.id === across);
  assert.ok(
    q.derived && Math.abs(q.quantities.maxHeight - 0.645) < 0.02,
    `${q.quantities.maxHeight}: the ground 1.5 ft each side of the wall, at a 0.215 slope`,
  );
  app.updateArch('retainingWalls', across, { high: 'right' });
  assert.ok(app.view.arch.retainingWalls.find((x) => x.wall.id === across).quantities.maxHeight < 0.5, 'the other way round there is no height');
  app.updateArch('retainingWalls', across, { high: 'left', height: 5 });
  assert.equal(app.view.arch.retainingWalls.find((x) => x.wall.id === across).quantities.maxHeight, 5, 'a typed height wins');
});
test('the wall is in the document, the plan and the 3D model, and undoes', () => {
  const app = withSite();
  const id = app.addArch('retainingWalls', { a: { x: 0, y: 30 }, b: { x: 30, y: 30 }, height: 4 });
  assert.ok(app.view.arch.retainingWalls[0].ok);
  assert.equal(normalizeRetainingWall({}).high, 'left');
  const nodes = buildArchNodes(app.view.arch, { levels: app.levels });
  assert.ok(
    nodes.some((n) => n.extras?.kind === 'retaining-wall' && n.mesh.positions.length > 20) && nodes.some((n) => n.extras?.kind === 'retaining-footing'),
  );
  const svg = archLayers(app.view, { show: { retaining: true }, S: (p) => ({ x: p.x * 10, y: -p.y * 10 }), scale: 10 }).join('');
  assert.match(svg, /class="retain"/);
  assert.match(svg, /data-arch="retainingWalls:/);
  assert.match(svg, /4' high|4 ft high|high/);
  const re = createApp({ catalog });
  re.load(JSON.parse(JSON.stringify(app.save())));
  assert.ok(re.view.arch.retainingWalls.length === 1, 'saved and reloaded');
  void id;
  app.undo();
  assert.equal(app.view.arch.retainingWalls.length, 0);
});
