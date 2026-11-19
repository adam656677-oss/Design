import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { buildArchNodes } from '../src/arch/archMesh.js';
import { exteriorElevation, buildingSection } from '../src/arch/houseViews.js';
import { planView } from '../app/planView.js';
import { buildSheets } from '../app/sheets.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const withDeck = (extra = {}) => {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  const id = app.addArch('decks', { rect: { x0: 2, y0: -12, x1: 18, y1: 0 }, ledger: 'north', groundDrop: 3, ...extra });
  return { app, id };
};

test('a deck is added, planned, changed, undone, saved and its problems reach Checks', () => {
  const { app, id } = withDeck({ name: 'Back deck' });
  assert.equal(app.view.arch.decks.length, 1);
  assert.equal(app.view.arch.decks[0].totals.joists, 13);
  app.updateArch('decks', id, { joistSize: '2x6', rect: { x0: 2, y0: -16, x1: 18, y1: 0 } });
  assert.ok(app.view.warnings.some((w) => /Back deck: The joists span/.test(w)));
  app.undo();
  assert.ok(!app.view.warnings.some((w) => /Back deck/.test(w)));
  const again = createApp({ catalog });
  again.load(app.save());
  assert.equal(again.view.arch.decks[0].deck.name, 'Back deck');
  app.removeArch('decks', id);
  assert.equal(app.view.arch.decks.length, 0);
});
test('the plan draws the deck with joists, posts and railing', () => {
  const { app } = withDeck(),
    svg = planView(app.view).svg,
    n = (re) => (svg.match(re) ?? []).length;
  assert.equal(n(/class="deck"/g), 1);
  assert.ok(n(/class="deck-joist"/g) >= 13);
  assert.equal(n(/class="deck-post"/g), 3);
  assert.equal(n(/class="deck-rail"/g), 3);
});
test('3D: framing, decking and railing boxes at the height of the deck, lifted with the level', () => {
  const { app } = withDeck({ top: 0 }),
    nodes = buildArchNodes(app.view.arch, { levels: app.view.project.levels });
  for (const k of ['deck-framing', 'deck', 'deck-railing'])
    assert.ok(
      nodes.some((x) => x.extras.kind === k),
      k,
    );
  const z = nodes.find((x) => x.extras.kind === 'deck').mesh.positions.filter((_, i) => i % 3 === 2);
  assert.equal(Math.max(...z), 0);
  for (const n of nodes) {
    assert.ok(n.mesh.positions.every(Number.isFinite));
    assert.ok(n.mesh.indices.every((i) => i < n.mesh.positions.length / 3));
  }
  const up = withDeck({ top: 0 });
  up.app.updateLevel(up.app.levels[0].id, { height: 9, floorThickness: 1 });
  const l2 = up.app.addLevel({ name: 'Upper', copyWalls: true });
  up.app.updateArch('decks', up.id, { levelId: l2 });
  const z2 = buildArchNodes(up.app.view.arch, { levels: up.app.view.project.levels })
    .find((x) => x.extras.kind === 'deck')
    .mesh.positions.filter((_, i) => i % 3 === 2);
  assert.ok(Math.abs(Math.max(...z2) - 10 * 12) < 1e-6, 'on the upper level');
});
test('the south elevation shows the fascia, posts and railing; a section through the deck cuts it', () => {
  const { app } = withDeck(),
    e = exteriorElevation(app.view, 'south'),
    k = (x) => e.items.filter((i) => i.kind === x).length;
  assert.equal(k('deck-fascia'), 1);
  assert.equal(k('deck-post'), 3);
  assert.equal(k('deck-rail'), 1);
  assert.ok(Math.abs(e.items.find((i) => i.kind === 'deck-fascia').x1 - e.items.find((i) => i.kind === 'deck-fascia').x0 - 16) < 1e-6);
  const s = buildingSection(app.view, { axis: 'x', at: 10, dir: 1 });
  assert.ok(s.items.some((i) => i.what === 'deck'));
});
test('the sheet lists the deck lumber', () => {
  const { app } = withDeck(),
    p = buildSheets(app.view, { catalog }).find((x) => x.title === 'Decks and porches');
  assert.ok(p);
  assert.match(p.html, /2x8/);
  assert.match(p.html, /placeholder/);
});
