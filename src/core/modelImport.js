// @ts-check
// Read a maker's 3D model (OBJ text or binary glTF, .glb) into one plain triangle mesh, and a maker's top-view drawing (DXF) into plan line
// segments, so an item can be shown with the maker's own shape in the plan, in 3D and in the GLB export.
// Only geometry is read: no textures or materials (the item keeps a single colour). glTF is Y-up and in metres; OBJ is taken as Y-up in the
// units the user picks. The mesh is laid out in the item's frame: x across, y front to back, z up, in feet, with its lowest corner at 0, 0, 0.
// Pure: plain arrays in and out; no DOM, no three.js.

export const MAX_TRIANGLES = 20000;
export const MODEL_UNITS = { m: 3.280839895, cm: 0.03280839895, mm: 0.003280839895, in: 1 / 12, ft: 1 };

/** @typedef {{ positions: number[], indices: number[] }} Mesh */

/** OBJ: v lines and f lines (polygons are fanned into triangles; v/vt/vn and negative indices are understood) */
export function parseObj(text) {
  const verts = [],
    indices = [];
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('v ')) {
      const [x, y, z] = line.slice(2).trim().split(/\s+/).map(Number);
      if (![x, y, z].every(Number.isFinite)) throw new Error(`A vertex line could not be read: "${line.slice(0, 40)}"`);
      verts.push(x, y, z);
    } else if (line.startsWith('f ')) {
      const n = verts.length / 3;
      const ids = line
        .slice(2)
        .trim()
        .split(/\s+/)
        .map((t) => {
          const k = parseInt(t.split('/')[0], 10);
          return k < 0 ? n + k : k - 1;
        });
      if (ids.some((k) => !Number.isInteger(k) || k < 0 || k >= n)) throw new Error(`A face refers to a vertex that is not there: "${line.slice(0, 40)}"`);
      for (let i = 1; i + 1 < ids.length; i++) indices.push(ids[0], ids[i], ids[i + 1]);
    }
  }
  if (!indices.length) throw new Error('No faces found in the OBJ file');
  return { positions: verts, indices };
}

// 4x4 column-major matrices (glTF)
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function trs(node) {
  if (Array.isArray(node.matrix) && node.matrix.length === 16) return node.matrix;
  const [tx, ty, tz] = node.translation ?? [0, 0, 0],
    [qx, qy, qz, qw] = node.rotation ?? [0, 0, 0, 1],
    [sx, sy, sz] = node.scale ?? [1, 1, 1];
  const r = [
    1 - 2 * (qy * qy + qz * qz),
    2 * (qx * qy + qz * qw),
    2 * (qx * qz - qy * qw),
    0,
    2 * (qx * qy - qz * qw),
    1 - 2 * (qx * qx + qz * qz),
    2 * (qy * qz + qx * qw),
    0,
    2 * (qx * qz + qy * qw),
    2 * (qy * qz - qx * qw),
    1 - 2 * (qx * qx + qy * qy),
    0,
    0,
    0,
    0,
    1,
  ];
  const s = [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1];
  const t = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, tx, ty, tz, 1];
  return mul(t, mul(r, s));
}

/** GLB (binary glTF 2.0): every triangle primitive of every mesh in the default scene, with the node transforms applied */
export function parseGlb(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) throw new Error('This is not a binary glTF (.glb) file');
  if (dv.getUint32(4, true) !== 2) throw new Error('Only glTF 2.0 files can be read');
  let off = 12,
    json = null,
    bin = null;
  while (off + 8 <= bytes.byteLength) {
    const len = dv.getUint32(off, true),
      type = dv.getUint32(off + 4, true),
      body = bytes.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(body));
    else if (type === 0x004e4942) bin = body;
    off += 8 + len;
  }
  if (!json) throw new Error('The glTF file has no JSON chunk');
  const read = (accIndex) => {
    const acc = json.accessors?.[accIndex];
    if (!acc) throw new Error('The glTF file refers to a missing accessor');
    if (acc.sparse) throw new Error('Sparse glTF accessors are not supported');
    const view = json.bufferViews?.[acc.bufferView];
    if (!view || !bin || (view.buffer ?? 0) !== 0) throw new Error('Only .glb files with their data inside can be read (not separate .bin files)');
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type],
      size = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[acc.componentType],
      get = {
        5120: (o) => dvb.getInt8(o),
        5121: (o) => dvb.getUint8(o),
        5122: (o) => dvb.getInt16(o, true),
        5123: (o) => dvb.getUint16(o, true),
        5125: (o) => dvb.getUint32(o, true),
        5126: (o) => dvb.getFloat32(o, true),
      }[acc.componentType];
    if (!comps || !size) throw new Error('The glTF file has an accessor type that cannot be read');
    const dvb = new DataView(bin.buffer, bin.byteOffset, bin.byteLength),
      stride = view.byteStride || comps * size,
      base = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0),
      out = [];
    for (let i = 0; i < acc.count; i++) for (let c = 0; c < comps; c++) out.push(get(base + i * stride + c * size));
    return out;
  };
  const positions = [],
    indices = [];
  const walk = (ni, parent) => {
    const node = json.nodes?.[ni];
    if (!node) return;
    const m = mul(parent, trs(node));
    if (node.mesh !== undefined)
      for (const prim of json.meshes?.[node.mesh]?.primitives ?? []) {
        if ((prim.mode ?? 4) !== 4 || prim.attributes?.POSITION === undefined) continue;
        const p = read(prim.attributes.POSITION),
          base = positions.length / 3,
          n = p.length / 3;
        for (let i = 0; i < n; i++) {
          const x = p[i * 3],
            y = p[i * 3 + 1],
            z = p[i * 3 + 2];
          positions.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
        }
        const idx = prim.indices !== undefined ? read(prim.indices) : Array.from({ length: n }, (_, i) => i);
        for (const k of idx) indices.push(base + k);
      }
    for (const c of node.children ?? []) walk(c, m);
  };
  const scene = json.scenes?.[json.scene ?? 0];
  const roots = scene?.nodes ?? (json.nodes ?? []).map((_, i) => i);
  for (const r of roots) walk(r, IDENT);
  if (!indices.length) throw new Error('No triangles found in the glTF file');
  return { positions, indices };
}

/**
 * Lay a mesh out in an item's frame (feet, z up, lowest corner at the origin) and report its size.
 * @param {Mesh} mesh
 * @param {{ unit?: keyof typeof MODEL_UNITS, up?: 'y'|'z' }} [opt] unit of the file; which axis is up in the file (glTF and most OBJ: y)
 */
export function fitModel(mesh, { unit = 'm', up = 'y' } = {}) {
  const k = MODEL_UNITS[unit] ?? 1,
    n = mesh.positions.length / 3;
  if (mesh.indices.length / 3 > MAX_TRIANGLES)
    throw new Error(
      `The model has ${Math.round(mesh.indices.length / 3)} triangles; ${MAX_TRIANGLES} is the most an item can carry. Simplify it in the modelling program first`,
    );
  const pts = [];
  for (let i = 0; i < n; i++) {
    const x = mesh.positions[i * 3],
      y = mesh.positions[i * 3 + 1],
      z = mesh.positions[i * 3 + 2];
    // y-up files: their -z is the back of the model; z-up files are already plan-like
    pts.push(up === 'y' ? [x * k, -z * k, y * k] : [x * k, y * k, z * k]);
  }
  const lo = [0, 1, 2].map((a) => Math.min(...pts.map((p) => p[a]))),
    hi = [0, 1, 2].map((a) => Math.max(...pts.map((p) => p[a])));
  const r = (v) => Math.round(v * 1000) / 1000;
  const positions = pts.flatMap((p) => p.map((v, a) => r(v - lo[a])));
  const size = { w: r(hi[0] - lo[0]), d: r(hi[1] - lo[1]), h: r(hi[2] - lo[2]) };
  if (!(size.w > 0 && size.d > 0 && size.h > 0)) throw new Error('The model is flat or empty');
  return { positions, indices: [...mesh.indices], ...size, triangles: mesh.indices.length / 3 };
}

/** the convex outline of a model seen from above (feet, the model's frame) */
export function topOutline(model) {
  const pts = [];
  for (let i = 0; i < model.positions.length; i += 3) pts.push({ x: model.positions[i], y: model.positions[i + 1] });
  pts.sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [],
    upper = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/**
 * A maker's top-view drawing: line segments from a parsed DXF (parseDxf), in feet, moved so the lower left corner is at 0, 0.
 * @returns {{ lines: number[][], w: number, d: number }} lines as [x0, y0, x1, y1]
 */
export function dxfTopView(parsed, { scale = 1, layers = null } = {}) {
  const segs = [];
  for (const e of parsed.entities) {
    if (layers?.length && !layers.includes(e.layer)) continue;
    if (e.type === 'point') continue;
    const P = e.points;
    for (let k = 0; k + 1 < P.length; k++) segs.push([P[k].x, P[k].y, P[k + 1].x, P[k + 1].y]);
    if (e.closed && P.length > 2) segs.push([P[P.length - 1].x, P[P.length - 1].y, P[0].x, P[0].y]);
  }
  if (!segs.length) throw new Error('The drawing has no lines to show');
  if (segs.length > 20000) throw new Error(`The drawing has ${segs.length} lines; 20000 is the most an item can carry`);
  const x0 = Math.min(...segs.flatMap((s) => [s[0], s[2]])),
    y0 = Math.min(...segs.flatMap((s) => [s[1], s[3]])),
    x1 = Math.max(...segs.flatMap((s) => [s[0], s[2]])),
    y1 = Math.max(...segs.flatMap((s) => [s[1], s[3]]));
  const r = (v) => Math.round(v * 1000) / 1000;
  return {
    lines: segs.map((s) => [r((s[0] - x0) * scale), r((s[1] - y0) * scale), r((s[2] - x0) * scale), r((s[3] - y0) * scale)]),
    w: r((x1 - x0) * scale),
    d: r((y1 - y0) * scale),
  };
}

const finiteArr = (a) => Array.isArray(a) && a.every((v) => Number.isFinite(v));
/** a stored model made safe: finite positions, indices in range, a positive size (feet); null if it cannot be used */
export function cleanModel(m) {
  if (!m || !finiteArr(m.positions) || !finiteArr(m.indices) || !(m.w > 0 && m.d > 0 && m.h > 0)) return null;
  const n = m.positions.length / 3;
  if (m.positions.length % 3 || m.indices.length % 3 || m.indices.some((i) => i < 0 || i >= n)) return null;
  return { positions: m.positions, indices: m.indices, w: m.w, d: m.d, h: m.h, name: String(m.name ?? '').slice(0, 80) };
}
