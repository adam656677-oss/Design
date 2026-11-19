// A whole house through the app API, every feature on, then every export: nothing throws, the GLB has levels as groups, named materials, unique node names and a sane size in metres, the IFC
// builds, the sheets build, and an opening flush against a wall end is refused at once (the export used to refuse it later).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { defaultConfig } from '../app/catalogUi.js';
import { exportIfc } from '../src/export/ifc.js';
import { buildSheets } from '../app/sheets.js';
import { parseIfc } from '../src/core/ifcRead.js';
const shop = importCatalog(readFileSync(new URL('../data/shop-catalog.json', import.meta.url), 'utf8'));
const P = (x, y) => ({ x, y }),
  seg = (a, b) => ({ start: a, end: b });
function house() {
  const app = createApp({ catalog: shop }),
    L = [P(0, 0), P(40, 0), P(40, 16), P(24, 16), P(24, 28), P(0, 28)];
  app.addWalls(L.map((p, i) => seg(p, L[(i + 1) % L.length])));
  app.updateLevel(app.levels[0].id, { height: 9, floorThickness: 1 });
  const ground = app.levels[0].id,
    wl = (i) => Object.values(app.view.project.walls).filter((w) => w.level === ground)[i];
  app.addOpening(wl(0).id, 'door', 18, 3, 6.67, 0, 'door-entry-36');
  app.addOpening(wl(0).id, 'window', 4, 4, 4, 3);
  app.addOpening(wl(5).id, 'window', 8, 4, 4, 3);
  app.addOpening(wl(4).id, 'window', 4, 7, 4.5, 2.5, 'bay-45-7x5');
  app.addOpening(wl(3).id, 'window', 1, 10, 4.5, 2.5, 'bow-5-10x5');
  app.addOpening(wl(2).id, 'window', 4, 3, 5, 2, 'win-arch-3660');
  app.addLevel({ name: 'Upstairs', copyWalls: true });
  const up = app.levels[1].id;
  app.addLevel({ name: 'Basement', position: 'basement', copyWalls: true });
  app.setWallTypes({ exterior: 'ext-2x6-brick', interior: 'int-2x4' });
  app.setFoundation({ on: true });
  app.setWallFraming({ on: true });
  const pts = [];
  for (let x = -20; x <= 60; x += 8) for (let y = -20; y <= 50; y += 8) pts.push({ x, y, z: 96 + 0.1 * y });
  app.setSite({ points: pts, interval: 1, pad: { elevation: 100, polygon: [P(-3, -3), P(43, -3), P(43, 31), P(-3, 31)] } });
  app.addArch('roofs', { levelId: up, polygon: L, pitch: 7, type: 'hip' });
  app.addArch('stairs', { levelId: ground, x: 20, y: 18, width: 40, shape: 'L' });
  app.addArch('decks', { rect: { x0: 8, y0: -12, x1: 28, y1: 0 }, ledger: 'north', groundDrop: 3.5, stairs: { on: true, side: 'south' } });
  app.addArch('retainingWalls', { a: P(-10, 0), b: P(-10, 28), high: 'right', height: 3 });
  app.addArch('furniture', { levelId: ground, template: 'table', x: 8, y: 8, finish: 'walnut' });
  app.addArch('sections', { name: 'A', axis: 'y', at: 10, dir: 1 });
  const run = app.view.runs.find((r) => r.levelId === ground && r.lengthIn > 100);
  app.place(run.id, 'SB-TALL', { ...defaultConfig(shop, 'SB-TALL') }, 4);
  return app;
}
const glbJson = (glb) => {
  const b = Buffer.from(glb),
    len = b.readUInt32LE(12);
  return JSON.parse(b.subarray(20, 20 + len).toString());
};

test('the whole house exports: GLB with levels as groups, named materials, unique names, metres', () => {
  const app = house(),
    r = app.exportGlb(),
    j = glbJson(r.glb);
  assert.equal(r.warnings.length, 0);
  const tops = j.scenes[0].nodes.map((i) => j.nodes[i].name);
  for (const g of ['Level 1', 'Upstairs', 'Basement', 'Roof', 'Site', 'Furniture', 'Deck']) assert.ok(tops.includes(g), `${g} in ${tops}`);
  const leaves = j.nodes.filter((n) => n.mesh !== undefined),
    names = leaves.map((n) => n.name);
  assert.equal(new Set(names).size, names.length, 'node names are unique');
  assert.ok(
    j.materials.every((m) => typeof m.name === 'string' && m.name.length > 1),
    'every material has a name',
  );
  assert.equal(new Set(j.materials.map((m) => m.name)).size, j.materials.length, 'and the names differ');
  assert.ok(j.materials.some((m) => m.name === 'Glass') && j.materials.some((m) => /Roof/i.test(m.name)), j.materials.map((m) => m.name).join());
  assert.ok(
    j.materials.some((m) => m.name === 'Brick, red'),
    'the brick outside is a named material',
  );
  const lvl = j.nodes.find((n) => n.name === 'Level 1');
  assert.ok(lvl.children.length > 10 && lvl.children.every((i) => j.nodes[i].mesh !== undefined));
  const bb = j.accessors.filter((a) => a.type === 'VEC3' && a.max);
  const topY = Math.max(...bb.map((a) => a.max[1]));
  assert.ok(topY > 6 && topY < 15, `the house top is ${topY} m`);
  const noSite = glbJson(app.exportGlb({ site: false }).glb);
  assert.ok(
    !noSite.nodes.some((n) => n.name === 'Terrain') && !noSite.nodes.some((n) => /^Retaining/.test(n.name ?? '')) && j.nodes.some((n) => n.name === 'Terrain'),
    'no terrain when asked',
  );
});
test('the whole house also builds the IFC, the sheets and the section', () => {
  const app = house(),
    ifc = exportIfc(app.view),
    p = parseIfc(ifc.text);
  assert.equal(p.bad, 0);
  assert.ok(ifc.counts.walls >= 18 && ifc.counts.windows === 5 && ifc.counts.doors === 1 && ifc.counts.roofs === 1 && ifc.counts.furniture === 1);
  const sheets = buildSheets(app.view, { catalog: shop });
  assert.ok(sheets.length > 8, `${sheets.length} sheets`);
});
test('an opening flush against a wall end is refused when it is added, not when the model is exported', () => {
  const app = createApp({ catalog: shop });
  app.newRoom(20, 14);
  const w = Object.values(app.view.project.walls)[0];
  assert.throws(() => app.addOpening(w.id, 'window', 0, 3, 4, 3), /touches the end of the wall/);
  assert.throws(() => app.addOpening(w.id, 'window', 17, 3, 4, 3), /touches the end of the wall/);
  app.addOpening(w.id, 'window', 1, 3, 4, 3);
  assert.doesNotThrow(() => app.exportGlb());
});
test('the whole house saves and loads to the same model, and undoes and redoes step by step without an error', () => {
  const app = house(),
    counts = (a) =>
      [
        Object.keys(a.view.project.walls).length,
        a.view.rooms.length,
        a.view.runs.length,
        a.view.arch.roofs.length,
        a.view.arch.decks.length,
        a.view.arch.furniture.length,
        Object.keys(a.view.project.openings).length,
        a.view.arch.foundation?.quantities?.totalYards,
      ].join(',');
  const re = createApp({ catalog: shop });
  re.load(JSON.parse(JSON.stringify(app.save())));
  assert.equal(counts(re), counts(app));
  assert.equal(re.exportIfc?.length ?? 0, 0);
  const before = counts(app);
  let n = 0;
  while (app.canUndo && n < 200) {
    app.undo();
    n++;
  }
  assert.ok(n >= 15);
  assert.equal(Object.keys(app.view.project.walls).length, 0);
  let m = 0;
  while (app.canRedo && m < 200) {
    app.redo();
    m++;
  }
  assert.equal(m, n);
  assert.equal(counts(app), before);
});
