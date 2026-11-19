import test from 'node:test';
import assert from 'node:assert/strict';
import { OPENING_TYPES, openingType, openingTypesFor, typeDefaults, DEFAULT_TYPE } from '../src/core/openingLibrary.js';

test('the library has ids that are unique and sizes that make sense', () => {
  assert.equal(new Set(OPENING_TYPES.map((t) => t.id)).size, OPENING_TYPES.length);
  assert.ok(openingTypesFor('door').length >= 15 && openingTypesFor('window').length >= 12);
  for (const t of OPENING_TYPES) {
    assert.ok(t.width > 0.5 && t.width < 20, t.id);
    assert.ok(t.height > 1 && t.height < 9, t.id);
    assert.ok(t.sill >= 0 && t.sill + t.height < 9, t.id);
    assert.ok(t.operation, t.id);
  }
  assert.ok(openingTypesFor('door').every((t) => t.sill === 0));
});
test('a standard interior door is 30 by 80 inches and a double-hung window has two sashes', () => {
  const d = openingType('door-passage-30');
  assert.ok(Math.abs(d.width - 2.5) < 1e-9);
  assert.ok(Math.abs(d.height - 80 / 12) < 1e-9);
  assert.equal(openingType('win-dh-3660').grid.rows, 2);
});
test('defaults for each kind exist and typeDefaults gives the size to start from', () => {
  for (const k of ['door', 'window']) assert.equal(openingType(DEFAULT_TYPE[k]).kind, k);
  assert.deepEqual(Object.keys(typeDefaults('win-pic-4848')).sort(), ['height', 'sill', 'type', 'width']);
  assert.equal(typeDefaults('nope'), null);
});
