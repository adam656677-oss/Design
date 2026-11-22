import test from 'node:test';
import assert from 'node:assert/strict';
import { priceKey, normalizeCosts, costRows, costReport, priceBookCsv, parsePriceBook } from '../src/arch/costReport.js';

const takeoff = {
  sections: [
    {
      title: 'Roofing',
      rows: [
        { item: 'Roof 1: ridge', qty: 30, unit: 'ft' },
        { item: 'Roof 2: ridge', qty: 10, unit: 'ft' },
        { item: 'Roof 1: rafters (2x8)', qty: 20, unit: 'pieces' },
      ],
    },
    {
      title: 'Wall framing',
      rows: [
        { item: '2x4 x 8 ft', qty: 50, unit: 'pieces' },
        { item: 'Wall sheathing, 4 x 8 sheets', qty: 12, unit: 'sheets' },
      ],
    },
  ],
};

test('price keys drop the object name and keep the unit', () => {
  assert.equal(priceKey('Roof 1: ridge', 'ft'), 'ridge|ft');
  assert.equal(priceKey('D1: Door 36 x 80', 'each'), 'door 36 x 80|each');
  assert.equal(priceKey('2x4 x 8 ft', 'pieces'), '2x4 x 8 ft|pieces');
});

test('without a lumber list the takeoff rows are priced as they are', () => {
  const rows = costRows(takeoff);
  assert.equal(rows.length, 5);
  const r = costReport(rows, { prices: { 'ridge|ft': { price: 4, hours: 0.1 }, '2x4 x 8 ft|pieces': { price: 5 } }, labourRate: 50 });
  const roof = r.sections.find((s) => s.title === 'Roofing');
  // 40 ft of ridge at $4, and 4 hours at $50
  assert.equal(roof.material, 160);
  assert.equal(roof.hours, 4);
  assert.equal(roof.labour, 200);
  assert.equal(r.totals.material, 410);
  assert.equal(r.unpriced, 2);
  assert.match(r.notes.join(' '), /2 lines have no price/);
});

test('with a lumber list the packed lumber replaces the board-for-each-cut rows', () => {
  const lumber = { sources: ['Walls', 'Roofs'], groups: [{ size: '2x4', rows: [{ label: '12 ft', count: 30, boardFeet: 240 }] }] };
  const rows = costRows(takeoff, lumber);
  assert.deepEqual(
    rows.map((r) => r.item),
    ['Roof 1: ridge', 'Roof 2: ridge', 'Wall sheathing, 4 x 8 sheets', '2x4 x 12 ft'],
  );
  assert.equal(rows.at(-1).section, 'Framing lumber (packed)');
  assert.equal(rows.at(-1).key, '2x4 x 12 ft|pieces');
});

test('tax on materials, then contingency, then markup', () => {
  const rows = [{ section: 'A', item: 'thing', qty: 10, unit: 'each', key: 'thing|each' }];
  const r = costReport(rows, { prices: { 'thing|each': { price: 100, hours: 1 } }, labourRate: 50, taxPct: 8, contingencyPct: 10, markupPct: 20 });
  // material 1000, tax 80, labour 500: cost 1580; contingency 158; markup 20 % of 1738 = 347.6; total 2085.6
  assert.deepEqual(r.totals, { material: 1000, tax: 80, labour: 500, hours: 10, cost: 1580, contingency: 158, markup: 347.6, total: 2085.6 });
  assert.equal(r.unpriced, 0);
});

test('settings are bounded and a rate of 0 with hours is noted', () => {
  const c = normalizeCosts({ labourRate: -5, markupPct: 900, prices: { bad: { price: 1 }, 'ok|ft': { price: 'x', hours: 2 } }, currency: 'cad' });
  assert.equal(c.labourRate, 0);
  assert.equal(c.markupPct, 500);
  assert.equal(c.currency, 'USD');
  assert.deepEqual(c.prices, { 'ok|ft': { price: null, hours: 2 } });
  const r = costReport([{ section: 'A', item: 'ok', qty: 1, unit: 'ft', key: 'ok|ft' }], c);
  assert.match(r.notes.join(' '), /labour rate is 0/);
});

test('the price book goes out as CSV and comes back', () => {
  const rows = costRows(takeoff);
  const csv = priceBookCsv(rows, { prices: { 'ridge|ft': { price: 4, hours: null } } });
  assert.match(csv, /^key,unit,unit_price,labour_hours_per_unit,example\n/);
  assert.match(csv, /ridge,ft,4,,Roof 1: ridge/);
  const filled = csv.replace('2x4 x 8 ft,pieces,,,', '2x4 x 8 ft,pieces,$5.25,0.05,');
  const back = parsePriceBook(filled);
  assert.deepEqual(back.prices['2x4 x 8 ft|pieces'], { price: 5.25, hours: 0.05 });
  assert.deepEqual(back.prices['ridge|ft'], { price: 4, hours: null });
  assert.equal(back.prices['wall sheathing, 4 x 8 sheets|sheets'], undefined);
  assert.deepEqual(parsePriceBook('key,unit,unit_price\nx,ft,abc\n,ft,1').skipped, ['line 2: the price or hours is not a number', 'line 3: no key']);
  assert.throws(() => parsePriceBook('item,price'), /key and unit_price/);
});
