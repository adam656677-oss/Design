// @ts-check
// User-defined design elements: a named box-shaped type with bounded parameters, plus optional code references.
import { boxMesh } from '../export/gltf.js';
const BUILT_IN = ['wall', 'door', 'window', 'room', 'floor', 'ceiling', 'cabinet', 'countertop'];
export function createElementRegistry() {
  return new Map();
}
export function defineElementType(reg, def) {
  if (!def || !/^[a-z][a-z0-9-]*$/.test(def.id ?? '')) throw new Error('Type id must be lowercase letters, digits and hyphens');
  if (BUILT_IN.includes(def.id)) throw new Error(`"${def.id}" is a built-in element kind`);
  if (reg.has(def.id)) throw new Error(`Type "${def.id}" already exists`);
  if (!def.label) throw new Error('Type needs a label');
  const params = def.params ?? {};
  for (const [k, p] of Object.entries(params)) {
    if (![p.min, p.max, p.default].every(Number.isFinite)) throw new Error(`Parameter ${k} needs numeric min, max and default`);
    if (!(p.min > 0 && p.min <= p.default && p.default <= p.max)) throw new Error(`Parameter ${k} must satisfy 0 < min <= default <= max`);
  }
  const shape = def.shape ?? {};
  for (const axis of ['width', 'depth', 'height']) {
    const v = shape[axis];
    if (typeof v === 'string' ? !(v in params) : !(v > 0)) throw new Error(`Shape ${axis} must be a positive number or a parameter name`);
  }
  reg.set(def.id, { ...def, params, codeRefs: def.codeRefs ?? [] });
  return def.id;
}
export function createElement(reg, typeId, values = {}, place = {}) {
  const def = reg.get(typeId);
  if (!def) throw new Error(`Unknown element type: ${typeId}`);
  const resolved = {};
  for (const k of Object.keys(values)) if (!(k in def.params)) throw new Error(`Unknown parameter: ${k}`);
  for (const [k, p] of Object.entries(def.params)) {
    const v = values[k] ?? p.default;
    if (!(v >= p.min && v <= p.max)) throw new Error(`${k} must be between ${p.min} and ${p.max}`);
    resolved[k] = v;
  }
  const dim = (a) => (typeof def.shape[a] === 'string' ? resolved[def.shape[a]] : def.shape[a]);
  const size = { width: dim('width'), depth: dim('depth'), height: dim('height') };
  const m = boxMesh(size.width, size.depth, size.height);
  const { x = 0, y = 0, z = 0, rotation = 0 } = place,
    c = Math.cos((rotation * Math.PI) / 180),
    s = Math.sin((rotation * Math.PI) / 180);
  const rot = (a, t) =>
    a.map((_, i) => (i % 3 === 0 ? c * a[i] - s * a[i + 1] + (t ? x : 0) : i % 3 === 1 ? s * a[i - 1] + c * a[i] + (t ? y : 0) : a[i] + (t ? z : 0)));
  const mesh = {
    positions: rot(m.positions, true).map((v) => Math.round(v * 1e6) / 1e6),
    normals: rot(m.normals, false).map((v) => Math.round(v * 1e6) / 1e6),
    indices: m.indices,
  };
  return {
    id: place.id ?? null,
    kind: typeId,
    label: def.label,
    category: def.category ?? 'custom',
    params: resolved,
    size,
    placement: { x, y, z, rotation },
    codeRefs: def.codeRefs,
    mesh,
  };
}
export const toGlbNode = (el) => ({
  name: el.label,
  mesh: el.mesh,
  color: el.color,
  extras: { kind: el.kind, id: el.id, params: el.params, codeRefs: el.codeRefs },
});
