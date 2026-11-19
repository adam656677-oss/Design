import test from 'node:test';
import assert from 'node:assert/strict';
import { buildJoinery } from '../src/cabinets/joinery.js';
// Hand-built cabinets shaped like buildCabinet output (custom.js part names and sizes).
const P = (name, length, width, thickness, o = {}) => ({ name, length, width, thickness, qty: 1, material: 'plywood', grain: 'length', banding: 0, ...o });
const base = (extra = [], hw = {}, construction = 'frameless') => ({
  type: 'base',
  construction,
  width: 24,
  height: 34.5,
  depth: 24,
  hardware: hw,
  warnings: [],
  parts: [
    P('Side', 34.5, 24, 0.75, { qty: 2 }),
    P('Bottom', 22.5, 23.75, 0.75),
    P('Front stretcher', 22.5, 3, 0.75),
    P('Rear stretcher', 22.5, 3, 0.75),
    P('Toe kick', 22.5, 4.5, 0.75),
    P('Back', 22.5, 30, 0.25, { material: 'back', grain: 'none' }),
    ...extra,
  ],
});
const wall = () => ({
  type: 'wall',
  construction: 'frameless',
  width: 24,
  height: 30,
  depth: 12,
  hardware: {},
  warnings: [],
  parts: [P('Side', 30, 12, 0.75, { qty: 2 }), P('Bottom', 22.5, 11.75, 0.75), P('Top', 22.5, 11.75, 0.75), P('Back', 22.5, 30, 0.25)],
});
const ops = (r, part, kind) => r.operations.filter((o) => o.part === part && o.kind === kind);
test('base cabinet bottom dado sits at toe-kick height', () => {
  const d = ops(buildJoinery(base()), 'Side', 'dado');
  assert.equal(d.length, 1);
  assert.equal(d[0].y, 4.5);
  assert.equal(d[0].depth, 0.25);
  assert.equal(d[0].qty, 2);
});
test('wall cabinet gets top and bottom dados', () => {
  const r = buildJoinery(wall());
  const d = ops(r, 'Side', 'dado');
  assert.deepEqual(
    d.map((x) => [x.purpose, x.y]),
    [
      ['bottom', 0.5],
      ['top', 29.25],
    ],
  );
});
test('back rabbet and nail count', () => {
  const r = buildJoinery(base());
  assert.equal(ops(r, 'Side', 'rabbet')[0].depth, 0.375);
  assert.equal(r.fasteners.backFasteners, Math.ceil((2 * (22.5 + 30)) / 6));
});
test('dadoed panels need extra length', () => {
  const a = buildJoinery(wall()).adjustments;
  assert.equal(a.find((x) => x.part === 'Bottom').to, 23);
  assert.equal(a.find((x) => x.part === 'Back').to, 22.5 + 0.75 - 0.125);
});
test('stretchers get pocket screws', () => {
  assert.equal(buildJoinery(base()).fasteners.pocketScrews, 8);
});
test('toe kick screws only on base', () => {
  assert.equal(buildJoinery(base()).fasteners.toeKickScrews, 4);
  assert.equal(buildJoinery(wall()).fasteners.toeKickScrews, 0);
});
test('shelf-pin holes follow 32 mm spacing', () => {
  const r = buildJoinery(base([P('Shelf', 22.375, 22.75, 0.75)]));
  const h = ops(r, 'Side', 'shelf-pin holes')[0];
  assert.equal(h.spacing, 1.26);
  assert.deepEqual(h.columns, [2, 21.75]);
  assert.equal(h.firstY, 8.25);
  assert.equal(h.perColumn, Math.floor((30.75 - 8.25) / (32 / 25.4)) + 1);
  assert.equal(r.fasteners.pinHoles, 4 * h.perColumn);
});
test('no shelves, no pin holes', () => {
  assert.equal(ops(buildJoinery(base()), 'Side', 'shelf-pin holes').length, 0);
});
test('drawer boxes get rabbets and bottom grooves', () => {
  const r = buildJoinery(
    base([P('Drawer 1 side', 21, 4.5, 0.5, { qty: 2 }), P('Drawer 1 front/back', 20, 4.5, 0.5, { qty: 2 }), P('Drawer 1 bottom', 20.5, 21, 0.25)], {
      slidePairs: 1,
    }),
  );
  assert.equal(ops(r, 'Drawer 1 side', 'rabbet')[0].width, 0.5);
  assert.equal(r.operations.filter((o) => o.kind === 'groove').length, 2);
  assert.equal(r.fasteners.slideScrews, 12);
});
test('face-frame brads along stiles', () => {
  const r = buildJoinery(base([P('Stile', 30, 1.5, 0.75, { qty: 2 })], {}, 'face-frame'));
  assert.equal(r.fasteners.frameBrads, 2 * (Math.ceil(30 / 8) + 1));
  assert.equal(buildJoinery(base()).fasteners.frameBrads, 0);
});
test('overrides change results and input is untouched', () => {
  const cab = base();
  const before = JSON.stringify(cab);
  const r = buildJoinery(cab, { dadoDepth: 0.125 });
  assert.equal(ops(r, 'Side', 'dado')[0].depth, 0.125);
  assert.equal(JSON.stringify(cab), before);
});
test('rejects bad input', () => {
  assert.throws(() => buildJoinery(null), /parts list/);
  assert.throws(() => buildJoinery({ parts: [] }), /no Side/);
  assert.throws(() => buildJoinery(base(), { dadoDepth: 0.5 }), /Dado depth/);
  assert.throws(() => buildJoinery(base(), { dadoDepth: 0 }), /Dado depth/);
});
test('short cabinet warns about pin holes', () => {
  const c = wall();
  c.parts[0].length = 6;
  c.parts.push(P('Shelf', 22, 10, 0.75));
  assert.ok(buildJoinery(c).warnings.length > 0);
});
