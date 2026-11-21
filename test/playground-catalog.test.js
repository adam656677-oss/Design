// Playground equipment catalog from CSV.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePlayCatalog, PLAY_CATALOG_TEMPLATE } from '../src/playground/catalog.js';
import { planPlay } from '../src/playground/playground.js';

test('the template parses into products that plan', () => {
  const { products, problems } = parsePlayCatalog(PLAY_CATALOG_TEMPLATE);
  assert.deepEqual(problems, []);
  assert.equal(products.length, 3);
  const swing = products.find((p) => p.model === 'EX-200');
  assert.equal(swing.kind, 'swing');
  assert.equal(swing.groundType, 'swing');
  const P = planPlay({ ...products[0], template: 'structure512' });
  assert.equal(P.piece.w, 32);
  assert.equal(P.fallHeight, 7);
  assert.equal(P.piece.elevated, 8);
  assert.equal(P.piece.model, 'EX-100');
});

test('quoted fields, any column order, header spelling', () => {
  const csv = 'Fall Height,Model,Kind,Width,Depth,Name\n6,"A-1","slide",3,12,"Slide, wavy"\n';
  const { products, problems } = parsePlayCatalog(csv);
  assert.deepEqual(problems, []);
  assert.equal(products[0].name, 'Slide, wavy');
  assert.equal(products[0].deck, 6);
});

test('bad rows are reported by row and left out; a missing column stops the import', () => {
  const csv = [
    'model,kind,width,depth,fall_height,age,ground_type',
    'A,slide,3,12,6,5-12,sliding',
    'A,slide,3,12,6,5-12,',
    'B,rocket,3,12,6,5-12,',
    'C,swing,x,8,8,9-99,flying',
  ].join('\n');
  const { products, problems } = parsePlayCatalog(csv);
  assert.equal(products.length, 1);
  assert.match(problems[0], /Row 3: model A is listed twice/);
  assert.match(problems[1], /Row 4: kind "rocket"/);
  assert.match(problems[2], /Row 5: width must be .*; age "9-99".*; ground_type "flying"/);
  assert.match(parsePlayCatalog('model,kind,width\nA,slide,3').problems.join(), /no "depth" column/);
  assert.match(parsePlayCatalog('').problems[0], /empty/);
});
