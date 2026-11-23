// Project templates: each builds a project with the ordinary commands, and the result has what its description says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { buildSheets } from '../app/sheets.js';
import { PROJECT_TEMPLATES } from '../app/templates.js';
const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const make = (key) => {
  const app = createApp({ catalog });
  PROJECT_TEMPLATES[key].build(app);
  return app;
};

test('the house: walls with a type, a door and seven windows, a foundation and a roof with trim', () => {
  const app = make('house');
  const v = app.view;
  assert.equal(Object.keys(v.project.walls).length, 4);
  const ops = Object.values(v.project.openings ?? {});
  assert.equal(ops.filter((o) => o.kind === 'door').length, 1);
  assert.equal(ops.filter((o) => o.kind === 'window').length, 7);
  assert.ok(v.arch.foundation?.quantities, 'the foundation is worked out');
  assert.equal(v.arch.roofs.length, 1);
  assert.ok(v.arch.roofs[0].ok, v.arch.roofs[0].problems?.join());
  const titles = buildSheets(v, { catalog }).map((p) => p.title);
  for (const t of ['Floor plan', 'Exterior elevations', 'Foundation plan', 'Roof plan', 'Construction details']) assert.ok(titles.includes(t), t);
});

test('the kitchen: a room with a window and a door, no cabinets yet', () => {
  const v = make('kitchen').view;
  // 14 x 12 ft to the wall lines, a little less inside the walls
  assert.ok(v.rooms[0].area > 150 && v.rooms[0].area <= 168, String(v.rooms[0].area));
  const ops = Object.values(v.project.openings ?? {});
  assert.deepEqual(ops.map((o) => o.kind).sort(), ['door', 'window']);
  assert.equal(
    v.runs.reduce((a, r) => a + r.items.length, 0),
    0,
  );
});

test('the backyard: the house inside the setbacks, patio, lawn, fence and plants', () => {
  const v = make('backyard').view;
  assert.equal(v.arch.lots.length, 1);
  assert.ok(!v.arch.problems.some((t) => /^Property/.test(t)), v.arch.problems.join(' | '));
  assert.equal(v.arch.hardscape.length, 1);
  assert.equal(v.arch.beds.length, 1);
  assert.equal(v.arch.fences.length, 1);
  assert.equal(v.arch.plants.length, 5);
});

test('the playground: equipment on surfacing, with no spacing or surfacing problems', () => {
  const v = make('playground').view;
  assert.equal(v.arch.play.length, 5);
  const titles = buildSheets(v, { catalog }).map((p) => p.title);
  assert.ok(titles.includes('Playground plan'));
  const playProblems = v.arch.problems.filter((t) => /zone|surfac|fall|overlap/i.test(t));
  assert.deepEqual(playProblems, []);
});
