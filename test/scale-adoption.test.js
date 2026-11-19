import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SQ_INCHES_PER_SQ_FOOT, sqInToSqFt, sqFtToSqIn } from '../src/core/scale.js';
import { openingToInches } from '../src/cabinets/run.js';
import { openingSchedule } from '../src/cabinets/schedule.js';
import { tileCount } from '../src/cabinets/backsplash.js';

const FILES = [
  'cabinets/planConflicts.js',
  'cabinets/schedule.js',
  'cabinets/run.js',
  'cabinets/countertops.js',
  'cabinets/backsplash.js',
  'cabinets/lcounter.js',
  'cabinets/link.js',
  'cabinets/elevation.js',
  'cabinets/surfaceAssembly.js',
  'cabinets/trim.js',
  'cabinets/swing.js',
  'cabinets/corners.js',
  'export/cabinetMesh.js',
  'export/projectExport.js',
  'export/junctionProjectExport.js',
];

test('area helpers use 144 square inches per square foot', () => {
  assert.equal(SQ_INCHES_PER_SQ_FOOT, 144);
  assert.equal(sqInToSqFt(288), 2);
  assert.equal(sqFtToSqIn(2), 288);
});
test('an opening in feet becomes an inch rectangle', () => {
  assert.deepEqual(openingToInches({ id: 'o1', offset: 1, width: 3, sill: 2.5, height: 4 }), { id: 'o1', u: 12, width: 36, bottom: 30, top: 78 });
});
test('the opening schedule reports sizes in inches', () => {
  const { rows } = openingSchedule([{ id: 'w1', wallId: 'S', kind: 'window', width: 3, height: 4, sill: 2.5 }]);
  assert.equal(rows[0].widthIn, 36);
  assert.equal(rows[0].heightIn, 48);
  assert.equal(rows[0].sillIn, 30);
  assert.equal(rows[0].mark, 'W1');
  assert.equal(rows[0].size, '36" x 48"');
  assert.equal(rows[0].sill, '30"');
});
test('tile count converts square feet to square inches', () => {
  assert.equal(tileCount(1, 12, 12, 0), 1);
  assert.equal(tileCount(2, 6, 12, 0), 4);
});
test('files that were moved onto scale.js have no hand-written 12 or 144 multiplier or divisor', () => {
  const pattern = /[*/]\s*(12|144)\b/;
  const hits = [];
  for (const f of FILES) {
    readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (pattern.test(line)) hits.push(`${f}:${i + 1}`);
      });
  }
  assert.deepEqual(hits, []);
});
// every other file that works in both units: the whole of src/cabinets, src/export and app (units.js and scale.js are where the conversion is defined)
import { readdirSync } from 'node:fs';
const allFiles = (dir) =>
  readdirSync(new URL(`../${dir}/`, import.meta.url))
    .filter((f) => f.endsWith('.js'))
    .map((f) => `${dir}/${f}`);
test('no file in src/cabinets, src/export or app converts feet and inches by hand', () => {
  const pattern = /[*/]\s*(12|144)\b/,
    hits = [];
  for (const f of [...allFiles('src/cabinets'), ...allFiles('src/export'), ...allFiles('app')]) {
    readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (pattern.test(line)) hits.push(`${f}:${i + 1}`);
      });
  }
  assert.deepEqual(hits, []);
});
test('the scan list only names files that exist', () => {
  for (const f of FILES) assert.ok(readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8').length > 0, f);
});
