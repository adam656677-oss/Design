import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRun, placeCabinet } from '../src/cabinets/run.js';
import { cornerConflicts, cornerStartOffset } from '../src/cabinets/corners.js';
const cat = JSON.parse(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
cat.products.push({
  sku: 'C-LS',
  name: 'Lazy Susan Corner',
  type: 'corner',
  status: 'active',
  dims: { width: { values: [36] }, height: { values: [34.5] }, depth: { values: [36] } },
  options: { finish: ['white'] },
  price: { baseCents: 55000 },
});
const base = (w) => ({ width: w, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } });
const wallCab = (w) => ({ width: w, height: 30, depth: 12, options: { doorStyle: 'glass', finish: 'white' } });
const A = () => placeCabinet(createRun('A', 'wa', 120), cat, 'B-STD', base(36));
const B = (u) => placeCabinet(createRun('B', 'wb', 120), cat, 'B-STD', base(36), { u });

test('two base runs starting at the corner collide; offset by depth fixes it', () => {
  assert.equal(cornerConflicts(A(), B(0)).length, 1);
  assert.equal(cornerStartOffset(A(), 24), 24);
  assert.equal(cornerConflicts(A(), B(24)).length, 0);
  assert.equal(cornerConflicts(A(), B(23)).length, 1);
});
test('corner cabinet reserves a 36 inch square', () => {
  const a = placeCabinet(createRun('A', 'wa', 120), cat, 'C-LS', { width: 36, height: 34.5, depth: 36, options: { finish: 'white' } });
  assert.equal(cornerStartOffset(a, 24), 36);
  assert.equal(cornerConflicts(a, B(24)).length, 1);
  assert.equal(cornerConflicts(a, B(36)).length, 0);
});
test('wall cabinets use their own shallower depth', () => {
  const a = placeCabinet(createRun('A', 'wa', 120), cat, 'W-GLS', wallCab(30), { u: 0 });
  const b0 = placeCabinet(createRun('B', 'wb', 120), cat, 'W-GLS', wallCab(30), { u: 0 });
  assert.equal(cornerConflicts(a, b0).length, 1);
  assert.equal(cornerStartOffset(a, 12, { bottom: 54, top: 84 }), 12);
  const b12 = placeCabinet(createRun('B', 'wb', 120), cat, 'W-GLS', wallCab(30), { u: 12 });
  assert.equal(cornerConflicts(a, b12).length, 0);
});
test('base on one run and wall cabinet on the other do not conflict; tall does', () => {
  const wallB = placeCabinet(createRun('B', 'wb', 120), cat, 'W-GLS', wallCab(30), { u: 0 });
  assert.equal(cornerConflicts(A(), wallB).length, 0);
  const tallA = placeCabinet(createRun('A', 'wa', 120), cat, 'T-OLD', { width: 24, height: 90, depth: 24, options: { finish: 'white' } }, { u: 0 });
  assert.equal(cornerConflicts(tallA, wallB).length, 1);
});
test('cabinets far from the corner never conflict', () => {
  const a = placeCabinet(createRun('A', 'wa', 120), cat, 'B-STD', base(36), { u: 30 });
  assert.equal(cornerConflicts(a, B(0)).length, 0);
  assert.equal(cornerStartOffset(a, 24), 0);
});
