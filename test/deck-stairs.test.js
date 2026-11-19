// Stairs down from a deck: riser count and height from the drop, treads, stringers, the landing, the railing opening, the checks, the plan and the 3D model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { planDeck, normalizeDeck } from '../src/arch/decks.js';
import { buildArchNodes } from '../src/arch/archMesh.js';
import { archLayers } from '../app/archPlan.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const deck = (extra = {}, st = {}) =>
  planDeck({ rect: { x0: 0, y0: -12, x1: 16, y1: 0 }, ledger: 'north', groundDrop: 3.5, stairs: { on: true, side: 'south', ...st }, ...extra });

test('42 in of drop is six risers of 7 in with five treads, the run and stringer length follow', () => {
  const s = deck().stairs;
  assert.equal(s.risers, 6);
  assert.equal(s.riser, 7);
  assert.equal(s.treads, 5);
  assert.equal(s.run, 52.5);
  assert.ok(Math.abs(s.stringerLength - Math.hypot(52.5, 42) / 12) < 1e-3);
  assert.equal(s.stringers, 4, '36 in wide: stringers at most 16 in apart');
  assert.equal(deck({}, { width: 60 }).stairs.stringers, 5);
  assert.deepEqual(s.rect, { x0: 6.5, x1: 9.5, y0: -12 - 52.5 / 12, y1: -12 }, 'centred on the side, running out from the deck edge');
  assert.equal(s.landing.y1, s.rect.y0);
  assert.equal(deck({ groundDrop: 8 }).stairs.risers, 13);
  assert.ok(deck({ groundDrop: 8 }).stairs.riser <= 7.75);
});
test('every riser is the same and never over the maximum, for any drop', () => {
  for (const drop of [0.5, 1, 2.2, 3.5, 4.4, 6.1, 9]) {
    const s = deck({ groundDrop: drop }).stairs;
    if (!s) continue;
    assert.ok(s.riser <= 7.75 + 1e-9, `${drop}`);
    assert.ok(Math.abs(s.risers * s.riser - drop * 12) < 0.01);
  }
});
test('the stair opens the railing on its side; the lumber list gains stringers and treads', () => {
  const withS = deck(),
    without = deck({ stairs: { on: false } });
  const south = withS.railLines.filter((l) => l.side === 'south');
  assert.equal(south.length, 2);
  assert.ok(Math.abs(south.reduce((a, l) => a + l.length, 0) - (16 - 3)) < 1e-6);
  assert.equal(without.railLines.filter((l) => l.side === 'south').length, 1);
  assert.ok(withS.totals.railFeet < without.totals.railFeet);
  assert.ok(withS.lumber.some((l) => l.size === '2x12' && l.count === 4) && withS.lumber.some((l) => l.size === '2x6'));
  assert.ok(!without.lumber.some((l) => l.size === '2x12'));
});
test('checks: no stairs on the ledger side, a drop under 2 in, a narrow stair, a tall deck', () => {
  assert.ok(deck({}, { side: 'north' }).problems.some((p) => /ledger side/.test(p)));
  assert.ok(deck({ groundDrop: 0.1 }).problems.some((p) => /not needed/.test(p)));
  assert.ok(deck({}, { width: 30 }).problems.some((p) => /36 in is the usual minimum/.test(p)));
  assert.ok(deck({}, { tread: 9.5 }).problems.some((p) => /10 in is the usual minimum/.test(p)));
  assert.ok(deck({ groundDrop: 13 }).problems.some((p) => /intermediate landing/.test(p)));
  assert.deepEqual(deck({}, { width: 48 }).problems, []);
  assert.equal(normalizeDeck({ stairs: { on: true, side: 'up', width: 5 } }).stairs.side, 'south');
  assert.equal(normalizeDeck({}).stairs.on, false);
});
test('the stairs sit on every side and stay on the deck edge', () => {
  const r = { x0: 0, y0: 0, x1: 12, y1: 8 };
  for (const [side, ledger, test_] of [
    ['south', 'north', (s) => s.rect.y1 === 0 && s.rect.y0 < 0],
    ['north', 'south', (s) => s.rect.y0 === 8 && s.rect.y1 > 8],
    ['east', 'west', (s) => s.rect.x0 === 12 && s.rect.x1 > 12],
    ['west', 'east', (s) => s.rect.x1 === 0 && s.rect.x0 < 0],
  ]) {
    const s = planDeck({ rect: r, ledger, groundDrop: 3, stairs: { on: true, side } }).stairs;
    assert.ok(test_(s), side + JSON.stringify(s.rect));
  }
});
test('it shows in the plan and in 3D, and survives save and load', () => {
  const app = createApp({ catalog });
  app.newRoom(30, 20);
  const id = app.addArch('decks', { rect: { x0: 5, y0: -12, x1: 21, y1: 0 }, ledger: 'north', groundDrop: 3.5, stairs: { on: true, side: 'south' } });
  const p = app.view.arch.decks.find((x) => x.deck.id === id);
  assert.ok(p.stairs && p.ok, p.problems.join());
  const svg = archLayers(app.view, { show: { decks: true }, S: (q) => ({ x: q.x * 10, y: -q.y * 10 }), scale: 10 }).join('');
  assert.match(svg, /class="deck-stair"/);
  assert.equal((svg.match(/class="deck-tread"/g) ?? []).length, 5);
  assert.match(svg, /class="deck-landing"/);
  const nodes = buildArchNodes(app.view.arch, { levels: app.levels }),
    n = nodes.find((x) => x.extras?.kind === 'deck-stairs');
  assert.ok(n && n.mesh.positions.length > (100 * 3) / 3);
  const zs = [];
  for (let i = 2; i < n.mesh.positions.length; i += 3) zs.push(n.mesh.positions[i]);
  assert.ok(Math.min(...zs) < Math.max(...zs) - 30, 'the flight descends about the drop');
  const re = createApp({ catalog });
  re.load(JSON.parse(JSON.stringify(app.save())));
  assert.equal(re.view.arch.decks[0].stairs.risers, 6);
});
