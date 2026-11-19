import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutJoists, maxSpan, recommendSize, normalizeFloor } from '../src/arch/joists.js';
const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) < tol, `${a} is not ${b}`);
const rect = (w, d) => ({ x0: 0, y0: 0, x1: w, y1: d });

test('joists run the short way: 12 x 20 ft at 16 in on centre is 16 joists spanning 12 ft, with a rim joist at each end', () => {
  const r = layoutJoists({ rect: rect(12, 20), size: '2x8', spacing: 16 });
  assert.equal(r.totals.direction, 'x');
  assert.equal(r.totals.joists, 16);
  assert.equal(r.totals.rim, 2);
  near(r.totals.spanOfJoists, 12);
  assert.ok(r.pieces.filter((p) => p.kind === 'joist').every((p) => Math.abs(p.length - 12) < 1e-6));
  assert.equal(r.ok, true, r.problems.join());
  const turned = layoutJoists({ rect: rect(20, 12), size: '2x8' });
  assert.equal(turned.totals.direction, 'y');
  assert.equal(layoutJoists({ rect: rect(12, 20), direction: 'y', size: '2x12' }).totals.direction, 'y');
});
test('the lumber list rounds to even stock lengths and counts board feet', () => {
  const r = layoutJoists({ rect: rect(12, 20), size: '2x8' });
  const j = r.lumber.find((e) => e.size === '2x8' && e.stock === 12);
  assert.ok(j);
  assert.equal(j.count, 16);
  near(j.boardFeet, ((2 * 8) / 12) * 12 * 16);
  const long = r.lumber.find((e) => e.stock === 20);
  assert.ok(long, 'the 20 ft rim joists');
  assert.equal(long.count, 2);
});
test('the span check: a 13 ft span is too long for a 2x8 here and the message recommends a 2x10', () => {
  const r = layoutJoists({ rect: rect(13, 20), size: '2x8' });
  assert.equal(r.ok, false);
  assert.match(r.problems[0], /Use 2x10/);
  assert.equal(r.recommended, '2x10');
  assert.equal(layoutJoists({ rect: rect(13, 20), size: '2x10' }).ok, true);
});
test('spacing changes the span a size can do; ceilings span further than floors', () => {
  assert.ok(maxSpan('2x8', 'floor', 12) > maxSpan('2x8', 'floor', 16));
  assert.ok(maxSpan('2x8', 'floor', 24) < maxSpan('2x8', 'floor', 16));
  assert.ok(maxSpan('2x8', 'ceiling', 16) > maxSpan('2x8', 'floor', 16));
  assert.equal(recommendSize(40, 'floor', 16), null);
});
test('a beam splits the span: two 7 ft spans in a 14 ft floor, and mid-span blocking appears only over 8 ft', () => {
  const r = layoutJoists({ rect: rect(14, 20), size: '2x8', beams: [7] });
  assert.deepEqual(r.spans, [7, 7]);
  assert.equal(r.ok, true);
  assert.equal(r.totals.blocking, 0);
  assert.ok(r.notes.some((n) => /1 beam/.test(n)));
  assert.equal(
    layoutJoists({ rect: rect(12, 20), size: '2x8' }).totals.blocking,
    15,
    'a 12 ft span gets a row of blocking in each of the 15 bays between the 16 joists',
  );
});
test('an opening cuts the joists it crosses and gets double headers and trimmers', () => {
  const full = layoutJoists({ rect: rect(12, 20), size: '2x8' });
  const r = layoutJoists({ rect: rect(12, 20), size: '2x8', openings: [{ x0: 4, y0: 6, x1: 9, y1: 9.5 }] });
  assert.equal(r.totals.headers, 4);
  assert.equal(r.totals.trimmers, 2);
  assert.ok(r.totals.joists > full.totals.joists, 'cut joists leave tails on both sides');
  const cut = r.pieces.filter((p) => p.kind === 'joist' && p.length < 11.9);
  assert.ok(cut.length >= 4);
  assert.ok(
    cut.every((p) => p.length < 4.5),
    'each tail stops short of the opening',
  );
});
test('bad input is reported, not thrown', () => {
  assert.equal(layoutJoists({}).ok, false);
  assert.equal(layoutJoists({ rect: rect(0.2, 5) }).ok, false);
  assert.equal(normalizeFloor({ size: '4x4', mode: 'attic', spacing: 'x' }).size, '2x10');
});
test('the placeholder table is declared as such', () => assert.ok(layoutJoists({ rect: rect(12, 20) }).notes.some((n) => /placeholder/.test(n))));
