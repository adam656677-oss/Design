import test from 'node:test';
import assert from 'node:assert/strict';
import { createElementRegistry, defineElementType, createElement, toGlbNode } from '../src/core/customElements.js';
import { createCodeRegistry, labelElement } from '../src/core/codeRefs.js';
import { buildGlb } from '../src/export/gltf.js';
const bench = {
  id: 'bench',
  label: 'Bench',
  category: 'furniture',
  params: { length: { min: 24, max: 96, default: 48 }, depth: { min: 12, max: 24, default: 16 } },
  shape: { width: 'length', depth: 'depth', height: 18 },
};
const reg = () => {
  const r = createElementRegistry();
  defineElementType(r, bench);
  return r;
};
test('defaults and overrides', () => {
  const r = reg();
  assert.deepEqual(createElement(r, 'bench').size, { width: 48, depth: 16, height: 18 });
  assert.equal(createElement(r, 'bench', { length: 60 }).size.width, 60);
});
test('definition rules', () => {
  const r = reg();
  assert.throws(() => defineElementType(r, bench), /already exists/);
  assert.throws(() => defineElementType(r, { ...bench, id: 'wall' }), /built-in/);
  assert.throws(() => defineElementType(r, { ...bench, id: 'Bad Id' }), /lowercase/);
  assert.throws(
    () => defineElementType(r, { ...bench, id: 'b2', params: { length: { min: 10, max: 5, default: 7 } }, shape: { width: 'length', depth: 5, height: 5 } }),
    /min <= default/,
  );
  assert.throws(() => defineElementType(r, { ...bench, id: 'b3', shape: { width: 'nope', depth: 5, height: 5 } }), /Shape width/);
});
test('value checks', () => {
  const r = reg();
  assert.throws(() => createElement(r, 'bench', { length: 200 }), /between 24 and 96/);
  assert.throws(() => createElement(r, 'bench', { colour: 1 }), /Unknown parameter/);
  assert.throws(() => createElement(r, 'nothing'), /Unknown element type/);
});
test('placement moves and rotates the mesh', () => {
  const r = reg();
  const a = createElement(r, 'bench', {}, { x: 10, y: 20, z: 0 });
  assert.equal(Math.min(...a.mesh.positions.filter((_, i) => i % 3 === 0)), 10);
  const b = createElement(r, 'bench', {}, { rotation: 90 });
  assert.ok(Math.abs(Math.min(...b.mesh.positions.filter((_, i) => i % 3 === 0)) + 16) < 1e-6);
});
test('custom elements get code labels and export to glb', () => {
  const r = createElementRegistry();
  defineElementType(r, { ...bench, codeRefs: [{ section: 'R312.1', title: 'Guards' }] });
  const el = createElement(r, 'bench', {}, { id: 'b1' });
  assert.deepEqual(labelElement(createCodeRegistry(), el).labels, ['IRC 2024 R312.1 - Guards']);
  const glb = buildGlb([toGlbNode(el)]);
  assert.equal(glb.readUInt32LE(0), 0x46546c67);
  assert.ok(glb.includes(Buffer.from('"kind":"bench"')));
});
