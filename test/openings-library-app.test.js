import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { buildOpeningParts } from '../src/export/openingMesh.js';
import { planView } from '../app/planView.js';
import { buildSheets } from '../app/sheets.js';
import { houseSvg } from '../app/houseSvg.js';
import { exteriorElevation, buildingSection } from '../src/arch/houseViews.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const room = () => {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  return { app, wid: app.view.runs[0].wallId };
};

test('a library type gives the opening its size and is kept, changed, undone, saved', () => {
  const { app, wid } = room();
  app.addOpening(wid, 'window', 3, undefined, undefined, undefined, 'win-pic-7248');
  const op = Object.values(app.view.project.openings)[0];
  assert.equal(op.type, 'win-pic-7248');
  assert.ok(Math.abs(op.width - 6) < 1e-9 && Math.abs(op.height - 4) < 1e-9);
  app.updateOpening(op.id, { type: 'win-dh-3660' });
  assert.ok(Math.abs(Object.values(app.view.project.openings)[0].width - 3) < 1e-9);
  app.undo();
  assert.equal(Object.values(app.view.project.openings)[0].type, 'win-pic-7248');
  const again = createApp({ catalog });
  again.load(app.save());
  assert.equal(Object.values(again.view.project.openings)[0].type, 'win-pic-7248');
  assert.throws(() => app.addOpening(wid, 'door', 3, undefined, undefined, undefined, 'win-pic-7248'), /not a door type/);
  assert.throws(() => app.updateOpening(op.id, { type: 'door-passage-30' }), /not a window type/);
});
test('a type that would not fit the wall or hits another opening is refused', () => {
  const { app, wid } = room();
  app.addOpening(wid, 'door', 8, undefined, undefined, undefined, 'door-passage-30');
  app.addOpening(wid, 'window', 4, undefined, undefined, undefined, 'win-dh-3048');
  const w = Object.values(app.view.project.openings).find((o) => o.kind === 'window');
  assert.throws(() => app.updateOpening(w.id, { type: 'win-pic-7248' }), /overlap|fit/);
  assert.throws(() => app.updateOpening(w.id, { hinge: 'middle' }), /hinge/);
});
test('the plan draws a swing for a swing door, glass lines for a window, and marks from the schedule', () => {
  const { app, wid } = room();
  app.addOpening(wid, 'door', 2, undefined, undefined, undefined, 'door-passage-30');
  app.addOpening(wid, 'door', 6, undefined, undefined, undefined, 'door-french-60');
  app.addOpening(wid, 'door', 13, undefined, undefined, undefined, 'door-slider-72');
  app.addOpening(wid, 'window', 15, undefined, undefined, undefined, 'win-dh-3048');
  const svg = planView(app.view).svg,
    n = (re) => (svg.match(re) ?? []).length;
  assert.equal(n(/class="door-swing"/g), 3, 'one for the single door, two for the pair');
  assert.equal(n(/class="win-glass"/g), 2);
  assert.ok(n(/class="mark-label"/g) >= 4);
  assert.deepEqual(Object.values(app.view.openings.marks).sort(), ['D1', 'D2', 'D3', 'W1']);
  assert.match(planView(app.view, { show: { openings: true, dims: false } }).svg, /class="opening door/);
});
test('the schedule sheet lists each type once with its quantity', () => {
  const { app, wid } = room();
  app.addOpening(wid, 'window', 2, undefined, undefined, undefined, 'win-dh-3048');
  app.addOpening(wid, 'window', 8, undefined, undefined, undefined, 'win-dh-3048');
  const p = buildSheets(app.view, { catalog }).find((s) => s.title === 'Door and window schedule');
  assert.ok(p);
  assert.match(p.html, /Double-hung, 2\.5 x 4 ft/);
  assert.match(p.html, /<td class="n">2<\/td>/);
});
test('3D parts: a window has a frame and glass, an entry door a leaf, with sensible sizes', () => {
  const wall = { start: { x: 0, y: 0 }, end: { x: 10, y: 0 }, thickness: 0.375 };
  const win = buildOpeningParts(wall, { kind: 'window', type: 'win-dh-3660', offset: 2, width: 3, height: 5, sill: 2.5 }, 0),
    names = win.map((p) => p.name);
  assert.deepEqual(names, ['frame', 'glass', 'sash']);
  assert.ok(win[1].color[3] < 1);
  const door = buildOpeningParts(wall, { kind: 'door', type: 'door-entry-glass-36', offset: 2, width: 3, height: 6.67, sill: 0 }, 0).map((p) => p.name);
  assert.deepEqual(door, ['frame', 'leaf', 'glass']);
  for (const part of win)
    for (const m of part.mesh) {
      assert.ok(m.positions.every(Number.isFinite));
      const xs = m.positions.filter((_, i) => i % 3 === 0);
      assert.ok(Math.min(...xs) >= 2 - 1e-9 && Math.max(...xs) <= 5 + 1e-9);
    }
  const up = buildOpeningParts(wall, { kind: 'window', type: 'win-dh-3660', offset: 2, width: 3, height: 5, sill: 2.5 }, 10)[0].mesh[0].positions.filter(
    (_, i) => i % 3 === 2,
  );
  assert.ok(Math.min(...up) >= 12.5 - 1e-9, 'lifted to the level');
});
test('the GLB carries the frames and glass of openings', () => {
  const { app, wid } = room();
  app.addOpening(wid, 'window', 3, undefined, undefined, undefined, 'win-dh-3660');
  const { glb } = app.exportGlb();
  const json = JSON.parse(Buffer.from(glb.slice(20, 20 + glb.readUInt32LE(12))).toString());
  assert.ok(json.meshes.some((m) => /^frame/.test(m.name)) && json.meshes.some((m) => /^glass/.test(m.name)));
});
test('a drawing is SVG with the openings in it, and an empty cut says so', () => {
  const { app, wid } = room();
  app.addOpening(wid, 'window', 3, undefined, undefined, undefined, 'win-dh-3660');
  const svg = houseSvg(exteriorElevation(app.view, 'south'), { units: 'imperial' });
  assert.match(svg, /^<svg/);
  assert.match(svg, /class="h-glass"/);
  assert.match(svg, /Front \(south\) elevation/);
  assert.match(houseSvg(buildingSection(app.view, { axis: 'y', at: 900 })), /does not pass through the house/);
  assert.match(houseSvg(buildingSection(app.view, { axis: 'y', at: 7 }), {}), /h-cut/);
});
test('sections are kept in the document and shown on the plan; defaults appear on the sheets when none are set', () => {
  const { app } = room();
  const id = app.addArch('sections', { name: 'Section A-A', axis: 'y', at: 7 });
  assert.equal(app.view.arch.sections.length, 1);
  assert.match(planView(app.view).svg, /class="section-line"/);
  app.undo();
  app.redo();
  const again = createApp({ catalog });
  again.load(app.save());
  assert.equal(again.view.arch.sections[0].section.at, 7);
  app.removeArch('sections', id);
  assert.ok(buildSheets(app.view, { catalog }).some((p) => /Building sections/.test(p.title)));
});
