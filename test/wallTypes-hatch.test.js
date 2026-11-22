import test from 'node:test';
import assert from 'node:assert/strict';
import { layerStrips, hatchOf, wallTypeById } from '../src/arch/wallTypes.js';

test('layer strips run from the outside face to the inside face with their hatch', () => {
  const t = wallTypeById({}, 'ext-2x6-brick');
  const s = layerStrips(t, 'left');
  assert.equal(s[0].hatch, 'brick');
  assert.equal(s.at(-1).name, 'Drywall');
  // the outside face is on the left (positive), half the 11 1/8 in thickness out
  assert.ok(Math.abs(s[0].from - 11.125 / 24) < 1e-9);
  assert.ok(Math.abs(s.at(-1).to + 11.125 / 24) < 1e-9);
  // the strips meet with no gaps
  for (let i = 1; i < s.length; i++) assert.ok(Math.abs(s[i].from - s[i - 1].to) < 1e-9);
  // on the right, mirrored
  assert.ok(layerStrips(t, 'right')[0].from < 0);
  assert.equal(hatchOf('concrete'), 'concrete');
  assert.equal(hatchOf('lumber'), 'stud');
  assert.equal(hatchOf('paint-white'), 'finish');
});

test('typed walls are drawn as hatched layers in the plan, or solid with poche on the sheets', async () => {
  const { readFileSync } = await import('node:fs');
  const { createApp } = await import('../app/store.js');
  const { importCatalog } = await import('../src/catalog/catalog.js');
  const { planView } = await import('../app/planView.js');
  const { buildSheets } = await import('../app/sheets.js');
  const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
  const app = createApp({ catalog });
  app.newRoom(14, 10);
  const ids = Object.keys(app.view.project.walls);
  app.setWallType(ids, 'ext-2x6-brick');
  const svg = planView(app.view).svg;
  assert.match(svg, /class="wl wl-brick"/);
  assert.match(svg, /id="h-brick"/);
  const plain = buildSheets(app.view, { catalog }).find((p) => p.title === 'Floor plan');
  assert.match(plain.html, /wl-brick/);
  app.setSheetSetup({ walls: 'poche' });
  const solid = buildSheets(app.view, { catalog }).find((p) => p.title === 'Floor plan');
  assert.doesNotMatch(solid.html, /wl-brick/);
  assert.match(solid.html, /class="wall poche"/);
});
