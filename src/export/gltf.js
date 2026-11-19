// @ts-check
// glTF 2.0 binary (.glb) writer. Input is inches in plan coordinates (x, y, z up); output is meters, Y up.
const M = 0.0254;
const FACES = (w, d, h) => [
  [
    [w, 0, 0],
    [w, d, 0],
    [w, d, h],
    [w, 0, h],
    [1, 0, 0],
  ],
  [
    [0, d, 0],
    [0, 0, 0],
    [0, 0, h],
    [0, d, h],
    [-1, 0, 0],
  ],
  [
    [w, d, 0],
    [0, d, 0],
    [0, d, h],
    [w, d, h],
    [0, 1, 0],
  ],
  [
    [0, 0, 0],
    [w, 0, 0],
    [w, 0, h],
    [0, 0, h],
    [0, -1, 0],
  ],
  [
    [0, 0, h],
    [w, 0, h],
    [w, d, h],
    [0, d, h],
    [0, 0, 1],
  ],
  [
    [0, d, 0],
    [w, d, 0],
    [w, 0, 0],
    [0, 0, 0],
    [0, 0, -1],
  ],
];
export function boxMesh(w, d, h) {
  if (!(w > 0 && d > 0 && h > 0)) throw new Error('Box sizes must be positive');
  const positions = [],
    normals = [],
    indices = [];
  FACES(w, d, h).forEach((f, i) => {
    for (let k = 0; k < 4; k++) {
      positions.push(...f[k]);
      normals.push(...f[4]);
    }
    indices.push(4 * i, 4 * i + 1, 4 * i + 2, 4 * i, 4 * i + 2, 4 * i + 3);
  });
  return { positions, normals, indices };
}
const pad = (n) => (4 - (n % 4)) % 4;
// Byte helpers on plain Uint8Array so the writer also runs in a browser or sandboxed renderer, where Buffer does not exist.
const concat = (parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
const filled = (n, byte) => new Uint8Array(n).fill(byte);
const u32s = (...vals) => {
  const b = new Uint8Array(4 * vals.length),
    dv = new DataView(b.buffer);
  vals.forEach((v, i) => dv.setUint32(4 * i, v, true));
  return b;
};
// A name for a material that a person can find in a viewer's material list: the part it covers, without ids ("Wall wall_2_wx5g" is "Wall", "glass op_9_vvhy" is "Glass"); a colour variant of the same name gets its colour appended.
const materialBase = (n) => {
  const raw =
    n.material?.name ??
    n.materialName ??
    (String(n.name ?? 'Material')
      .replace(/\brun-\S+/gi, '')
      .replace(/\b(?:wall|op|run|lvl|roof|floor)_[0-9a-z_]+/gi, '')
      .replace(/\b(\w+) \1\b/gi, '$1')
      .replace(/\s+\d+$/, '')
      .replace(/\s+/g, ' ')
      .trim() ||
      'Material');
  return raw.charAt(0).toUpperCase() + raw.slice(1);
};
export function buildGlb(nodes, { generator = 'designapp' } = {}) {
  if (!Array.isArray(nodes) || !nodes.length) throw new Error('Nothing to export');
  const chunks = [],
    views = [],
    accessors = [],
    meshes = [],
    gltfNodes = /** @type {any[]} */ ([]),
    materials = [],
    matKey = new Map(),
    groupOf = [],
    parentOf = [];
  let offset = 0;
  const push = (arr, Type, target) => {
    const buf = new Uint8Array(new Type(arr).buffer);
    views.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, target });
    chunks.push(buf);
    offset += buf.length;
    return views.length - 1;
  };
  for (const n of nodes) {
    const m = n.mesh;
    if (!m || m.positions.length % 3 || m.indices.length % 3) throw new Error(`Node ${n.name}: bad mesh`);
    const count = m.positions.length / 3;
    if (m.indices.some((i) => !(i >= 0 && i < count))) throw new Error(`Node ${n.name}: index out of range`);
    // a node with a parent (one furniture piece, say) is written in the parent's frame: moved to its pivot and turned back by its yaw (plan degrees, anticlockwise)
    const par = n.parent ?? null,
      pv = par?.pivot ?? { x: 0, y: 0, z: 0 },
      yr = ((par?.yaw ?? 0) * Math.PI) / 180,
      yc = Math.cos(-yr),
      ys = Math.sin(-yr);
    const local = (x, y, z) => (par ? [(x - pv.x) * yc - (y - pv.y) * ys, (x - pv.x) * ys + (y - pv.y) * yc, z - pv.z] : [x, y, z]);
    const pos = [],
      nor = [],
      min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < count; i++) {
      const [x, y, z] = local(...m.positions.slice(3 * i, 3 * i + 3));
      const p = [x * M, z * M, -y * M];
      p.forEach((v, k) => {
        min[k] = Math.min(min[k], v);
        max[k] = Math.max(max[k], v);
      });
      pos.push(...p);
      if (m.normals) {
        const [a0, b0, c] = m.normals.slice(3 * i, 3 * i + 3),
          a = par ? a0 * yc - b0 * ys : a0,
          b = par ? a0 * ys + b0 * yc : b0;
        nor.push(a, c, -b);
      }
    }
    const attrs = { POSITION: accessors.length };
    accessors.push({ bufferView: push(pos, Float32Array, 34962), componentType: 5126, count, type: 'VEC3', min, max });
    if (m.normals) {
      attrs.NORMAL = accessors.length;
      accessors.push({ bufferView: push(nor, Float32Array, 34962), componentType: 5126, count, type: 'VEC3' });
    }
    const idx = accessors.length;
    accessors.push({ bufferView: push(m.indices, Uint32Array, 34963), componentType: 5125, count: m.indices.length, type: 'SCALAR' });
    const base = materialBase(n),
      color = n.color ?? [0.8, 0.8, 0.8, 1],
      rough = n.material?.roughness ?? 0.8,
      metal = n.material?.metalness ?? 0,
      key = `${color.join(',')}|${rough}|${metal}`;
    if (!matKey.has(key)) {
      matKey.set(key, materials.length);
      materials.push({
        name: base,
        pbrMetallicRoughness: { baseColorFactor: color, metallicFactor: metal, roughnessFactor: rough },
        ...(color[3] < 1 ? { alphaMode: 'BLEND', doubleSided: true } : {}),
      });
    }
    meshes.push({ name: n.name, primitives: [{ attributes: attrs, indices: idx, material: matKey.get(key) }] });
    gltfNodes.push({ name: n.name, mesh: meshes.length - 1, ...(n.extras ? { extras: n.extras } : {}) });
    groupOf.push(n.group ?? null);
    parentOf.push(par);
  }
  const seen = new Map();
  for (const m of materials) seen.set(m.name, (seen.get(m.name) ?? 0) + 1);
  for (const m of materials)
    if (seen.get(m.name) > 1) {
      const [r, g, b] = m.pbrMetallicRoughness.baseColorFactor;
      const hex = [r, g, b]
        .map((v) =>
          Math.round(Math.min(1, Math.max(0, v)) * 255)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('');
      m.name = `${m.name} #${hex}`;
    }
  // a parent node per group (a level, the roof, the site), so the scene tree of a viewer such as Twinmotion can hide or select a whole floor; nodes with no group stay at the top
  // nodes that share a parent key hang under one transformed node (its pivot and yaw); that node takes the group of its first child
  const pieceNodes = new Map(),
    meshCount = gltfNodes.length;
  for (let i = 0; i < meshCount; i++) {
    const par = parentOf[i];
    if (!par) continue;
    if (!pieceNodes.has(par.key)) {
      const pv = par.pivot ?? { x: 0, y: 0, z: 0 },
        half = ((par.yaw ?? 0) * Math.PI) / 180 / 2;
      gltfNodes.push({
        name: par.name ?? par.key,
        translation: [pv.x * M, pv.z * M, -pv.y * M],
        ...(par.yaw ? { rotation: [0, Math.sin(half), 0, Math.cos(half)] } : {}),
        children: [],
        ...(par.extras ? { extras: par.extras } : {}),
      });
      pieceNodes.set(par.key, gltfNodes.length - 1);
      groupOf.push(groupOf[i]);
    }
    gltfNodes[pieceNodes.get(par.key)].children.push(i);
    groupOf[i] = '\u0000child';
  }
  const top = [],
    parents = new Map();
  gltfNodes.forEach((_, i) => {
    const g = groupOf[i];
    if (g === '\u0000child') return;
    if (!g) {
      top.push(i);
      return;
    }
    if (!parents.has(g)) {
      parents.set(g, { name: g, children: [] });
    }
    parents.get(g).children.push(i);
  });
  for (const p of parents.values()) {
    gltfNodes.push(p);
    top.push(gltfNodes.length - 1);
  }
  const bin = concat(chunks);
  const json = {
    asset: { version: '2.0', generator },
    scene: 0,
    scenes: [{ nodes: top }],
    nodes: gltfNodes,
    meshes,
    materials,
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: bin.length }],
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jb = concat([jsonBytes, filled(pad(jsonBytes.length), 0x20)]);
  const bb = concat([bin, filled(pad(bin.length), 0)]);
  const total = 12 + 8 + jb.length + 8 + bb.length;
  const out = concat([u32s(0x46546c67, 2, total), u32s(jb.length, 0x4e4f534a), jb, u32s(bb.length, 0x004e4942), bb]);
  // In Node, callers get a Buffer (a Uint8Array subclass) so existing code keeps working.
  return globalThis.Buffer ? globalThis.Buffer.from(out.buffer, out.byteOffset, out.length) : out;
}
