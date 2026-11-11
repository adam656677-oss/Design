import test from 'node:test';
import assert from 'node:assert/strict';
import { INCHES_PER_FOOT, feetToInches, inchesToFeet, pointFeetToInches, pointInchesToFeet } from '../src/core/scale.js';
import { runPointToPlan, nearestRun } from '../src/cabinets/link.js';

test('there are 12 inches in a foot', () => {
  assert.equal(INCHES_PER_FOOT, 12);
  assert.equal(feetToInches(2.5), 30);
  assert.equal(inchesToFeet(30), 2.5);
});
test('feet to inches and back is lossless for 1/16 in values', () => {
  for (let i = 0; i <= 1920; i++) {
    const inches = i / 16;
    assert.equal(feetToInches(inchesToFeet(inches)), inches);
  }
});
test('points convert on both axes and do not mutate the input', () => {
  const p = { x: 1.5, y: -2 };
  assert.deepEqual(pointFeetToInches(p), { x: 18, y: -24 });
  assert.deepEqual(pointInchesToFeet({ x: 18, y: -24 }), p);
  assert.deepEqual(p, { x: 1.5, y: -2 });
});
test('a run position in inches maps to a plan point in feet', () => {
  const run = { id: 'r', lengthIn: 120, link: { origin: { x: 1, y: 2 }, dir: { x: 0, y: 1 } } };
  assert.deepEqual(runPointToPlan(run, 24), { x: 1, y: 4 });
});
test('nearestRun returns u in inches for a plan point in feet', () => {
  const run = { id: 'r', lengthIn: 120, link: { origin: { x: 0, y: 0 }, dir: { x: 1, y: 0 } } };
  const hit = nearestRun([run], { x: 3, y: 1 });
  assert.equal(hit.u, 36);
  assert.equal(hit.distance, 1);
});
