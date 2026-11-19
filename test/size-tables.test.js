// Size tables you enter yourself: a project can switch from the built-in placeholder numbers to its own span and header tables, with a named source; the checks use them and say so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { normalizeSizeTables, resolveSizeTables, sizeTableProblems } from '../src/arch/sizeTables.js';
import { DEFAULT_SPAN_TABLE } from '../src/arch/joists.js';
import { HEADER_TABLE } from '../src/arch/wallFraming.js';
import { planDeck } from '../src/arch/decks.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const mine = {
  mode: 'mine',
  source: 'Engineer letter 2026-11-01',
  floor: { '2x8': 14, '2x10': 17 },
  ceiling: { '2x6': 11 },
  headers: [
    { span: 48, size: '2x8' },
    { span: 96, size: '2x12' },
  ],
};

test('placeholder mode is the built-in numbers, mine is what was typed, bad entries are dropped', () => {
  assert.equal(resolveSizeTables({}).spanTable, DEFAULT_SPAN_TABLE);
  assert.equal(resolveSizeTables({}).headerTable, HEADER_TABLE);
  assert.equal(resolveSizeTables({}).label, 'placeholder table');
  assert.deepEqual(sizeTableProblems({}), []);
  const r = resolveSizeTables(mine);
  assert.equal(r.mine, true);
  assert.deepEqual(r.spanTable.floor, { '2x8': 14, '2x10': 17 });
  assert.equal(r.label, 'your table (Engineer letter 2026-11-01)');
  assert.deepEqual(sizeTableProblems(mine), []);
  const n = normalizeSizeTables({
    mode: 'mine',
    floor: { '2x8': 'x', '2x10': -3, '2x12': '18.5', '4x4': 9 },
    headers: [
      { span: 60, size: '2x4' },
      { span: '72', size: '2x10' },
      { span: 36, size: '2x6' },
    ],
  });
  assert.deepEqual(n.floor, { '2x12': 18.5 });
  assert.deepEqual(n.headers, [
    { span: 36, size: '2x6' },
    { span: 72, size: '2x10' },
  ]);
  assert.equal(sizeTableProblems({ mode: 'mine' }).length, 3, 'no source, no spans, no headers');
});
test('a joist layout is checked against your table, and says which table', () => {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  const room = app.view.rooms[0];
  const lay = () => app.view.arch.floors[0];
  app.addArch('floors', { levelId: room.levelId, rect: { x0: 0, y0: 0, x1: 20, y1: 13 }, mode: 'floor', size: '2x8', spacing: 16 });
  assert.ok(lay().problems.some((p) => /placeholder|this table/.test(p)) || lay().notes.some((n) => /placeholder/.test(n)), lay().notes.join('|'));
  app.setSizeTables({ ...mine, floor: { '2x8': 14 } });
  assert.ok(
    lay().notes.some((n) => /Span limits come from your table \(Engineer letter/.test(n)),
    lay().notes.join('|'),
  );
  assert.equal(lay().maxSpan, 14);
  app.updateArch('floors', lay().floor.id, { size: '2x10' });
  assert.ok(
    lay().problems.some((p) => /has no entry for a 2x10 floor joist/.test(p)),
    lay().problems.join('|'),
  );
  app.setSizeTables({ mode: 'placeholder' });
  assert.equal(lay().maxSpan, 15, 'back to the placeholder 2x10 at 16 in');
});
test('headers use your table: a window the placeholder sizes 2x6 is sized by yours', () => {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  app.setWallFraming({ on: true });
  const w = Object.values(app.view.project.walls)[0];
  app.addOpening(w.id, 'window', 4, 3, 4, 3);
  const header = () => app.view.arch.wallFraming.walls.flatMap((x) => x.pieces ?? []).find((p) => p.kind === 'header')?.size;
  assert.equal(header(), '2x6');
  app.setSizeTables({ ...mine, headers: [{ span: 48, size: '2x8' }] });
  assert.equal(header(), '2x8');
  app.addOpening(w.id, 'door', 10, 9, 6.67, 0);
  assert.ok(
    app.view.arch.problems.some((p) => /needs a beam sized by an engineer/.test(p)),
    'wider than your widest header',
  );
});
test('an incomplete table is a check; a deck uses your joist table; it is saved with the project', () => {
  const app = createApp({ catalog });
  app.newRoom(10, 10);
  app.setSizeTables({ mode: 'mine' });
  assert.ok(app.view.arch.problems.filter((p) => /^Size tables:/.test(p)).length === 3);
  const d = (st) => planDeck({ rect: { x0: 0, y0: -12, x1: 14, y1: 0 }, ledger: 'north', groundDrop: 3, joistSize: '2x8' }, st);
  assert.ok(!d({}).problems.some((p) => /span/.test(p)) === d({}).totals.spanOfJoists <= 12.01);
  assert.ok(d({ spanTable: { floor: { '2x8': 6 }, ceiling: {} } }).problems.some((p) => /from the size tables in this project/.test(p)));
  app.setSizeTables(mine);
  const re = createApp({ catalog });
  re.load(JSON.parse(JSON.stringify(app.save())));
  assert.equal(re.view.arch.tables.settings.source, 'Engineer letter 2026-11-01');
  assert.equal(re.view.arch.tables.mine, true);
  app.undo();
  assert.equal(app.view.arch.tables.settings.mode, 'mine');
  app.undo();
  assert.equal(app.view.arch.tables.settings.mode, 'placeholder');
});
