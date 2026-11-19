// Guards against an edit becoming slow as a project grows. The budgets are far above what a normal machine needs (about a tenth of them), so only a
// real slowdown (something that stopped scaling) fails the test, not a slow CI machine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { defaultConfig } from '../app/catalogUi.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { composeCatalogs } from '../src/catalog/compose.js';
import { buildSheets } from '../app/sheets.js';
import { planToDxf, planSvg } from '../app/planExport.js';

const load = (f) => importCatalog(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const mixed = composeCatalogs(load('kraftmaid-2022-23-slice.json'), load('shop-catalog.json'));
const ms = (fn) => {
  const t = process.hrtime.bigint();
  const r = fn();
  return [Number(process.hrtime.bigint() - t) / 1e6, r];
};

function bigKitchen() {
  const app = createApp({ catalog: mixed });
  app.newRoom(40, 30);
  for (const run of app.view.runs) {
    let u = 0;
    for (let n = 0; n < 16 && u < run.lengthIn - 40; n++) {
      const sku = n % 3 === 2 ? 'SB-WALL' : 'SB-BASE',
        cfg = { ...defaultConfig(mixed, sku), width: 18 + (n % 3) * 3 };
      try {
        app.place(run.id, sku, cfg, u);
        u += cfg.width;
      } catch {
        u += 3;
      }
    }
  }
  app.setSurfaces({ on: true });
  app.setTrim({ on: true, crown: { on: true } });
  return app;
}

test('a room with about 60 cabinets, tops and trim: building it and one more edit stay fast', () => {
  const [build, app] = ms(bigKitchen);
  const count = app.view.runs.reduce((a, r) => a + r.items.length, 0);
  assert.ok(count >= 40, `only ${count} cabinets placed`);
  assert.ok(build < 20000, `building took ${build.toFixed(0)} ms`);
  const [edit] = ms(() => app.setShop({ sheet: { length: 100 } }));
  assert.ok(edit < 1500, `one edit took ${edit.toFixed(0)} ms for ${count} cabinets`);
  const [undo] = ms(() => app.undo());
  assert.ok(undo < 500, `undo took ${undo.toFixed(0)} ms`);
});

test('the sheets, the DXF and the SVG of that room come out fast', () => {
  const app = bigKitchen();
  const [sheets, pages] = ms(() => buildSheets(app.view, { catalog: mixed }));
  assert.ok(pages.length >= 5);
  assert.ok(sheets < 3000, `sheets took ${sheets.toFixed(0)} ms`);
  const [dxf] = ms(() => planToDxf(app.view));
  assert.ok(dxf < 1000, `DXF took ${dxf.toFixed(0)} ms`);
  const [svg] = ms(() => planSvg(app.view));
  assert.ok(svg < 1000, `SVG took ${svg.toFixed(0)} ms`);
});

test('saving and loading that room is fast and exact', () => {
  const app = bigKitchen();
  const [save, text] = ms(() => app.save());
  assert.ok(save < 500, `save took ${save.toFixed(0)} ms`);
  const other = createApp({ catalog: mixed });
  const [loadMs] = ms(() => other.load(text));
  assert.ok(loadMs < 3000, `load took ${loadMs.toFixed(0)} ms`);
  assert.equal(
    other.view.runs.reduce((a, r) => a + r.items.length, 0),
    app.view.runs.reduce((a, r) => a + r.items.length, 0),
  );
});
