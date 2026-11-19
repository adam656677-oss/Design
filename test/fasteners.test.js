import test from 'node:test';
import assert from 'node:assert/strict';
import { buildManufacturing, priceFasteners } from '../src/cabinets/manufacturing.js';

const base = { type: 'base', width: 24, doors: 1 };
const fastenerPrices = { backFasteners: 2, pocketScrews: 5, toeKickScrews: 3, slideScrews: 4, frameBrads: 1 };
const prices = { sheets: { plywood: 8000, back: 3000 }, hardware: { hinges: 300, pulls: 500 } };

test('fasteners are priced by count when prices are supplied', () => {
  const r = buildManufacturing(base, { fastenerPrices });
  const f = r.joinery.fasteners;
  assert.ok(f.backFasteners > 0 && f.pocketScrews > 0 && f.toeKickScrews > 0);
  const expected = 2 * f.backFasteners + 5 * f.pocketScrews + 3 * f.toeKickScrews + 4 * f.slideScrews + 1 * f.frameBrads;
  assert.equal(r.fastenerCost.cents, expected);
  assert.equal(
    r.fastenerCost.lines.reduce((s, l) => s + l.totalCents, 0),
    expected,
  );
});
test('without fastener prices nothing is priced and the result is otherwise unchanged', () => {
  const r = buildManufacturing(base, { prices });
  assert.equal(r.fastenerCost, null);
  assert.equal(r.totalCents, null);
  assert.ok(r.cost.cents > 0);
});
test('total cents adds the cabinet cost and the fastener cost', () => {
  const r = buildManufacturing(base, { prices, fastenerPrices });
  assert.equal(r.totalCents, r.cost.cents + r.fastenerCost.cents);
});
test('a missing or invalid price for a counted fastener is an error', () => {
  assert.throws(
    () => buildManufacturing(base, { fastenerPrices: { ...fastenerPrices, backFasteners: undefined } }),
    /Missing fastener price for backFasteners/,
  );
  assert.throws(() => buildManufacturing(base, { fastenerPrices: { ...fastenerPrices, toeKickScrews: -1 } }), /Missing fastener price for toeKickScrews/);
  assert.throws(() => priceFasteners({ backFasteners: 3 }, { backFasteners: 1.5 }), /Missing fastener price/);
});
test('face-frame stretcher pocket screws are not priced twice', () => {
  const { pocketScrews, ...rest } = fastenerPrices;
  const r = buildManufacturing({ ...base, construction: 'face-frame' }, { fastenerPrices: rest });
  assert.ok(r.cabinet.hardware.pocketScrews > 0);
  assert.ok(!r.fastenerCost.lines.some((l) => l.name === 'pocketScrews'));
  assert.ok(r.warnings.some((w) => /not priced/.test(w)));
});
