// Revisions: numbered with a date and description, listed on the cover with a numbered drawing index, the latest in every title block,
// and revision clouds drawn as scalloped outlines with their number.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { buildSheets } from '../app/sheets.js';
import { planView } from '../app/planView.js';
import { normalizeRevisions, cloudPath, planAnnotation } from '../src/arch/annotations.js';
const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));

test('revisions are numbered in order and kept tidy', () => {
  assert.deepEqual(
    normalizeRevisions([
      { number: 2, date: 'soon', description: 'B' },
      { number: 1, date: '2026-11-01', description: 'A' },
    ]),
    [
      { number: 1, date: '2026-11-01', description: 'A', by: '' },
      { number: 2, date: '', description: 'B', by: '' },
    ],
  );
  assert.deepEqual(normalizeRevisions('x'), []);
});

test('a cloud is a closed scalloped path; a flat one is a problem', () => {
  const d = cloudPath({ x: 0, y: 0 }, { x: 40, y: 20 }, 10);
  assert.match(d, /^M0 0 A/);
  assert.match(d, /Z$/);
  // 4 + 2 + 4 + 2 arcs
  assert.equal((d.match(/A/g) ?? []).length, 12);
  assert.match(planAnnotation({ kind: 'cloud', a: { x: 0, y: 0 }, b: { x: 5, y: 0 } }).problems[0], /no area/);
});

test('the cover lists the sheets and revisions; every title block shows the latest; the cloud is drawn', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  assert.equal(app.addRevision({ date: '2026-11-20', description: 'Issued for permit', by: 'AB' }), 1);
  assert.equal(app.addRevision({ date: '2026-11-22', description: 'Moved the window', by: 'AB' }), 2);
  app.addArch('annotations', { kind: 'cloud', a: { x: 1, y: 1 }, b: { x: 5, y: 4 }, text: '2' });
  const pages = buildSheets(app.view, { catalog });
  const cover = pages.find((p) => p.title === 'Cover');
  assert.match(cover.html, /Drawing index/);
  assert.match(cover.html, /Moved the window/);
  for (const p of pages) assert.match(p.html, /Rev 2 2026-11-22/);
  assert.match(planView(app.view).svg, /class="rev-cloud"/);
  app.removeRevision(2);
  assert.equal(app.arch.revisions.length, 1);
});
