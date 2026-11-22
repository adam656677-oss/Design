import test from 'node:test';
import assert from 'node:assert/strict';
import { groupCentre, transformPoint, transformAngle, transformItem, itemPoints } from '../src/core/transform.js';

test('move and mirror points about a centre', () => {
  assert.deepEqual(
    groupCentre([
      { x: 0, y: 0 },
      { x: 10, y: 4 },
    ]),
    { x: 5, y: 2 },
  );
  assert.deepEqual(transformPoint({ x: 1, y: 2 }, { dx: 3, dy: -1 }), { x: 4, y: 1 });
  assert.deepEqual(transformPoint({ x: 1, y: 2 }, { mirror: 'x', about: { x: 5, y: 0 } }), { x: 9, y: 2 });
  assert.deepEqual(transformPoint({ x: 1, y: 2 }, { mirror: 'y', about: { x: 0, y: 5 }, dx: 1 }), { x: 2, y: 8 });
});

test('a mirrored angle keeps facing across the flip', () => {
  assert.equal(transformAngle(30, 'x'), -30);
  assert.equal(transformAngle(30, 'y'), 150);
  assert.equal(transformAngle(0, 'y'), 180 - 360);
  assert.equal(transformAngle(45, null), 45);
});

test('objects: x, y and rotation; start and end; points; rect', () => {
  const t = { mirror: 'x', about: { x: 10, y: 0 }, dx: 0, dy: 1 };
  assert.deepEqual(transformItem({ id: 'f', x: 4, y: 0, rotation: 90, name: 'Sofa' }, t), { id: 'f', x: 16, y: 1, rotation: -90, name: 'Sofa' });
  assert.deepEqual(transformItem({ start: { x: 0, y: 0 }, end: { x: 5, y: 0 }, thickness: 0.5 }, t), {
    start: { x: 20, y: 1 },
    end: { x: 15, y: 1 },
    thickness: 0.5,
  });
  assert.deepEqual(
    transformItem(
      {
        points: [
          { x: 8, y: 0 },
          { x: 9, y: 3 },
        ],
      },
      t,
    ).points,
    [
      { x: 12, y: 1 },
      { x: 11, y: 4 },
    ],
  );
  assert.deepEqual(transformItem({ rect: { x0: 0, y0: 0, x1: 4, y1: 2 } }, t).rect, { x0: 16, y0: 1, x1: 20, y1: 3 });
  // the original is not changed
  const orig = { x: 1, y: 1 };
  transformItem(orig, { dx: 5 });
  assert.equal(orig.x, 1);
  assert.equal(itemPoints({ x: 1, y: 2, points: [{ x: 3, y: 4 }] }).length, 2);
});
