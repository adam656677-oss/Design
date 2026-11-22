// Callouts: section marks and detail circles on the plans name the sheet they are drawn on and link to it; each detail is drawn larger on a Details sheet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { buildSheets } from '../app/sheets.js';
import { planView } from '../app/planView.js';
import { calloutRefs, planAnnotation } from '../src/arch/annotations.js';
const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));

test('sections go two to a sheet and details four to a sheet', () => {
  const names = ['Cover', 'Floor plan', 'Building sections 1', 'Building sections 2', 'Details 1', 'Details 2'];
  const secs = ['a', 'b', 'c'].map((id) => ({ id })),
    dets = ['d1', 'd2', 'd3', 'd4', 'd5'].map((id) => ({ id }));
  const r = calloutRefs(names, secs, dets);
  assert.deepEqual(r.sections, { a: 3, b: 3, c: 4 });
  assert.deepEqual(r.details.d4, { num: 4, sheet: 5 });
  assert.deepEqual(r.details.d5, { num: 5, sheet: 6 });
  // no sheet for them: 0, and the bubble shows the mark alone
  assert.deepEqual(calloutRefs(['Cover'], [{ id: 'a' }], []).sections, { a: 0 });
});

test('a detail circle needs some size', () => {
  assert.match(planAnnotation({ kind: 'detail', a: { x: 0, y: 0 }, b: { x: 0.2, y: 0 }, text: 'x' }).problems[0], /too small/);
  assert.deepEqual(planAnnotation({ kind: 'detail', a: { x: 0, y: 0 }, b: { x: 2, y: 0 }, text: 'x' }).problems, []);
});

test('the floor plan sheet links the section and detail marks to their sheets; the detail is drawn larger', () => {
  const app = createApp({ catalog });
  app.newRoom(14, 10);
  app.addArch('sections', { name: 'Section A-A', axis: 'y', at: 5, dir: 1 });
  app.addArch('annotations', { kind: 'detail', a: { x: 1, y: 1 }, b: { x: 3, y: 1 }, text: 'Corner' });
  const pages = buildSheets(app.view, { catalog });
  const titles = pages.map((p) => p.title),
    secSheet = titles.indexOf('Building sections') + 1,
    detSheet = titles.indexOf('Details') + 1;
  assert.ok(secSheet > 0 && detSheet === secSheet + 1, titles.join(', '));
  const plan = pages.find((p) => p.title === 'Floor plan').html;
  assert.match(plan, new RegExp(`href="#sheet-${secSheet}"`));
  assert.match(plan, new RegExp(`href="#sheet-${detSheet}"`));
  assert.match(plan, /class="detail-ring"/);
  const det = pages.find((p) => p.title === 'Details').html;
  assert.match(det, /<h3>1 Corner<\/h3>/);
  assert.match(det, /<svg/);
  // in the app the bubble shows the number without a sheet
  const svg = planView(app.view).svg;
  assert.match(svg, /class="detail-text"[^>]*>1</);
  assert.doesNotMatch(svg, /href="#sheet-/);
});
