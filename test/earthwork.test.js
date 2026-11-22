import test from 'node:test';
import assert from 'node:assert/strict';
import { earthworkIn, earthworkReport, normalizeEarthwork } from '../src/site/earthwork.js';

const sq = (x0, y0, s) => [
  { x: x0, y: y0 },
  { x: x0 + s, y: y0 },
  { x: x0 + s, y: y0 + s },
  { x: x0, y: y0 + s },
];

test('cut, fill and topsoil in one area', () => {
  // existing 101, proposed 100, 27 x 27 ft, no topsoil: 729 sq ft x 1 ft = 27 cu yd of cut
  const cut = earthworkIn(
    sq(0, 0, 27),
    () => 101,
    () => 100,
    { strip: false },
  );
  assert.equal(cut.area, 729);
  assert.equal(cut.cutYards, 27);
  assert.equal(cut.fillYards, 0);
  // stripping 6 in first leaves only 6 in to cut, and 13.5 cu yd of topsoil
  const stripped = earthworkIn(
    sq(0, 0, 27),
    () => 101,
    () => 100,
    { stripIn: 6 },
  );
  assert.equal(stripped.cutYards, 13.5);
  assert.equal(stripped.topsoilYards, 13.5);
  // fill
  assert.equal(
    earthworkIn(
      sq(0, 0, 27),
      () => 100,
      () => 101,
      { strip: false },
    ).fillYards,
    27,
  );
  // outside the survey
  assert.equal(
    earthworkIn(
      sq(0, 0, 10),
      () => null,
      () => 100,
    ).unknown,
    100,
  );
});

test('the report: totals from the whole site, the balance and the trucks', () => {
  const s = normalizeEarthwork({});
  assert.deepEqual(s, { stripIn: 6, swell: 1.25, compaction: 0.9, truck: 10 });
  const r = earthworkReport(
    [
      { name: 'Building pad', polygon: sq(0, 0, 27), strip: true },
      { name: 'Whole graded site', polygon: sq(0, 0, 54), strip: false },
    ],
    (x) => (x < 27 ? 101 : 100),
    () => 100,
    {},
  );
  assert.equal(r.rows.length, 2);
  // site: the west half is 1 ft high over 27 x 54 = 1458 sq ft = 54 cu yd of cut, nothing to fill
  assert.equal(r.totals.cutYards, 54);
  assert.equal(r.totals.balance, 54);
  // 54 bank cu yd x 1.25 swell / 10 = 6.75: 7 trucks
  assert.equal(r.totals.trucks, 7);
  // topsoil from the pad row only: 729 sq ft x 6 in = 13.5 cu yd
  assert.equal(r.totals.topsoilYards, 13.5);
  const even = earthworkReport(
    [{ name: 'Whole graded site', polygon: sq(0, 0, 54), strip: false }],
    (x) => (x < 27 ? 101 : 99.1),
    () => 100,
    {},
  );
  assert.match(even.notes.join(' '), /about balance/);
});
