// Comments and markup: pins with text, replies and a status; pen lines in a colour; both drawn on the plan and listed on a sheet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { buildSheets } from '../app/sheets.js';
import { planView } from '../app/planView.js';
import { normalizeComment, normalizeMarkup, planComment, commentList } from '../src/core/comments.js';
const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));

test('comments and markup are tidied', () => {
  const c = normalizeComment({ text: 'Move this door', status: 'odd', date: 'soon', replies: [{ text: '' }, { text: 'Done', author: 'AB' }] });
  assert.equal(c.status, 'open');
  assert.equal(c.date, '');
  assert.deepEqual(c.replies, [{ text: 'Done', author: 'AB', date: '' }]);
  assert.match(planComment({ text: '  ' }).problems[0], /no text/);
  const m = normalizeMarkup({ color: 'pink', points: [{ x: 1, y: 2 }] });
  assert.equal(m.color, 'red');
  assert.equal(m.points.length, 2);
});

test('the list numbers the comments and counts the open ones', () => {
  const l = commentList([{ comment: normalizeComment({ text: 'a' }) }, { comment: normalizeComment({ text: 'b', status: 'resolved' }) }]);
  assert.deepEqual(
    l.rows.map((r) => r.number),
    [1, 2],
  );
  assert.equal(l.open, 1);
});

test('in the app: pins and pen lines on the plan, replies and resolving, and the Comments sheet', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  const id = app.addArch('comments', { x: 3, y: 4, text: 'Widen this opening', author: 'Client', date: '2026-11-22' });
  app.addArch('markups', {
    color: 'blue',
    points: [
      { x: 1, y: 1 },
      { x: 5, y: 1 },
      { x: 5, y: 3 },
    ],
  });
  let svg = planView(app.view).svg;
  assert.match(svg, /class="comment-pin open/);
  assert.match(svg, /class="markup" [^>]*stroke="#1d4ed8"/);
  app.updateArch('comments', id, { replies: [{ text: 'Done in rev 2', author: 'Designer' }], status: 'resolved' });
  svg = planView(app.view).svg;
  assert.match(svg, /class="comment-pin resolved/);
  const page = buildSheets(app.view, { catalog }).find((p) => p.title === 'Comments');
  assert.match(page.html, /1 comment\(s\), 0 open/);
  assert.match(page.html, /Widen this opening/);
  assert.match(page.html, /Reply: Done in rev 2/);
});
