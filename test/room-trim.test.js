import test from 'node:test'; import assert from 'node:assert/strict';
import { buildRoomTrim, normalizeTrim, TRIM_SETTINGS } from '../src/cabinets/roomTrim.js';

// a run along +x from (ox, oy) feet; v points to +y. walls: which ends are against a wall.
const runA = (items, { L = 120, start = 'inside', end = 'inside', id = 'a' } = {}) => ({ id, lengthIn: L, items, link: { origin: { x: 0, y: 0 }, dir: { x: 1, y: 0 }, startWall: start ? 0 : undefined, endWall: end ? L : undefined, startKind: start || undefined, endKind: end || undefined } });
// a run up +y from (10, 0): v points to -x. Its start is A's end corner.
const runB = (items, { L = 96, end = 'inside', id = 'b' } = {}) => ({ id, lengthIn: L, items, link: { origin: { x: 10, y: 0 }, dir: { x: 0, y: 1 }, startWall: 0, endWall: end ? L : undefined, startKind: 'inside', endKind: end || undefined } });
const base = (id, u, width, depth = 24) => ({ id, type: 'base', sku: 'B', u, width, bottom: 0, top: 34.5, depth });
const wall = (id, u, width, top = 84) => ({ id, type: 'wall', sku: 'W', u, width, bottom: 54, top, depth: 12 });
const on = { on: true, crown: { on: true } };

test('bases wall to wall: one toe kick board, no end panels', () => {
  const t = buildRoomTrim([runA([base('1', 0, 60), base('2', 60, 60)])], on);
  assert.equal(t.toeKick.boards.length, 1);
  assert.equal(t.toeKick.boards[0].lengthIn, 120);
  assert.equal(t.endPanels.length, 0);
  assert.equal(t.totals.toeKickIn, 120);
  assert.equal(Math.round(t.totals.toeKickOrderIn), 132);
});

test('an open end gets an end panel the size of the cabinet side', () => {
  const t = buildRoomTrim([runA([base('1', 0, 36), base('2', 36, 36)])], on);
  assert.equal(t.endPanels.length, 1);
  const p = t.endPanels[0];
  assert.deepEqual([p.itemId, p.side, p.lengthIn, p.widthIn, p.thickness], ['2', 'end', 34.5, 24, 0.75]);
  assert.equal(p.areaSqFt, 34.5 * 24 / 144);
  assert.equal(t.toeKick.boards[0].end, 'open');
  assert.equal(t.toeKick.boards[0].start, 'closed');
  assert.equal(t.toeKick.returns.length, 0);           // the panel finishes the end, so no return
});

test('panels off: the open end gets a return on the toe kick instead', () => {
  const t = buildRoomTrim([runA([base('1', 0, 36)])], { on: true, endPanels: { on: false } });
  assert.equal(t.endPanels.length, 0);
  assert.deepEqual(t.toeKick.returns.map((r) => [r.itemId, r.lengthIn]), [['1', 3]]);
  assert.equal(t.totals.toeKickIn, 36 + 3);
});

test('a gap splits the toe kick and opens both sides', () => {
  const t = buildRoomTrim([runA([base('1', 0, 36), base('2', 48, 36)])], on);
  assert.equal(t.toeKick.boards.length, 2);
  assert.equal(t.endPanels.length, 3);                  // right side of 1, both sides of 2 (the left of 1 is on the wall; 2 stops short of the far wall)
  assert.deepEqual(t.endPanels.map((p) => `${p.itemId}${p.side}`).sort(), ['1end', '2end', '2start']);
});

test('a free-standing end at an outside corner is open', () => {
  const t = buildRoomTrim([runA([base('1', 0, 36)], { start: 'outside' })], on);
  assert.equal(t.endPanels.length, 2);
});

test('a tall cabinet beside bases shares one toe kick; its side above the bases is closed by them only up to their depth', () => {
  const tall = { id: 't', type: 'tall', sku: 'T', u: 36, width: 24, bottom: 0, top: 84, depth: 27 };
  const t = buildRoomTrim([runA([base('1', 0, 36), tall], { L: 60 })], on);
  // the tall cabinet is 3 in deeper than the base: its left side shows 3 in, so it gets a 3 in wide panel, 84 tall
  const p = t.endPanels.find((q) => q.itemId === 't' && q.side === 'start');
  assert.equal(p.widthIn, 3); assert.equal(p.lengthIn, 84);
  assert.equal(t.toeKick.boards.length, 2);             // the faces are on different lines
});

test('inside corner, first wall runs through: the second wall closes its side and both boards mitre', () => {
  const A = runA([base('a1', 0, 36), base('a2', 36, 36), base('a3', 72, 48)]);
  const B = runB([base('b1', 24, 36), base('b2', 60, 36)]);
  const t = buildRoomTrim([A, B], on);
  const a = t.toeKick.boards.find((b) => b.runId === 'a'), b = t.toeKick.boards.find((q) => q.runId === 'b');
  assert.equal(a.lengthIn, 96);                         // 120 less the 24 in the next wall's cabinets cover
  assert.equal(a.end, 'mitre');
  assert.equal(b.lengthIn, 72);
  assert.equal(b.start, 'mitre');
  assert.equal(t.endPanels.length, 0);
});

test('inside corner, second wall runs through: same lengths, same mitres', () => {
  const A = runA([base('a1', 0, 48), base('a2', 48, 48)]);                     // stops at 96, the corner square belongs to wall b
  const B = runB([base('b1', 0, 48), base('b2', 48, 48)]);
  const t = buildRoomTrim([A, B], on);
  const a = t.toeKick.boards.find((q) => q.runId === 'a'), b = t.toeKick.boards.find((q) => q.runId === 'b');
  assert.equal(a.lengthIn, 96); assert.equal(a.end, 'mitre');
  assert.equal(b.lengthIn, 72); assert.equal(b.start, 'mitre');                  // 96 less the 24 in the first wall's cabinets cover
  assert.equal(t.endPanels.length, 0);
});

test('a corner cabinet with a diagonal front gets one diagonal board', () => {
  const diag = { id: 'd', type: 'corner', sku: 'D', u: 84, width: 36, bottom: 0, top: 34.5, depth: 36, corner: { kind: 'diagonal', arm: 24 } };
  const A = runA([base('1', 0, 84), diag]);
  const t = buildRoomTrim([A], on);
  const d = t.toeKick.boards.find((b) => b.kind === 'diagonal');
  assert.ok(d);
  assert.ok(Math.abs(d.lengthIn - Math.hypot(12, 12)) < 1e-9);
});

test('crown: front length plus a return at each open end, with waste', () => {
  const t = buildRoomTrim([runA([wall('w1', 0, 30), wall('w2', 30, 30)], { L: 120 })], on);
  const [c] = t.crown.boards;
  assert.equal(c.lengthIn, 60);
  assert.equal(c.returns, 1);                           // closed at the wall, open at u = 60
  assert.equal(t.totals.crownIn, 62.75);
  assert.ok(Math.abs(t.totals.crownOrderIn - 62.75 * 1.1) < 1e-9);
});

test('crown is only built when switched on; wall cabinets never get a toe kick', () => {
  const off = buildRoomTrim([runA([wall('w1', 0, 30)])], { on: true });
  assert.equal(off.crown.boards.length, 0);
  assert.equal(off.toeKick.boards.length, 0);
});

test('crown steps: the taller run ends with a return where it overlooks the shorter one', () => {
  const t = buildRoomTrim([runA([wall('w1', 0, 30, 84), wall('w2', 30, 30, 72)])], on);
  assert.equal(t.crown.boards.length, 2);
  const [hi, lo] = t.crown.boards;
  assert.equal(hi.top, 84); assert.equal(hi.returns, 1);
  assert.equal(lo.top, 72); assert.equal(lo.returns, 1);                          // open at u = 60 only
});

test('crown against a tall cabinet butts it, no return there', () => {
  const tall = { id: 't', type: 'tall', sku: 'T', u: 60, width: 24, bottom: 0, top: 84, depth: 24 };
  const t = buildRoomTrim([runA([wall('w1', 0, 30), wall('w2', 30, 30), tall])], on);
  const [c] = t.crown.boards;
  assert.equal(c.returns, 0);
});

test('wall cabinets on two walls: crown boards meet in a mitre at the inside corner', () => {
  const A = runA([wall('w1', 60, 60)]);                 // reaches the corner
  const B = runB([wall('w2', 12, 36)]);                 // starts where A's depth ends
  const t = buildRoomTrim([A, B], on);
  const a = t.crown.boards.find((c) => c.runId === 'a'), b = t.crown.boards.find((c) => c.runId === 'b');
  assert.equal(a.lengthIn, 48);                         // 60 less the 12 in the other wall's cabinets cover
  assert.equal(a.end, 'mitre'); assert.equal(b.start, 'mitre');
  assert.equal(t.totals.crownMitres, 2);
});

test('crown that would reach the ceiling is reported', () => {
  const t = buildRoomTrim([runA([wall('w1', 0, 30, 84)])], on, { ceilings: new Map([['a', 96]]) });
  assert.equal(t.problems.length, 0);
  const t2 = buildRoomTrim([runA([wall('w1', 0, 30, 84)])], on, { ceilings: new Map([['a', 85]]) });
  assert.match(t2.problems[0], /Wall 1: crown .* ceiling/);
});

test('prices are integer cents on the order length and the panel area', () => {
  const t = buildRoomTrim([runA([base('1', 0, 36), wall('w', 0, 60)])], { on: true, crown: { on: true, pricePerFootCents: 400 }, toeKick: { pricePerFootCents: 250 }, endPanels: { pricePerSqFtCents: 1000 } });
  assert.equal(t.totals.toeKickCents, Math.round(36 * 1.1 / 12 * 250));
  assert.equal(t.totals.crownCents, Math.round((60 + 2.75) * 1.1 / 12 * 400));
  assert.equal(t.totals.endPanelCents, Math.round((34.5 * 24 / 144) * 1000) + Math.round((30 * 12 / 144) * 1000));
  assert.equal(t.totals.cents, t.totals.toeKickCents + t.totals.crownCents + t.totals.endPanelCents);
  for (const v of Object.values(t.totals)) assert.ok(Number.isFinite(v));
  assert.ok(Number.isSafeInteger(t.totals.cents));
});

test('plan polygons are in feet, in the run frame', () => {
  const t = buildRoomTrim([runA([base('1', 0, 36)])], on);
  const xs = t.endPanels[0].polygon.map((p) => p.x), ys = t.endPanels[0].polygon.map((p) => p.y);
  assert.ok(Math.abs(Math.min(...xs) - 3) < 1e-9 && Math.abs(Math.max(...xs) - (3 + 0.75 / 12)) < 1e-9);
  assert.ok(Math.abs(Math.min(...ys)) < 1e-9 && Math.abs(Math.max(...ys) - 2) < 1e-9);
});

test('settings are checked and merged', () => {
  assert.equal(normalizeTrim().on, false);
  assert.equal(normalizeTrim({ crown: { on: true } }).toeKick.setback, TRIM_SETTINGS.toeKick.setback);
  assert.throws(() => normalizeTrim({ crown: { height: 0 } }), /Crown height/);
  assert.throws(() => normalizeTrim({ toeKick: { waste: 0.9 } }), /waste factor/);
  assert.throws(() => normalizeTrim({ endPanels: { pricePerSqFtCents: 1.5 } }), /integer cents/);
  assert.throws(() => normalizeTrim({ toeKick: { setback: -1 } }), /Toe kick setback/);
});

test('no cabinets, no trim', () => {
  const t = buildRoomTrim([runA([])], on);
  assert.equal(t.totals.cents, 0); assert.equal(t.toeKick.boards.length + t.endPanels.length + t.crown.boards.length, 0);
});
