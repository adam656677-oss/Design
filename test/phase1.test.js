import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLength, formatLength } from '../src/core/units.js';
import { snapPoint, pointAtDistance } from '../src/core/snap.js';
import { mitreCorner, findJoints } from '../src/core/joins.js';
import { createProject } from '../src/core/project.js';
import { Editor, addWall } from '../src/core/commands.js';
const close = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test('parse imperial', () => {
  close(parseLength("5'"), 5);
  close(parseLength(`5'-6"`), 5.5);
  close(parseLength(`5' 6 1/2"`), 5 + 6.5 / 12);
  close(parseLength(`66"`), 5.5);
  close(parseLength(`3/4"`), 0.75 / 12);
  close(parseLength('12'), 1);
  close(parseLength(`10'-0"`), 10);
  close(parseLength(`5'6"`), 5.5);
});
test('parse metric', () => {
  close(parseLength('2500 mm', 'metric'), 2.5);
  close(parseLength('250 cm', 'metric'), 2.5);
  close(parseLength('2.5', 'metric'), 2.5);
});
test('parse errors', () => {
  assert.throws(() => parseLength('abc'));
  assert.throws(() => parseLength(''));
  assert.throws(() => parseLength(`1/0"`));
});
test('format imperial', () => {
  assert.equal(formatLength(5.5), `5'-6"`);
  assert.equal(formatLength(10), "10'");
  assert.equal(formatLength(5 + 6.5 / 12), `5'-6 1/2"`);
  assert.equal(formatLength(0.75 / 12), `3/4"`);
  assert.equal(formatLength(11.99999), "12'");
  assert.equal(formatLength(0), `0"`);
});
test('format metric', () => assert.equal(formatLength(2.5, 'metric'), '2500 mm'));
test('round trip', () => {
  for (const v of [1, 3.25, 7 + 3 / 12 + 1 / 32, 0.5]) close(parseLength(formatLength(v)), Math.round(v * 12 * 16) / 16 / 12);
});

test('snap priority', () => {
  const e = new Editor(createProject());
  e.run(addWall({ x: 0, y: 0 }, { x: 10, y: 0 }));
  assert.equal(snapPoint({ x: 10.2, y: 0.1 }, e.project).type, 'endpoint');
  assert.equal(snapPoint({ x: 5.1, y: 0.2 }, e.project).type, 'midpoint');
  assert.equal(snapPoint({ x: 20.3, y: 5.2 }, e.project, { anchor: { x: 20, y: 9 } }).type, 'vertical');
  const g = snapPoint({ x: 30.01, y: 7.02 }, e.project);
  assert.equal(g.type, 'grid');
  close(g.point.x, 30);
});
test('typed length', () => {
  const p = pointAtDistance({ x: 0, y: 0 }, { x: 3, y: 4 }, 10);
  close(p.x, 6);
  close(p.y, 8);
});

test('mitre right-angle corner', () => {
  const w1 = { id: 'a', start: { x: 0, y: 0 }, end: { x: 10, y: 0 }, thickness: 1 };
  const w2 = { id: 'b', start: { x: 10, y: 0 }, end: { x: 10, y: 10 }, thickness: 1 };
  const m = mitreCorner(w1, w2);
  close(m.inner.x, 9.5);
  close(m.inner.y, 0.5);
  close(m.outer.x, 10.5);
  close(m.outer.y, -0.5);
});
test('mitre independent of wall direction', () => {
  const w1 = { id: 'a', start: { x: 10, y: 0 }, end: { x: 0, y: 0 }, thickness: 1 };
  const w2 = { id: 'b', start: { x: 10, y: 0 }, end: { x: 10, y: 10 }, thickness: 1 };
  const m = mitreCorner(w1, w2);
  close(m.outer.x, 10.5);
  close(m.outer.y, -0.5);
});
test('collinear/unconnected walls do not join', () => {
  const a = { start: { x: 0, y: 0 }, end: { x: 5, y: 0 }, thickness: 1 },
    b = { start: { x: 5, y: 0 }, end: { x: 10, y: 0 }, thickness: 1 },
    c = { start: { x: 20, y: 0 }, end: { x: 30, y: 0 }, thickness: 1 };
  assert.equal(mitreCorner(a, b), null);
  assert.equal(mitreCorner(a, c), null);
});
test('closed room has 4 joints', () => {
  const e = new Editor(createProject());
  const P = [
    { x: 0, y: 0 },
    { x: 12, y: 0 },
    { x: 12, y: 10 },
    { x: 0, y: 10 },
  ];
  for (let i = 0; i < 4; i++) e.run(addWall(P[i], P[(i + 1) % 4]));
  assert.equal(findJoints(e.project).length, 4);
});
