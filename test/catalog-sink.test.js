import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importCatalog, validateCatalog, configureProduct, findProduct } from '../src/catalog/catalog.js';

const raw = () => JSON.parse(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const std = (w) => ({ width: w, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } });

test('a product can be marked as a sink cabinet, with optional sink details', () => {
  const c = raw();
  const b = findProduct(c, 'B-STD');
  b.sink = { designedFor: 30, opening: { width: 33, depth: 22.375 }, bowls: 1 };
  assert.deepEqual(validateCatalog(c), []);
  assert.equal(findProduct(c, 'B-STD').sink.designedFor, 30);
});

test('sink details are validated', () => {
  const bad = (sink) => { const c = raw(); findProduct(c, 'B-STD').sink = sink; return validateCatalog(c).join('\n'); };
  assert.match(bad('yes'), /sink/);
  assert.match(bad({ designedFor: -3 }), /designedFor/);
  assert.match(bad({ opening: { depth: 22 } }), /opening/);
  assert.match(bad({ opening: { width: 33, depth: -1 } }), /opening/);
  assert.equal(bad({ opening: { width: 33 } }), '');                // some pages print only the opening width
  assert.match(bad({ bowls: 3 }), /bowls/);
  assert.equal(bad({}), '');                                       // a bare sink cabinet is fine
});

test('codeSuffix adds nomenclature by width, as for BUTT double doors (B24 BUTT, B27, B36 BUTT)', () => {
  const c = raw();
  const b = findProduct(c, 'B-STD');
  b.codePattern = 'B{width}{suffix}'; b.codeSuffix = { '24': ' BUTT', '36': ' BUTT' };
  assert.deepEqual(validateCatalog(c), []);
  const cat = importCatalog(JSON.stringify(c));
  assert.equal(configureProduct(cat, 'B-STD', std(24)).snapshot.code, 'B24 BUTT');
  assert.equal(configureProduct(cat, 'B-STD', std(27)).snapshot.code, 'B27');
  assert.equal(configureProduct(cat, 'B-STD', std(36)).snapshot.code, 'B36 BUTT');
  const bad = raw(); findProduct(bad, 'B-STD').codeSuffix = { '24': 5 };
  assert.match(validateCatalog(bad).join('\n'), /codeSuffix/);
});

test('an option value can appear in the code (tray count, drawer count)', () => {
  const c = raw();
  c.options.tray = { '1U': { name: 'One tray' }, '2U': { name: 'Two trays' } };
  const b = findProduct(c, 'B-STD'); b.options.tray = ['1U', '2U']; b.codePattern = 'SB{width}.{tray}';
  assert.deepEqual(validateCatalog(c), []);
  const cat = importCatalog(JSON.stringify(c));
  assert.equal(configureProduct(cat, 'B-STD', { ...std(24), options: { ...std(24).options, tray: '2U' } }).snapshot.code, 'SB24.2U');
});

test('sink details can vary by width (byWidth) and resolveSink merges them for the chosen width', async () => {
  const { resolveSink } = await import('../src/catalog/catalog.js');
  const c = raw();
  findProduct(c, 'B-STD').sink = { bowls: 1, byWidth: { '24': { opening: { width: 21.0625, depth: 22.375 }, designedFor: 18 }, '30': { designedFor: 24 } } };
  assert.deepEqual(validateCatalog(c), []);
  const p = findProduct(c, 'B-STD');
  assert.deepEqual(resolveSink(p, 24), { bowls: 1, opening: { width: 21.0625, depth: 22.375 }, designedFor: 18 });
  assert.deepEqual(resolveSink(p, 30), { bowls: 1, designedFor: 24 });
  assert.deepEqual(resolveSink(p, 36), { bowls: 1 });
  assert.equal(resolveSink({ sku: 'x' }, 24), undefined);
  const bad = raw(); findProduct(bad, 'B-STD').sink = { byWidth: { '24': { designedFor: 'x' } } };
  assert.match(validateCatalog(bad).join('\n'), /designedFor/);
});
