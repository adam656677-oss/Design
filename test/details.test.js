// Construction details: the footing, wall section and roof edge drawn from the project's own settings, on a Construction details sheet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { buildSheets } from '../app/sheets.js';
import { constructionDetails, footingDetail, wallSectionDetail, eaveDetail } from '../src/arch/details.js';
import { detailSvg } from '../app/detailSvg.js';
const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));

const house = () => {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  app.setWallTypes({ exterior: 'ext-2x6-brick', interior: 'int-2x4' });
  return app;
};

test('no walls, no details', () => {
  assert.deepEqual(constructionDetails(createApp({ catalog }).view), []);
});

test('the footing follows the foundation settings and checks the frost depth', () => {
  const app = house();
  app.setFoundation({ on: true, type: 'stem', footingWidth: 20, footingDepth: 10, stemHeight: 30, aboveGrade: 8, frostDepth: 30 });
  const d = footingDetail(app.view);
  // top of stem 8 above grade; the footing top 30 below that, its bottom 10 lower: 32 in below grade
  assert.equal(d.depthBelowGrade, 32);
  assert.deepEqual(d.problems, []);
  assert.ok(d.shapes.some((s) => /Footing 20" wide x 10" deep/.test(s.note ?? '')));
  assert.ok(d.shapes.some((s) => /Brick veneer/.test(s.note ?? '')));
  app.setFoundation({ frostDepth: 42 });
  assert.match(footingDetail(app.view).problems[0], /above the 42" frost depth/);
  // a slab: the thickened edge
  app.setFoundation({ type: 'slab' });
  assert.equal(footingDetail(app.view).title, 'Slab edge');
});

test('the wall section is the wall type at the wall height', () => {
  const d = wallSectionDetail(house().view);
  // brick 3 5/8 + air 1 + sheathing 1/2 + 2x6 5 1/2 + drywall 1/2
  assert.equal(d.thickness, 11.13);
  assert.equal(d.height, 8);
  assert.ok(d.shapes.some((s) => s.note === 'Double top plate'));
});

test('the roof edge follows the roof: pitch, overhang, trim', () => {
  const app = house();
  assert.equal(eaveDetail(app.view), null);
  app.addArch('roofs', {
    name: 'Main',
    polygon: [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 14 },
      { x: 0, y: 14 },
    ],
    pitch: 8,
    overhang: 18,
    trim: { fascia: true, soffit: true, gutters: true },
  });
  const d = eaveDetail(app.view);
  assert.equal(d.pitch, 8);
  assert.equal(d.overhang, 18);
  for (const re of [/Rafter 2x8 at 8 in 12/, /Fascia/, /Soffit/, /Gutter/])
    assert.ok(
      d.shapes.some((s) => re.test(s.note ?? '')),
      String(re),
    );
  const svg = detailSvg(d, { uid: 't' });
  assert.match(svg, /^<svg/);
  assert.match(svg, /18&quot; overhang/);
  // the sheet: the details lettered in order; with the foundation on, the footing comes first
  let sheet = buildSheets(app.view, { catalog }).find((p) => p.title === 'Construction details');
  assert.match(sheet.html, /<h3>A Wall section: /);
  assert.match(sheet.html, /<h3>B Roof edge: Main<\/h3>/);
  app.setFoundation({ on: true });
  sheet = buildSheets(app.view, { catalog }).find((p) => p.title === 'Construction details');
  assert.match(sheet.html, /<h3>A Footing and stem wall<\/h3>/);
  assert.match(sheet.html, /<h3>C Roof edge: Main<\/h3>/);
});

test('a project gets only the details it has: none for plain walls, the wall section once a wall type is set', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  assert.deepEqual(constructionDetails(app.view), []);
  app.setWallTypes({ exterior: 'ext-2x6-siding', interior: 'int-2x4' });
  assert.deepEqual(
    constructionDetails(app.view).map((d) => d.id),
    ['wall'],
  );
  app.setFoundation({ on: true });
  assert.deepEqual(
    constructionDetails(app.view).map((d) => d.id),
    ['footing', 'wall'],
  );
});
