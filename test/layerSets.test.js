// Saved layer sets: a name and which layers a plan view shows, kept with the project, offered in the plan view menu and usable for the
// floor plan sheets through Sheet setup.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { buildSheets } from '../app/sheets.js';
import { resolveView, PLAN_VIEWS } from '../app/planView.js';
import { normalizeLayerSets, LAYER_KEYS } from '../src/arch/annotations.js';
const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));

test('layer sets are kept tidy and resolve like the built-in views', () => {
  const sets = normalizeLayerSets({ a: { name: 'Mine', show: { dims: true, furniture: 'yes' } }, 'bad id!': { name: 'x' } });
  assert.deepEqual(Object.keys(sets), ['a']);
  assert.equal(sets.a.show.dims, true);
  assert.equal(sets.a.show.furniture, false);
  assert.equal(Object.keys(sets.a.show).length, Object.keys(LAYER_KEYS).length);
  assert.equal(resolveView('set:a', { layerSets: sets }), sets.a.show);
  assert.equal(resolveView('roof', {}), PLAN_VIEWS.roof.show);
  assert.equal(resolveView('set:gone', {}), PLAN_VIEWS.all.show);
});

test('a saved set chosen in Sheet setup changes what the floor plan sheet shows', () => {
  const app = createApp({ catalog });
  app.newRoom(14, 10);
  app.addArch('annotations', { kind: 'text', a: { x: 3, y: 3 }, text: 'Keep this note' });
  const floor = () => buildSheets(app.view, { catalog }).find((p) => p.title === 'Floor plan').html;
  assert.match(floor(), /Keep this note/);
  const id = app.saveLayerSet('No notes', { ...PLAN_VIEWS.all.show, annotations: false });
  app.setSheetSetup({ planView: `set:${id}` });
  assert.doesNotMatch(floor(), /Keep this note/);
  assert.throws(() => app.saveLayerSet('  ', {}), /name/);
  app.removeLayerSet(id);
  assert.deepEqual(app.arch.layerSets, {});
  // the setup still names the deleted set: it falls back to showing everything
  assert.match(floor(), /Keep this note/);
});
