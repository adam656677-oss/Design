import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateCatalog, configureProduct, findProduct, isSquareCorner } from '../src/catalog/catalog.js';

const base = () => JSON.parse(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const sel = (w, d) => ({ width: w, height: 34.5, depth: d, options: { doorStyle: 'shaker', finish: 'white' } });

test('an asymmetrical easy-reach style corner may have different legs when it says square: false', () => {
  const c = base();
  const p = {
    ...findProduct(c, 'LS-CORNER'),
    sku: 'EZ-ASYM',
    corner: { kind: 'diagonal', arm: 24, square: false },
    dims: { width: { values: [36] }, height: { values: [34.5] }, depth: { values: [33] } },
  };
  c.products.push(p);
  assert.deepEqual(validateCatalog(c), []);
  assert.equal(isSquareCorner(p), false);
  assert.equal(configureProduct(c, 'EZ-ASYM', sel(36, 33)).valid, true);
  assert.equal(isSquareCorner(findProduct(c, 'LS-CORNER')), true); // default for lazy susan and diagonal stays square
});

test('square must be a boolean', () => {
  const c = base();
  findProduct(c, 'BD-DIAG').corner.square = 'no';
  assert.match(validateCatalog(c).join('\n'), /square/);
});

test('a catalog can say it has no prices; the flag is validated', () => {
  const c = base();
  c.priced = false;
  assert.deepEqual(validateCatalog(c), []);
  c.priced = 'no';
  assert.match(validateCatalog(c).join('\n'), /priced/);
});

test('a diagonal arm longer than the smallest leg is rejected', () => {
  const c = base();
  findProduct(c, 'BD-DIAG').corner.arm = 40; // BD-DIAG is 36 x 36
  assert.match(validateCatalog(c).join('\n'), /arm/);
});
