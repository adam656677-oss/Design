import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { quoteTotals, normalizeQuote, extraLines } from '../src/cabinets/quoteLines.js';
import { buildSheets } from '../app/sheets.js';

const sample = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const opt = { doorStyle: 'shaker', finish: 'white', hardware: 'none' };
const priced = () => {
  const app = createApp({ catalog: sample, name: 'Lee Kitchen' });
  app.newRoom(12, 10);
  app.place(app.view.runs[0].id, 'B-STD', { width: 24, height: 34.5, depth: 24, options: opt }, 0);
  return app;
};

test('markup, then discount on that, then tax on what is left, each rounded to a cent', () => {
  const t = quoteTotals(100000, { markupPct: 20, discountPct: 10, taxPct: 8.25 });
  assert.deepEqual(
    [t.subtotalCents, t.markupCents, t.discountCents, t.netCents, t.taxCents, t.totalCents, t.changed],
    [100000, 20000, 12000, 108000, 8910, 116910, true],
  );
  assert.equal(quoteTotals(12345, {}).totalCents, 12345);
  assert.equal(quoteTotals(12345, {}).changed, false);
  assert.equal(quoteTotals(333, { markupPct: 10 }).markupCents, 33); // 33.3 rounds to 33
  assert.ok(Number.isSafeInteger(quoteTotals(99999999, { markupPct: 33.3, taxPct: 7.7 }).totalCents));
});

test('settings are checked', () => {
  assert.throws(() => normalizeQuote({ markupPct: -1 }), /Markup/);
  assert.throws(() => normalizeQuote({ discountPct: 101 }), /Discount/);
  assert.throws(() => normalizeQuote({ taxPct: 'x' }), /Tax/);
  assert.throws(() => normalizeQuote({ taxPct: 31 }), /Tax/);
  assert.equal(normalizeQuote({ notes: 'x'.repeat(5000) }).notes.length, 2000);
});

test('the store keeps them as one undoable step, saves them, and loads old files without them', () => {
  const app = priced();
  app.setQuote({ customer: 'Lee', markupPct: 15, taxPct: 8 });
  assert.deepEqual([app.quoteSettings.customer, app.quoteSettings.markupPct, app.quoteSettings.discountPct], ['Lee', 15, 0]);
  assert.equal(app.history.labels.at(-1), 'Quote settings');
  const n = app.history.labels.length;
  assert.throws(() => app.setQuote({ markupPct: 900 }), /Markup/);
  assert.equal(app.history.labels.length, n);
  const b = createApp({ catalog: sample });
  b.load(app.save());
  assert.equal(b.quoteSettings.markupPct, 15);
  const old = JSON.parse(app.save());
  delete old.quote;
  const c = createApp({ catalog: sample });
  c.load(JSON.stringify(old));
  assert.equal(c.quoteSettings.markupPct, 0);
  app.undo();
  assert.equal(app.quoteSettings.markupPct, 0);
});

test('the extra lines are the same ones the quote shows (countertops, trim, materials)', () => {
  const app = priced();
  app.setSurfaces({ on: true, pricePerSqFtCents: 5000 });
  app.setTrim({ on: true, toeKick: { pricePerFootCents: 300 } });
  const lines = extraLines(app.view);
  assert.ok(lines.some((l) => l.kind === 'Surface' && l.priced) && lines.some((l) => l.kind === 'Trim' && l.priced));
});

test('the item list sheet carries the totals, the customer and the notes; an unpriced catalog has none', () => {
  const app = priced();
  app.setQuote({
    company: 'Oak & Pine <Ltd>',
    contact: '12 Mill Rd, 555-0100',
    customer: 'Lee <b>',
    markupPct: 10,
    taxPct: 5,
    notes: 'Valid 30 days & subject to survey',
  });
  const pages = buildSheets(app.view, { catalog: sample });
  assert.match(pages[0].html, /Prepared for Lee &lt;b&gt;/);
  assert.match(pages[0].html, /<strong>Oak &amp; Pine &lt;Ltd&gt;<\/strong><br>12 Mill Rd, 555-0100/);
  assert.ok(pages.every((p) => p.html.includes('Oak &amp; Pine &lt;Ltd&gt; · Lee Kitchen'))); // the title block of every sheet
  const list = pages.find((p) => p.title === 'Item list').html;
  assert.match(list, /Markup 10%/);
  assert.match(list, /Tax 5%/);
  assert.match(list, /Total/);
  assert.match(list, /Valid 30 days &amp; subject to survey/);
  const unpriced = importCatalog(readFileSync(new URL('../data/shop-catalog.json', import.meta.url), 'utf8'));
  const a = createApp({ catalog: unpriced });
  a.newRoom(12, 10);
  a.place(
    a.view.runs[0].id,
    'SB-BASE',
    { width: 24, height: 34.5, depth: 24, options: { construction: 'frameless', doors: '2', drawers: '0', shelves: '1' } },
    0,
  );
  assert.ok(!/Markup/.test(buildSheets(a.view, { catalog: unpriced }).find((p) => p.title === 'Item list').html));
});
