import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { defaultConfig } from '../app/catalogUi.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { planSvg, planToDxf } from '../app/planExport.js';

const km = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const built = () => {
  const app = createApp({ catalog: km });
  app.newRoom(12, 10);
  const run = app.view.runs[0];
  app.place(run.id, 'B2D', { ...defaultConfig(km, 'B2D'), width: 36 }, 0);
  app.place(run.id, 'W12', { ...defaultConfig(km, 'W12'), height: 30 }, 0);
  app.addOpening(app.view.runs[1].wallId, 'door', 3, 3, 6.8, 0);
  app.addOpening(app.view.runs[2].wallId, 'window', 3, 4, 3, 3);
  return app;
};
// DXF as [code, value] pairs
const pairs = (dxf) => {
  const l = dxf.trimEnd().split('\n');
  const out = [];
  for (let i = 0; i < l.length; i += 2) out.push([Number(l[i]), l[i + 1]]);
  return out;
};
const entities = (dxf) => {
  const ps = pairs(dxf),
    out = [];
  let cur = null,
    on = false;
  for (const [c, v] of ps) {
    if (c === 2 && v === 'ENTITIES') on = true;
    if (!on) continue;
    if (c === 0) {
      if (cur) out.push(cur);
      cur = v === 'ENDSEC' || v === 'EOF' ? null : { type: v, g: [] };
    } else if (cur) cur.g.push([c, v]);
  }
  return out;
};
const val = (e, code) => e.g.find(([c]) => c === code)?.[1];

test('the DXF is well formed: sections in order, layers declared, ends with EOF', () => {
  const dxf = planToDxf(built().view),
    ps = pairs(dxf);
  assert.deepEqual(
    ps.filter(([c, v]) => c === 2 && ['HEADER', 'TABLES', 'ENTITIES'].includes(v)).map(([, v]) => v),
    ['HEADER', 'TABLES', 'ENTITIES'],
  );
  assert.deepEqual(ps.at(-1), [0, 'EOF']);
  assert.deepEqual(ps.at(-2), [0, 'ENDSEC']);
  const declared = ps.filter((p, i) => p[0] === 2 && ps[i - 1]?.[1] === 'LAYER' && ps[i - 1][0] === 0).map(([, v]) => v);
  assert.ok(['WALLS', 'DOORS', 'WINDOWS', 'CAB-BASE', 'CAB-WALL', 'LABELS'].every((l) => declared.includes(l)));
  for (const e of entities(dxf)) assert.ok(declared.includes(val(e, 8)), `layer ${val(e, 8)} is declared`);
  assert.ok(dxf.endsWith('EOF\n'));
});

test('walls, openings, cabinets and labels are drawn in inches on their layers', () => {
  const app = built(),
    es = entities(planToDxf(app.view)),
    count = (layer, type = 'LINE') => es.filter((e) => e.type === type && val(e, 8) === layer).length;
  assert.equal(count('WALLS'), 16); // four edges for each of four walls
  assert.equal(count('DOORS'), 4);
  assert.equal(count('WINDOWS'), 4);
  assert.equal(count('CAB-BASE'), 4);
  assert.equal(count('CAB-WALL'), 4);
  const labels = es.filter((e) => e.type === 'TEXT').map((e) => val(e, 1));
  assert.equal(labels.length, 2);
  assert.ok(labels.includes('B36 BUTT'));
  const xs = es.filter((e) => e.type === 'LINE' && val(e, 8) === 'WALLS').flatMap((e) => [Number(val(e, 10)), Number(val(e, 11))]);
  assert.ok(Math.max(...xs) > 140 && Math.max(...xs) < 160); // a 12 ft room is about 144 in plus half a wall
});

test('countertops and trim go on their own layers only when they are switched on', () => {
  const app = built(),
    none = entities(planToDxf(app.view));
  assert.equal(none.filter((e) => ['COUNTERTOPS', 'TRIM'].includes(val(e, 8))).length, 0);
  app.setSurfaces({ on: true });
  app.setTrim({ on: true });
  const on = entities(planToDxf(app.view));
  assert.ok(on.filter((e) => val(e, 8) === 'COUNTERTOPS').length >= 4);
  assert.ok(on.filter((e) => val(e, 8) === 'TRIM').length >= 4);
});

test('the SVG is standalone: its styles are inside, with plain colours, and it has the dimensions', () => {
  const svg = planSvg(built().view);
  assert.match(svg, /^<svg [^>]*><style>/);
  assert.ok(!/var\(--/.test(svg));
  assert.ok(!/color-mix/.test(svg));
  assert.match(svg, /<polygon class="wall"/);
  assert.match(svg, /class="dim"/);
  assert.match(svg, /<rect width="100%" height="100%" fill="#ffffff"\/>/);
  assert.ok(!/<image/.test(svg));
});

test('an empty project still exports', () => {
  const app = createApp({ catalog: km });
  assert.ok(planToDxf(app.view).includes('ENTITIES'));
  assert.match(planSvg(app.view), /<svg /);
});
