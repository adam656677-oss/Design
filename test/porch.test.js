// A porch: a roof over a deck and columns along its open edge, with the pitch limited by the wall the roof meets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { normalizeDeck, planDeck } from '../src/arch/decks.js';
import { porchRoofSpec } from '../src/arch/porch.js';
import { buildArchNodes } from '../src/arch/archMesh.js';
import { archLayers } from '../app/archPlan.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const deck = (extra = {}) => normalizeDeck({ id: 'd', rect: { x0: 0, y0: -8, x1: 16, y1: 0 }, ledger: 'north', groundDrop: 2, top: 0, ...extra });

test('the lean-to pitch is lowered to keep the porch ceiling, and refused when it cannot be kept', () => {
  const ok = porchRoofSpec(deck(), 9, { pitch: 2 });
  assert.equal(ok.ok, true);
  assert.equal(ok.pitch, 2);
  assert.ok(Math.abs(ok.columnTop - (8.75 - (2 / 12) * (8 + 0.5))) < 1e-3, `${ok.columnTop}`);
  assert.equal(ok.shedLow, 0, 'the low edge is the south edge, away from the house on the north');
  const steep = porchRoofSpec(deck(), 9, { pitch: 4 });
  assert.ok(steep.pitch < 4 && steep.pitch >= 2 && steep.columnTop >= 7 - 1e-9);
  assert.ok(steep.notes.some((n) => /pitch was lowered/.test(n)));
  assert.equal(porchRoofSpec(deck(), 8.5, { pitch: 3 }).ok, false);
  assert.ok(porchRoofSpec(deck({ rect: { x0: 0, y0: -14, x1: 16, y1: 0 } }), 9).problems[0].includes('porch ceiling'));
  assert.equal(
    porchRoofSpec(deck({ ledger: 'south', rect: { x0: 0, y0: 0, x1: 16, y1: 8 } }), 9).shedLow,
    2,
    'attached on the south, so the low edge is the north edge',
  );
  assert.equal(porchRoofSpec(deck({ ledger: 'none' }), 9, { type: 'hip' }).ok, true);
});
test('columns stand along the open edge, no more than the spacing apart, with a header beam', () => {
  const p = planDeck(deck({ columns: { on: true, top: 7.5, spacing: 8, size: 6 } }));
  assert.equal(p.columns.length, 3);
  assert.ok(p.columns.every((c) => c.side === 'south' && Math.abs(c.y - (-8 + 0.25)) < 1e-6));
  assert.equal(p.headers.length, 1);
  const xs = p.columns.map((c) => c.x).sort((a, b) => a - b);
  assert.ok(xs[1] - xs[0] <= 8 + 1e-9 && xs[0] > 0 && xs.at(-1) < 16);
  assert.ok(p.lumber.some((l) => l.size === '6x6'));
  assert.equal(planDeck(deck({ columns: { on: false } })).columns.length, 0);
  assert.equal(planDeck(deck({ ledger: 'none', columns: { on: true, top: 7.5 } })).headers.length, 4, 'a freestanding porch has columns on every edge');
  assert.ok(planDeck(deck({ columns: { on: true, top: 4, spacing: 12 } })).problems.some((x) => /too low to walk under/.test(x)));
  assert.ok(planDeck(deck({ columns: { on: true, top: 7.5, spacing: 12 } })).notes.some((x) => /more than 10 ft apart/.test(x)));
});
test('a porch roof over a deck in the document: the roof meets the wall, the columns show in plan and 3D', () => {
  const app = createApp({ catalog });
  app.newRoom(30, 20);
  app.updateLevel(app.levels[0].id, { height: 9 });
  const did = app.addArch('decks', { kind: 'porch', rect: { x0: 7, y0: -8, x1: 23, y1: 0 }, ledger: 'north', groundDrop: 2, top: 0 }),
    dk = app.view.arch.decks[0].deck,
    spec = porchRoofSpec(dk, 9, { pitch: 2 });
  const rid = app.addArch('roofs', {
    levelId: app.levels[0].id,
    polygon: spec.polygon,
    type: 'shed',
    pitch: spec.pitch,
    overhang: 12,
    rakeOverhang: spec.rake,
    plateHeight: spec.columnTop,
    shedLow: spec.shedLow,
    trim: { fascia: true },
  });
  app.updateArch('decks', did, { columns: { on: true, top: spec.columnTop } });
  const roof = app.view.arch.roofs.find((r) => r.roof.id === rid);
  assert.ok(roof.ok, roof.problems.join());
  const zs = roof.faces.flatMap((f) => f.poly3.map((q) => q.z));
  assert.ok(Math.abs(Math.max(...zs) - 8.75) < 0.05, `the roof meets the wall at ${Math.max(...zs)}`);
  assert.ok(Math.min(...zs) < spec.columnTop, 'and drops to the eave over the columns');
  const p = app.view.arch.decks[0];
  assert.equal(p.columns.length, 3);
  const kinds = buildArchNodes(app.view.arch, { levels: app.levels }).map((n) => n.extras?.kind);
  assert.ok(kinds.includes('deck-columns') && kinds.includes('roof'));
  assert.match(archLayers(app.view, { show: { decks: true }, S: (q) => ({ x: q.x * 10, y: -q.y * 10 }), scale: 10 }).join(''), /class="deck-column"/);
  assert.equal(app.exportGlb().warnings.length, 0);
  const re = createApp({ catalog });
  re.load(JSON.parse(JSON.stringify(app.save())));
  assert.equal(re.view.arch.decks[0].columns.length, 3);
});
