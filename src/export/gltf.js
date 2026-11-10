// glTF 2.0 binary (.glb) writer. Input is inches in plan coordinates (x, y, z up); output is meters, Y up.
const M = 0.0254;
const FACES = (w, d, h) => [
  [[w, 0, 0], [w, d, 0], [w, d, h], [w, 0, h], [1, 0, 0]], [[0, d, 0], [0, 0, 0], [0, 0, h], [0, d, h], [-1, 0, 0]],
  [[w, d, 0], [0, d, 0], [0, d, h], [w, d, h], [0, 1, 0]], [[0, 0, 0], [w, 0, 0], [w, 0, h], [0, 0, h], [0, -1, 0]],
  [[0, 0, h], [w, 0, h], [w, d, h], [0, d, h], [0, 0, 1]], [[0, d, 0], [w, d, 0], [w, 0, 0], [0, 0, 0], [0, 0, -1]],
];
export function boxMesh(w, d, h) {
  if (!(w > 0 && d > 0 && h > 0)) throw new Error('Box sizes must be positive');
  const positions = [], normals = [], indices = [];
  FACES(w, d, h).forEach((f, i) => {
    for (let k = 0; k < 4; k++) { positions.push(...f[k]); normals.push(...f[4]); }
    indices.push(4 * i, 4 * i + 1, 4 * i + 2, 4 * i, 4 * i + 2, 4 * i + 3);
  });
  return { positions, normals, indices };
}
const pad = (n) => (4 - (n % 4)) % 4;
export function buildGlb(nodes, { generator = 'designapp' } = {}) {
  if (!Array.isArray(nodes) || !nodes.length) throw new Error('Nothing to export');
  const chunks = [], views = [], accessors = [], meshes = [], gltfNodes = [], materials = [], matKey = new Map();
  let offset = 0;
  const push = (arr, Type, target) => {
    const buf = Buffer.from(new Type(arr).buffer);
    views.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, target });
    chunks.push(buf); offset += buf.length;
    return views.length - 1;
  };
  for (const n of nodes) {
    const m = n.mesh;
    if (!m || m.positions.length % 3 || m.indices.length % 3) throw new Error(`Node ${n.name}: bad mesh`);
    const count = m.positions.length / 3;
    if (m.indices.some((i) => !(i >= 0 && i < count))) throw new Error(`Node ${n.name}: index out of range`);
    const pos = [], nor = [], min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < count; i++) {
      const [x, y, z] = m.positions.slice(3 * i, 3 * i + 3);
      const p = [x * M, z * M, -y * M];
      p.forEach((v, k) => { min[k] = Math.min(min[k], v); max[k] = Math.max(max[k], v); });
      pos.push(...p);
      if (m.normals) { const [a, b, c] = m.normals.slice(3 * i, 3 * i + 3); nor.push(a, c, -b); }
    }
    const attrs = { POSITION: accessors.length };
    accessors.push({ bufferView: push(pos, Float32Array, 34962), componentType: 5126, count, type: 'VEC3', min, max });
    if (m.normals) { attrs.NORMAL = accessors.length; accessors.push({ bufferView: push(nor, Float32Array, 34962), componentType: 5126, count, type: 'VEC3' }); }
    const idx = accessors.length;
    accessors.push({ bufferView: push(m.indices, Uint32Array, 34963), componentType: 5125, count: m.indices.length, type: 'SCALAR' });
    const color = n.color ?? [0.8, 0.8, 0.8, 1], key = color.join(',');
    if (!matKey.has(key)) { matKey.set(key, materials.length); materials.push({ pbrMetallicRoughness: { baseColorFactor: color, metallicFactor: 0, roughnessFactor: 0.8 }, ...(color[3] < 1 ? { alphaMode: 'BLEND', doubleSided: true } : {}) }); }
    meshes.push({ name: n.name, primitives: [{ attributes: attrs, indices: idx, material: matKey.get(key) }] });
    gltfNodes.push({ name: n.name, mesh: meshes.length - 1, ...(n.extras ? { extras: n.extras } : {}) });
  }
  const bin = Buffer.concat(chunks);
  const json = { asset: { version: '2.0', generator }, scene: 0, scenes: [{ nodes: gltfNodes.map((_, i) => i) }], nodes: gltfNodes, meshes, materials, accessors, bufferViews: views, buffers: [{ byteLength: bin.length }] };
  let jb = Buffer.from(JSON.stringify(json), 'utf8');
  jb = Buffer.concat([jb, Buffer.alloc(pad(jb.length), 0x20)]);
  const bb = Buffer.concat([bin, Buffer.alloc(pad(bin.length))]);
  const total = 12 + 8 + jb.length + 8 + bb.length;
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(total, 8);
  const h1 = Buffer.alloc(8); h1.writeUInt32LE(jb.length, 0); h1.writeUInt32LE(0x4e4f534a, 4);
  const h2 = Buffer.alloc(8); h2.writeUInt32LE(bb.length, 0); h2.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, h1, jb, h2, bb]);
}
