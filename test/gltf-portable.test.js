import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGlb, boxMesh } from '../src/export/gltf.js';

const nodes = [{ name: 'Box', mesh: boxMesh(12, 12, 12), color: [1, 0, 0, 1], extras: { kind: 'test' } }];

test('buildGlb works where Buffer does not exist (browser, sandboxed Electron renderer)', () => {
  const expected = buildGlb(nodes);
  const saved = globalThis.Buffer;
  let bare;
  try {
    delete globalThis.Buffer;
    assert.equal(typeof globalThis.Buffer, 'undefined');
    bare = buildGlb(nodes);
  } finally {
    globalThis.Buffer = saved;
  }
  assert.ok(bare instanceof Uint8Array);
  assert.deepEqual([...bare], [...expected]);
  const dv = new DataView(bare.buffer, bare.byteOffset, bare.byteLength);
  assert.equal(dv.getUint32(0, true), 0x46546c67);
  assert.equal(dv.getUint32(8, true), bare.length);
  assert.equal(bare.length % 4, 0);
});
