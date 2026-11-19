// The material takeoff (quantities for the whole house) and roof trusses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { defaultConfig } from '../app/catalogUi.js';
import { buildTakeoff, takeoffCsv } from '../src/arch/takeoff.js';
import { planRoof } from '../src/arch/roof.js';
import { planTrusses } from '../src/arch/trusses.js';
import { buildSheets } from '../app/sheets.js';
import { planView } from '../app/planView.js';
const shop = importCatalog(readFileSync(new URL('../data/shop-catalog.json', import.meta.url), 'utf8'));
const P = (x, y) => ({ x, y });
const sq = [P(0, 0), P(30, 0), P(30, 20), P(0, 20)];

test('trusses: one at the ridge end and one every spacing along it, spanning eave to eave', () => {
  const roof = planRoof({ id: 'r', polygon: sq, type: 'gable', pitch: 6, overhang: 12, rakeOverhang: 12, plateHeight: 9, spacing: 24, framing: 'trusses' }),
    t = planTrusses(roof);
  assert.equal(t.count, 17, '32 ft of ridge at 2 ft: 17');
  assert.equal(t.span, 20);
  assert.equal(t.overallSpan, 22);
  assert.ok(Math.abs(t.length - 32) < 1e-6);
  assert.equal(t.lines.length, 17);
  assert.ok(t.lines.every((l) => Math.abs(Math.hypot(l.a.x - l.b.x, l.a.y - l.b.y) - 22) < 1e-2));
  assert.ok(
    t.lines.every((l) => Math.abs(l.a.x - l.b.x) < 1e-6),
    'across the 20 ft direction (north-south)',
  );
  assert.equal(
    planTrusses(planRoof({ id: 'r', polygon: sq, type: 'gable', pitch: 6, overhang: 12, plateHeight: 9 })),
    null,
    'rafters unless trusses are chosen',
  );
  const hip = planTrusses(planRoof({ id: 'r', polygon: sq, type: 'hip', pitch: 6, overhang: 12, plateHeight: 9, framing: 'trusses' }));
  assert.equal(hip.count, 0);
  assert.ok(hip.rafters && /plain gable roof only/.test(hip.notes[0]));
  const wide = planTrusses(
    planRoof({ id: 'r', polygon: [P(0, 0), P(44, 0), P(44, 46), P(0, 46)], type: 'gable', pitch: 6, overhang: 12, plateHeight: 9, framing: 'trusses' }),
  );
  assert.ok(wide.problems.some((p) => /over 40 ft/.test(p)));
  assert.equal(
    planTrusses(planRoof({ id: 'r', polygon: sq, type: 'gable', pitch: 6, overhang: 12, plateHeight: 9, framing: 'trusses', spacing: 16 })).count,
    25,
  );
});
test('trusses in the document and the plan, and the takeoff counts them instead of rafters', () => {
  const app = createApp({ catalog: shop });
  app.newRoom(30, 20);
  const id = app.addArch('roofs', { levelId: app.levels[0].id, polygon: sq, type: 'gable', pitch: 6, overhang: 12, plateHeight: 9, framing: 'trusses' });
  const r = app.view.arch.roofs.find((x) => x.roof.id === id);
  assert.equal(r.trusses.count, 17);
  assert.match(planView(app.view, { show: { roofs: true } }).svg, /class="roof-truss"/);
  const items = buildTakeoff(app.view)
    .rows.filter((x) => x.section === 'Roofing')
    .map((x) => x.item);
  assert.ok(items.some((i) => /trusses/.test(i)) && !items.some((i) => /rafters/.test(i)));
  app.updateArch('roofs', id, { framing: 'rafters' });
  assert.equal(app.view.arch.roofs[0].trusses, null);
  assert.ok(buildTakeoff(app.view).rows.some((x) => /rafters/.test(x.item)));
});
test('the takeoff gathers the whole house and writes a CSV; nothing is counted twice', () => {
  const app = createApp({ catalog: shop });
  app.newRoom(30, 20);
  app.setWallTypes({ exterior: 'ext-2x6-siding', interior: 'int-2x4' });
  app.setWallFraming({ on: true });
  app.setFoundation({ on: true });
  const w = Object.values(app.view.project.walls)[0];
  app.addOpening(w.id, 'door', 3, 3, 6.67, 0);
  app.addOpening(w.id, 'window', 12, 4, 4, 3);
  app.addArch('roofs', {
    levelId: app.levels[0].id,
    polygon: sq,
    type: 'hip',
    pitch: 6,
    overhang: 12,
    plateHeight: 9,
    trim: { fascia: true, soffit: true, gutters: true },
  });
  app.addArch('stairs', { levelId: app.levels[0].id, x: 4, y: 4 });
  app.addArch('decks', { rect: { x0: 8, y0: -10, x1: 24, y1: 0 }, ledger: 'north', groundDrop: 3 });
  const k = buildTakeoff(app.view),
    titles = k.sections.map((s) => s.title);
  for (const t of ['Wall framing', 'Wall finishes (net of openings)', 'Foundation', 'Roofing', 'Decks and porches', 'Stairs', 'Doors and windows'])
    assert.ok(titles.includes(t), `${t} in ${titles}`);
  const outside = k.rows.find((r) => /^Outside: Lap siding/.test(r.item));
  const perimeter = 100,
    h = 8,
    open = 3 * 6.67 + 4 * 4;
  assert.ok(Math.abs(outside.qty - (perimeter * h - open)) < 30, `siding ${outside.qty} sq ft about the walls less the openings`);
  assert.ok(
    k.rows.every((r) => r.qty > 0 && r.unit),
    'only lines with a quantity',
  );
  const csv = takeoffCsv(k);
  assert.match(csv, /^Section,Item,Quantity,Unit,Note/);
  assert.equal(csv.split('\r\n').length, k.rows.length + 1);
  assert.match(csv, /"Roofing","Roof: gutters",/);
  const pages = buildSheets(app.view, { catalog: shop }).filter((p) => /^Material takeoff/.test(p.title));
  assert.ok(pages.length >= 1 && /Lap siding/.test(pages[0].html));
  assert.equal(buildTakeoff(createApp({ catalog: shop }).view).rows.length, 0);
  app.setRoomProps(app.view.rooms[0].key, { name: 'A', floor: 'oak' });
  assert.ok(buildTakeoff(app.view).rows.some((r) => r.section === 'Floor finishes' && /Oak/.test(r.item)));
});
