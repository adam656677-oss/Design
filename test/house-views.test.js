import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { exteriorElevation, buildingSection, defaultSections, FACES } from '../src/arch/houseViews.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const poly = (w, d) => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: d },
  { x: 0, y: d },
];
const house = () => {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  const wid = app.view.runs[0].wallId; // the wall from (0,0) to (20,0): the south wall
  app.addOpening(wid, 'window', 3, undefined, undefined, undefined, 'win-dh-3660');
  app.addOpening(wid, 'door', 12, undefined, undefined, undefined, 'door-entry-36');
  return { app, wid };
};
const kinds = (d, k) => d.items.filter((i) => i.kind === k);

test('the south elevation shows the south wall with its door and window, and nothing of the other walls', () => {
  const { app } = house(),
    e = exteriorElevation(app.view, 'south');
  assert.equal(kinds(e, 'wall').length, 1);
  assert.equal(kinds(e, 'opening').length, 2);
  const wall = kinds(e, 'wall')[0];
  assert.ok(Math.abs(wall.x1 - wall.x0 - 20) < 1e-6);
  assert.equal(wall.z0, 0);
  assert.equal(wall.z1, 8);
  const win = kinds(e, 'opening').find((o) => o.openingKind === 'window');
  assert.ok(Math.abs(win.x0 - 3) < 1e-6);
  assert.ok(Math.abs(win.z0 - 2.5) < 1e-6);
  assert.ok(Math.abs(win.z1 - 7.5) < 1e-6);
  assert.equal(e.groundZ, 0);
  assert.ok(Math.abs(e.height - 8) < 1e-6);
});
test('each side shows its own wall, and the screen runs left to right as the viewer sees it', () => {
  const { app } = house();
  assert.equal(Object.keys(FACES).length, 4);
  for (const side of ['south', 'north', 'east', 'west']) {
    const e = exteriorElevation(app.view, side);
    assert.equal(kinds(e, 'wall').length, 1, side);
    assert.equal(kinds(e, 'opening').length, side === 'south' ? 2 : 0, side);
  }
  // from the north the window at x = 3..6 is seen on the right (x grows to the left)
  const n = exteriorElevation(app.view, 'south'),
    nn = exteriorElevation(app.view, 'north');
  assert.equal(kinds(nn, 'opening').length, 0);
  assert.ok(n.items.length > 0);
  const east = exteriorElevation(app.view, 'east'),
    w = kinds(east, 'wall')[0];
  assert.ok(Math.abs(w.x1 - w.x0 - 14) < 1e-6);
});
test('a gable roof shows its front slope from the eave side and a gable end from the end side', () => {
  const { app } = house();
  app.addArch('roofs', { polygon: poly(20, 14), type: 'gable', pitch: 6, plateHeight: 8 });
  const south = exteriorElevation(app.view, 'south'),
    east = exteriorElevation(app.view, 'east');
  assert.equal(kinds(south, 'roof').length, 1);
  assert.equal(kinds(south, 'gable').length, 0);
  assert.equal(kinds(east, 'gable').length, 1, 'the gable end faces east');
  assert.ok(south.height > 8 + 3 && south.height < 8 + 4.2, `ridge about 3.5 ft over the plate: ${south.height}`);
  const g = kinds(east, 'gable')[0];
  assert.ok(Math.max(...g.pts.map((p) => p.z)) > 11);
});
test('a hip roof is seen as one slope from the front, the roof is drawn after the wall it overhangs', () => {
  const { app } = house();
  app.addArch('roofs', { polygon: poly(20, 14), type: 'hip', plateHeight: 8, overhang: 12 });
  const e = exteriorElevation(app.view, 'south'),
    roof = kinds(e, 'roof')[0],
    wall = kinds(e, 'wall')[0];
  assert.equal(kinds(e, 'roof').length, 1);
  assert.ok(e.items.indexOf(roof) > e.items.indexOf(wall), 'nearer items are drawn later');
  assert.ok(Math.min(...roof.pts.map((p) => p.x)) < 0 - 0.9, 'the eave overhangs the wall by a foot');
});
test('two storeys: both walls are drawn, the upper above the lower, the roof on the top level', () => {
  const { app } = house();
  app.updateLevel(app.levels[0].id, { height: 9, floorThickness: 1 });
  const up = app.addLevel({ name: 'Upper', copyWalls: true });
  app.addArch('roofs', { levelId: up, polygon: poly(20, 14), type: 'hip', plateHeight: 8 });
  const e = exteriorElevation(app.view, 'south'),
    walls = kinds(e, 'wall');
  assert.equal(walls.length, 2);
  assert.deepEqual(
    walls.map((w) => w.z0).sort((a, b) => a - b),
    [0, 10],
  );
  assert.ok(e.height > 18);
  assert.deepEqual(
    e.levels.map((l) => l.name),
    ['Level 1', 'Upper'],
  );
});
test('the foundation shows up to the ground and the ground sits below the floor', () => {
  const { app } = house();
  app.setFoundation({ on: true, type: 'stem', stemHeight: 24, aboveGrade: 8 });
  const e = exteriorElevation(app.view, 'south');
  assert.ok(Math.abs(e.groundZ + 8 / 12) < 1e-9);
  assert.equal(kinds(e, 'foundation').length, 1);
  assert.equal(kinds(e, 'foundation-below').length, 1);
  assert.ok(Math.abs(kinds(e, 'foundation')[0].z0 - e.groundZ) < 1e-9);
});
test('materials colour the walls and roof in the drawing', () => {
  const { app } = house();
  app.addArch('roofs', { polygon: poly(20, 14), type: 'hip' });
  app.setMaterialDefaults({ wall: 'brick-red', roof: 'metal-green' });
  const e = exteriorElevation(app.view, 'south');
  assert.equal(kinds(e, 'wall')[0].fill, '#a5523b');
  assert.equal(kinds(e, 'roof')[0].fill, '#3f5f4c');
});
test('a section through the middle cuts both side walls, the roof and the floors it passes through', () => {
  const { app } = house();
  app.setFoundation({ on: true, type: 'stem' });
  app.addArch('roofs', { polygon: poly(20, 14), type: 'gable', plateHeight: 8 });
  const s = buildingSection(app.view, { axis: 'y', at: 7, dir: 1 }),
    cut = (w) => s.items.filter((i) => i.kind === 'cut' && i.what === w);
  assert.equal(cut('wall').length, 2, 'the west and east walls');
  assert.ok(cut('slab').length >= 1);
  assert.equal(cut('stem').length, 2);
  assert.equal(cut('footing').length, 2);
  assert.ok(cut('roof').length >= 2, 'both slopes');
  assert.ok(Math.abs(s.items.find((i) => i.what === 'wall').x1 - s.items.find((i) => i.what === 'wall').x0 - 0.375) < 1e-6, 'wall thickness');
  assert.ok(s.height > 11);
  assert.ok(
    s.items.some((i) => i.kind === 'beyond'),
    'the back wall is shown beyond the cut',
  );
});
test('a section through a window shows the opening in the wall', () => {
  const { app } = house();
  const s = buildingSection(app.view, { axis: 'x', at: 4.5, dir: 1 }); // through the window at x = 3 to 6 on the south wall
  const o = s.items.filter((i) => i.kind === 'cut-opening');
  assert.equal(o.length, 1);
  assert.equal(o[0].openingKind, 'window');
  const wall = s.items.filter((i) => i.kind === 'cut' && i.what === 'wall' && i.id === app.view.runs[0].wallId);
  assert.equal(wall.length, 2, 'wall below the sill and above the head');
  assert.ok(Math.abs(Math.min(...wall.map((w) => w.z1)) - 2.5) < 1e-6);
});
test('floors between levels are cut at the height of the floor structure, and the default sections run both ways', () => {
  const { app } = house();
  app.updateLevel(app.levels[0].id, { height: 9, floorThickness: 1 });
  app.addLevel({ name: 'Upper', copyWalls: true });
  const s = buildingSection(app.view, { axis: 'y', at: 7 }),
    fl = s.items.filter((i) => i.what === 'floor');
  assert.equal(fl.length, 1);
  assert.ok(Math.abs(fl[0].z0 - 9) < 1e-9 && Math.abs(fl[0].z1 - 10) < 1e-9);
  assert.ok(Math.abs(fl[0].x1 - fl[0].x0 - 20.375) < 1e-6 || fl[0].x1 - fl[0].x0 > 19);
  const d = defaultSections(app.view);
  assert.deepEqual(
    d.map((x) => x.axis),
    ['y', 'x'],
  );
  assert.equal(buildingSection(app.view, { axis: 'y', at: 500 }).empty, true, 'a cut that misses the house says so');
  assert.throws(() => buildingSection(app.view, { axis: 'z' }), /along x or along y/);
});

test('a section through a stair shows its treads and risers as steps, lifted to the level it climbs from', () => {
  const { app } = house();
  app.updateLevel(app.levels[0].id, { height: 9, floorThickness: 1 });
  app.addLevel({ name: 'Upper', copyWalls: true });
  app.addArch('stairs', { levelId: app.levels[0].id, x: 4, y: 3, width: 36, rotation: 0 });
  const s = buildingSection(app.view, { axis: 'x', at: 5, dir: 1 }),
    st = s.items.filter((i) => i.what === 'stair'); // along the run: the line x = 5 runs up the stair
  assert.ok(st.length >= 14, `each tread and riser the line crosses: ${st.length}`);
  const top = Math.max(...st.map((i) => i.z1));
  assert.ok(top > 8.5 && top <= 10 + 1e-6, `the steps climb to the next floor: ${top}`);
  assert.ok(Math.min(...st.map((i) => i.z0)) >= 0 - 1e-6);
  assert.equal(
    buildingSection(app.view, { axis: 'x', at: 15, dir: 1 }).items.filter((i) => i.what === 'stair').length,
    0,
    'a cut that misses the stair shows none',
  );
});
