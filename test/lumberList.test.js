import test from 'node:test';
import assert from 'node:assert/strict';
import { optimiseCuts, collectCuts, boardFeet, lumberList, lumberCsv, normalizeLumberSettings } from '../src/arch/lumberList.js';

test('board feet from nominal sizes', () => {
  assert.equal(boardFeet('2x4', 8), 5.33);
  assert.equal(boardFeet('2x10', 12, 2), 40);
  assert.equal(boardFeet('5/4x6', 12), 7.5);
  assert.equal(boardFeet('LVL', 12), 0);
});

test('offcuts feed shorter cuts: four 6 ft cuts fit on two 12 ft boards, not four 8 ft boards', () => {
  const r = optimiseCuts(Array.from({ length: 4 }, () => ({ size: '2x8', lengthIn: 70 })));
  const g = r.groups[0];
  // 70 + 1/8 + 70 = 140.125 in: a 12 ft (144 in) board holds two
  assert.deepEqual(
    g.rows.map((x) => [x.stock, x.count]),
    [[12, 2]],
  );
  assert.equal(g.feet, 24);
  assert.equal(g.naiveFeet, 32);
  assert.equal(r.totals.savedPct, 25);
});

test('a board is bought at the shortest stock that holds its cuts, and long cuts are split', () => {
  const r = optimiseCuts([
    { size: '2x6', lengthIn: 100 },
    { size: '2x6', lengthIn: 30 },
    { size: '2x6', lengthIn: 300 },
  ]);
  const g = r.groups[0];
  // 300 in is longer than the longest stock (20 ft, 240 in), so it is split into two 150 in pieces
  assert.match(r.notes.join(' '), /cut in 2 pieces/);
  // every cut is on a board, and every board is long enough for its cuts and the kerfs between them
  const cutIn = g.boards.flatMap((b) => b.cuts).reduce((a, x) => a + x, 0);
  assert.equal(cutIn, 430);
  for (const b of g.boards) assert.ok(b.stock * 12 >= b.cuts.reduce((a, x) => a + x, 0) + (b.cuts.length - 1) * 0.125 - 1e-6);
  assert.ok(g.feet <= g.naiveFeet);
});

test('studs matching a precut length are bought precut', () => {
  const r = optimiseCuts([
    { size: '2x4', lengthIn: 92.625, precut: true },
    { size: '2x4', lengthIn: 92.625, precut: true },
    { size: '2x4', lengthIn: 40 },
  ]);
  const g = r.groups[0];
  assert.deepEqual(
    g.rows.map((x) => [x.label, x.count]),
    [
      ['precut 92.625 in', 2],
      ['8 ft', 1],
    ],
  );
  // with precut off, they are packed like any cut
  const off = optimiseCuts(
    [
      { size: '2x4', lengthIn: 92.625, precut: true },
      { size: '2x4', lengthIn: 40 },
    ],
    { precut: false },
  );
  assert.deepEqual(
    off.groups[0].rows.map((x) => [x.label, x.count]),
    [['12 ft', 1]],
  );
});

test('settings are normalized and change the packing', () => {
  assert.deepEqual(normalizeLumberSettings({}), { stock: [8, 10, 12, 14, 16, 18, 20], kerfIn: 0.125, longest: 16, precut: true });
  assert.deepEqual(normalizeLumberSettings({ stock: [12, 8, 'x', 8], kerfIn: 0, longest: 12 }).stock, [8, 12]);
  // with no kerf, two 72 in cuts fill a 12 ft board exactly
  assert.equal(
    optimiseCuts(
      [
        { size: '2x4', lengthIn: 72 },
        { size: '2x4', lengthIn: 72 },
      ],
      { kerfIn: 0 },
    ).groups[0].rows[0].stock,
    12,
  );
  assert.equal(
    optimiseCuts([
      { size: '2x4', lengthIn: 72 },
      { size: '2x4', lengthIn: 72 },
    ]).groups[0].rows[0].stock,
    14,
  );
});

test('cuts are collected from walls, floors, decks and rafter roofs, not truss roofs', () => {
  const arch = {
    wallFraming: {
      walls: [
        {
          pieces: [
            { kind: 'stud', size: '2x4', u0: 0, u1: 1.5, z0: 1.5, z1: 94.125 },
            { kind: 'bottomPlate', size: '2x4', u0: 0, u1: 120, z0: 0, z1: 1.5 },
          ],
        },
      ],
    },
    floors: [{ floor: { mode: 'floor' }, pieces: [{ kind: 'joist', size: '2x10', length: 12 }] }],
    decks: [{ pieces: [{ kind: 'joist', size: '2x8', length: 10 }] }],
    roofs: [
      { roof: { rafterSize: '2x8' }, trusses: null, rafters: [{ length: 14 }] },
      { roof: { rafterSize: '2x6' }, trusses: { count: 10 }, rafters: [{ length: 14 }] },
    ],
  };
  const cuts = collectCuts(arch);
  assert.deepEqual(
    cuts.map((c) => [c.source, c.size, c.lengthIn, !!c.precut]),
    [
      ['Walls', '2x4', 92.63, true],
      ['Walls', '2x4', 120, false],
      ['Floors', '2x10', 144, false],
      ['Decks', '2x8', 120, false],
      ['Roofs', '2x8', 168, false],
    ],
  );
  const list = lumberList(arch);
  assert.deepEqual(list.sources, ['Walls', 'Floors', 'Decks', 'Roofs']);
  assert.match(lumberCsv(list), /^size,stock,count,board_feet\n/);
  assert.match(lumberCsv(list), /2x10,12 ft,1,20/);
  assert.equal(lumberList({}), null);
});
