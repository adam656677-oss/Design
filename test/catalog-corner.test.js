import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importCatalog, validateCatalog, configureProduct, findProduct, CORNER_KINDS } from '../src/catalog/catalog.js';

const text = readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8');
const load = () => JSON.parse(text);
const opts = { doorStyle: 'shaker', finish: 'white', hardware: 'none' };

test('sample catalog stays valid with corner cabinets and fillers added', () => {
  assert.deepEqual(validateCatalog(load()), []);
  const cat = importCatalog(text);
  const kinds = cat.products
    .filter((p) => p.corner)
    .map((p) => p.corner.kind)
    .sort();
  assert.deepEqual(kinds, ['blind', 'blind', 'diagonal', 'diagonal', 'lazySusan']);
  assert.deepEqual([...CORNER_KINDS].sort(), ['blind', 'diagonal', 'lazySusan']);
  assert.ok(cat.products.some((p) => p.type === 'filler'));
});

test('corner metadata is validated', () => {
  const bad = (edit) => {
    const c = load();
    edit(c);
    return validateCatalog(c);
  };
  assert.match(
    bad((c) => {
      findProduct(c, 'LS-CORNER').corner = { kind: 'spiral' };
    }).join('\n'),
    /corner kind/,
  );
  assert.match(
    bad((c) => {
      delete findProduct(c, 'BD-DIAG').corner.arm;
    }).join('\n'),
    /arm/,
  );
  assert.match(
    bad((c) => {
      findProduct(c, 'BB-BLIND').corner.blind = -3;
    }).join('\n'),
    /blind/,
  );
  assert.match(
    bad((c) => {
      findProduct(c, 'F-BASE').corner = { kind: 'blind' };
    }).join('\n'),
    /corner.*type/,
  );
  assert.match(
    bad((c) => {
      findProduct(c, 'B-STD').mount = 'ceiling';
    }).join('\n'),
    /mount/,
  );
});

test('lazy susan and diagonal corners must be square', () => {
  const cat = importCatalog(text);
  const sel = (w, d) => ({ width: w, height: 34.5, depth: d, options: { doorStyle: 'shaker', finish: 'white' } });
  assert.equal(configureProduct(cat, 'LS-CORNER', sel(33, 33)).valid, true);
  const r = configureProduct(cat, 'LS-CORNER', sel(33, 36));
  assert.equal(r.valid, false);
  assert.match(r.problems.join(), /must match/);
});

test('a blind corner is not square and prices by width', () => {
  const cat = importCatalog(text);
  const sel = (w) => ({ width: w, height: 34.5, depth: 24, options: opts });
  const a = configureProduct(cat, 'BB-BLIND', sel(36)),
    b = configureProduct(cat, 'BB-BLIND', sel(48));
  assert.ok(a.valid && b.valid);
  assert.ok(b.priceCents > a.priceCents);
});

test('fillers come in thin widths, with a wall version that mounts on the wall', () => {
  const cat = importCatalog(text);
  const f = (w) => configureProduct(cat, 'F-BASE', { width: w, height: 34.5, depth: 24, options: { finish: 'white' } });
  assert.equal(f(2.5).valid, true);
  assert.ok(f(2.5).priceCents > 0);
  assert.equal(f(0.5).valid, false);
  assert.equal(findProduct(cat, 'F-WALL').mount, 'wall');
});
