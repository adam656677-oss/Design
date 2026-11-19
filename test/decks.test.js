import test from 'node:test';
import assert from 'node:assert/strict';
import { planDeck, normalizeDeck } from '../src/arch/decks.js';

const base = { rect: { x0: 0, y0: 0, x1: 16, y1: 12 }, ledger: 'south', groundDrop: 3, joistSize: '2x8' };
const count = (r, k) => r.pieces.filter((p) => p.kind === k).length;

test('a 16 by 12 ft deck with the ledger on the south side: joists at 16 in run north, a ledger, a rim and a beam', () => {
  const r = planDeck(base);
  assert.equal(r.alongY, true);
  assert.equal(count(r, 'ledger'), 1);
  assert.equal(count(r, 'rim'), 1);
  assert.equal(count(r, 'beam'), 1);
  assert.equal(r.totals.joists, 13, '0, 16, ... 176 in across 192 in, then the last one at the edge');
  assert.equal(count(r, 'joist'), 13);
  const j = r.pieces.find((p) => p.kind === 'joist');
  assert.equal(j.from.y, 0);
  assert.ok(Math.abs(j.to.y - 12) < 1e-9, 'joists reach the outer edge: the beam is under them with a cantilever');
  assert.ok(Math.abs(r.totals.cantilever - 1.5) < 1e-9);
  assert.ok(Math.abs(r.totals.spanOfJoists - 10.5) < 1e-9);
});
test('the beam stands on posts at the post spacing, and the post height is the drop less the framing', () => {
  const r = planDeck(base);
  assert.equal(r.totals.posts, 3, '16 ft at 8 ft spacing: 3 posts');
  // 3 ft drop less 7.25 in joist, 9.25 in beam, 1 in board
  assert.ok(Math.abs(r.totals.postHeight - (3 - (7.25 + 9.25 + 1) / 12)) < 1e-3);
  assert.ok(r.posts.every((p) => p.y > 0 && p.y < 12 && p.x >= 0 && p.x <= 16));
});
test('the ledger side decides the way the joists run, and a freestanding deck has two beams', () => {
  const east = planDeck({ ...base, ledger: 'east' });
  assert.equal(east.alongY, false);
  assert.ok(Math.abs(east.pieces.find((p) => p.kind === 'joist').to.x - east.pieces.find((p) => p.kind === 'joist').from.x) > 5);
  const north = planDeck({ ...base, ledger: 'north' });
  const j = north.pieces.find((p) => p.kind === 'joist');
  assert.equal(j.from.y, 12);
  assert.ok(j.to.y < 12);
  const free = planDeck({ ...base, ledger: 'none' });
  assert.equal(count(free, 'beam'), 2);
  assert.equal(count(free, 'ledger'), 0);
  assert.equal(free.totals.ledgerBolts, 0);
});
test('decking boards: 5 1/2 in boards with a 1/8 in gap across 12 ft, and the railing skips the ledger side', () => {
  const r = planDeck(base);
  assert.equal(r.totals.boards, Math.ceil(12 / ((5.5 + 0.125) / 12)));
  assert.ok(r.totals.boardFeet > 16 * r.totals.boards);
  assert.deepEqual(r.railLines.map((l) => l.side).sort(), ['east', 'north', 'west']);
  assert.ok(Math.abs(r.totals.railFeet - (12 + 16 + 12)) < 1e-9);
  assert.equal(planDeck({ ...base, railing: { on: false } }).railLines.length, 0);
  assert.ok(r.totals.balusters >= Math.ceil((40 * 12) / (3.75 + 1.5)));
});
test('the lumber list adds up, with the beam doubled and the posts in 6x6', () => {
  const r = planDeck(base),
    l = (size) => r.lumber.filter((x) => x.size === size).reduce((a, x) => a + x.count, 0);
  assert.equal(l('2x10'), 2);
  assert.ok(l('2x10') >= 2);
  assert.equal(l('6x6'), 3);
  assert.ok(l('2x8') >= 15);
  assert.ok(r.totals.boardFeetLumber > 200);
  assert.ok(r.totals.footingYards > 0.2 && r.totals.footingYards < 1);
  assert.equal(
    planDeck({ ...base, postSize: '4x4' }).lumber.some((x) => x.size === '4x4'),
    true,
  );
});
test('checks: a span too long for the joist, a high deck with no railing, a short rail, wide baluster gaps', () => {
  assert.match(planDeck({ ...base, rect: { x0: 0, y0: 0, x1: 16, y1: 20 } }).problems.join(), /joists span/);
  assert.equal(planDeck({ ...base, joistSize: '2x12', rect: { x0: 0, y0: 0, x1: 16, y1: 14 } }).problems.length, 0);
  assert.match(planDeck({ ...base, railing: { on: false }, groundDrop: 4 }).problems.join(), /guard is needed/);
  assert.equal(planDeck({ ...base, railing: { on: false }, groundDrop: 2 }).problems.length, 0, 'a low deck needs no guard');
  assert.match(planDeck({ ...base, railing: { height: 32 }, groundDrop: 4 }).problems.join(), /36 in is the usual minimum/);
  assert.match(planDeck({ ...base, railing: { balusterGap: 6 } }).problems.join(), /4 in sphere/);
});
test('no rectangle or a tiny one is refused plainly; settings are cleaned; a porch says it needs a roof', () => {
  assert.match(planDeck({}).problems[0], /needs a rectangle/);
  assert.match(planDeck({ rect: { x0: 0, y0: 0, x1: 2, y1: 8 } }).problems[0], /under 3 ft/);
  assert.equal(normalizeDeck({ ledger: 'up', joistSize: '9x9', kind: 'x' }).ledger, 'south');
  assert.equal(normalizeDeck({ joistSize: '9x9' }).joistSize, '2x8');
  assert.ok(planDeck({ ...base, kind: 'porch' }).notes.some((n) => /roof/.test(n)));
});
