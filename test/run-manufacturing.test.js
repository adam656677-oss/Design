import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRunManufacturing } from '../src/cabinets/runManufacturing.js';
const item = (id) => ({ id, type: 'base', width: 24, depth: 24, bottom: 0, top: 34.5 });
const input = () => ({ type: 'base', width: 24, height: 34.5, depth: 23.25, doors: 1 });
test('run manufacturing groups machining parts and retains item provenance', () => {
  const run = { id: 'r', items: [item('a'), item('b')] };
  const inputs = { a: input(), b: input() };
  const before = JSON.stringify({ run, inputs });
  const r = buildRunManufacturing(run, inputs);
  assert.equal(r.cabinets.length, 2);
  const bottoms = r.cutList.find((p) => p.name === 'Bottom');
  assert.equal(bottoms.length, 23);
  assert.equal(bottoms.qty, 2);
  assert.deepEqual(bottoms.sources, [
    { itemId: 'a', qty: 1 },
    { itemId: 'b', qty: 1 },
  ]);
  assert.equal(r.cutList.find((p) => p.name === 'Side').qty, 4);
  assert.equal(JSON.stringify({ run, inputs }), before);
});
test('run manufacturing requires explicit matching configurations', () => {
  const run = { items: [item('a')] };
  assert.throws(() => buildRunManufacturing(run, {}), /Missing construction/);
  assert.throws(() => buildRunManufacturing(run, { a: { ...input(), height: undefined } }), /Explicit/);
  assert.throws(() => buildRunManufacturing(run, { a: { ...input(), width: 30 } }), /do not fit/);
  assert.throws(() => buildRunManufacturing(run, { a: { ...input(), depth: 25 } }), /do not fit/);
  assert.throws(() => buildRunManufacturing(run, { a: input(), typo: input() }), /no run item/);
  assert.throws(() => buildRunManufacturing({ items: [item('a'), item('a')] }, { a: input() }), /unique/);
});
test('empty run returns empty manufacturing output', () => {
  assert.deepEqual(buildRunManufacturing({ id: 'empty', items: [] }, {}), { runId: 'empty', cabinets: [], cutList: [], warnings: [] });
});
