// Part labels for the shop (one per part, from the cut list) and a company logo on the cover and in every title block.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { defaultConfig } from '../app/catalogUi.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { composeCatalogs } from '../src/catalog/compose.js';
import { buildSheets } from '../app/sheets.js';
import { partLabels } from '../src/cabinets/shopCutList.js';
import { normalizeQuote, LOGO_MAX } from '../src/cabinets/quoteLines.js';

const load = (f) => importCatalog(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const mixed = composeCatalogs(load('kraftmaid-2022-23-slice.json'), load('shop-catalog.json'));
const shop = () => {
  const app = createApp({ catalog: mixed });
  app.newRoom(14, 10);
  const run = app.view.runs[0].id;
  app.place(run, 'SB-BASE', defaultConfig(mixed, 'SB-BASE'), 0);
  app.place(run, 'SB-BASE', defaultConfig(mixed, 'SB-BASE'), 30);
  return app;
};
// a 1 x 1 pixel PNG
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('one label per part, numbered within each part', () => {
  const cl = shop().view.cutList.cutList,
    labels = partLabels(cl);
  assert.equal(
    labels.length,
    cl.reduce((a, r) => a + r.qty, 0),
  );
  const sides = labels.filter((l) => l.part === cl[0].name);
  assert.equal(sides.at(-1).n, cl[0].qty);
  assert.equal(sides[0].of, cl[0].qty);
  assert.match(sides[0].size, /^[\d /]+ x [\d /]+ x [\d /]+ in$/);
});

test('the labels sheet only when Sheet setup asks for it', () => {
  const app = shop();
  const titles = () => buildSheets(app.view, { catalog: mixed }).map((p) => p.title);
  assert.ok(!titles().some((t) => /^Part labels/.test(t)));
  app.setSheetSetup({ labels: true });
  const pages = buildSheets(app.view, { catalog: mixed }).filter((p) => /^Part labels/.test(p.title));
  assert.ok(pages.length >= 1);
  assert.equal(
    (
      pages
        .map((p) => p.html)
        .join('')
        .match(/class="sh-label"/g) ?? []
    ).length,
    partLabels(app.view.cutList.cutList).length,
  );
});

test('the logo: a PNG or JPEG only, on the cover and in every title block', () => {
  assert.equal(normalizeQuote({ logo: 'data:image/svg+xml;base64,PHN2Zz4=' }).logo, '');
  assert.equal(normalizeQuote({ logo: `data:image/png;base64,${'A'.repeat(LOGO_MAX)}` }).logo, '');
  const app = shop();
  app.setQuote({ logo: PNG, company: 'Lee Cabinets' });
  const pages = buildSheets(app.view, { catalog: mixed });
  assert.match(pages[0].html, /<img class="sh-logo" src="data:image\/png/);
  for (const p of pages) assert.match(p.html, /<img class="sh-foot-logo"/);
});
