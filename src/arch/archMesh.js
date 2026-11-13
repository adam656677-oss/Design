// 3D meshes for stairs, roofs, floor framing and terrain, in the same node shape the project export and the viewport use: { name, mesh: { positions, indices }, color, extras }.
// Inches, plan x and y, z up (the viewport turns that into its own axes). Pure; no three.js here.
import { stairBoxes } from './stairs.js';
import { LUMBER } from './joists.js';
import { feetToInches } from '../core/scale.js';
import { levelOf } from './levels.js';

const box = (x0, y0, z0, x1, y1, z1) => ({
  positions: [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1],
  indices: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
});
function merge(meshes) {
  const positions = [], indices = [];
  for (const m of meshes) { const base = positions.length / 3; positions.push(...m.positions); for (const i of m.indices) indices.push(i + base); }
  return { positions, indices };
}
const fan = (pts) => { const indices = []; for (let i = 1; i < pts.length - 1; i++) indices.push(0, i, i + 1); return { positions: pts.flatMap((p) => [p.x, p.y, p.z]), indices }; };
// a wall under a roof line that may bend (a gable beside a valley): vertical strips from the flat base up to each stretch of the line
const gableWall = (g, toIn) => {
  if (!g.top || g.top.length < 2) return fan(g.poly3.map(toIn));
  const top = g.top.map(toIn), base = toIn({ x: 0, y: 0, z: g.base ?? 0 }).z, parts = [];
  for (let i = 0; i + 1 < top.length; i++) {
    const a = top[i], b = top[i + 1];
    parts.push({ positions: [a.x, a.y, base, b.x, b.y, base, b.x, b.y, b.z, a.x, a.y, a.z], indices: [0, 1, 2, 0, 2, 3] });
  }
  return merge(parts);
};
const slab = (poly3, thickness) => {                                              // a roof face with a little thickness, so it shows from below too
  const top = fan(poly3), bottom = fan(poly3.map((p) => ({ ...p, z: p.z - thickness })));
  return merge([top, { positions: bottom.positions, indices: [...bottom.indices].reverse() }]);
};

export function buildArchNodes(arch, { ceilingHeightFt = 8, levels = [] } = {}) {
  const nodes = [], IN = feetToInches(1);
  if (!arch) return nodes;
  const lvl = (id) => (levels.length > 1 && id ? levelOf(levels, id) : null), elev = (id) => lvl(id)?.elevation ?? 0;      // feet

  for (const p of arch.roofs ?? []) {
    if (!p.faces?.length) continue;
    const up = elev(p.roof.levelId), toIn = (q) => ({ x: q.x * IN, y: q.y * IN, z: (q.z + up) * IN });
    nodes.push({ name: `Roof ${p.roof.name}`, mesh: merge(p.faces.map((f) => slab(f.poly3.map(toIn), 2))), color: [0.55, 0.3, 0.2, 1], extras: { kind: 'roof', id: p.roof.id } });
    const gables = p.gables.filter((g) => g.poly3.length >= 3);
    if (gables.length) nodes.push({ name: `Gable ends ${p.roof.name}`, mesh: merge(gables.map((g) => gableWall(g, toIn))), color: [0.9, 0.88, 0.8, 1], extras: { kind: 'gable', id: p.roof.id } });
  }

  for (const sp of arch.stairs ?? []) {
    const s = sp.stair, c = Math.cos((s.rotation * Math.PI) / 180), n = Math.sin((s.rotation * Math.PI) / 180), ox = s.x * IN, oy = s.y * IN, oz = elev(s.levelId) * IN;
    const to = (x, y) => ({ x: ox + x * c - y * n, y: oy + x * n + y * c });
    const parts = { tread: [], riser: [], landing: [] };
    for (const b of stairBoxes(s)) {
      // a box in local inches, rotated about the vertical axis: its four plan corners are carried over and the box rebuilt as a prism
      const q = [to(b.x0, b.y0), to(b.x1, b.y0), to(b.x1, b.y1), to(b.x0, b.y1)];
      const pos = [...q.flatMap((p) => [p.x, p.y, b.z0 + oz]), ...q.flatMap((p) => [p.x, p.y, b.z1 + oz])];
      parts[b.kind]?.push({ positions: pos, indices: box(0, 0, 0, 1, 1, 1).indices });
    }
    if (parts.tread.length || parts.landing.length) nodes.push({ name: `Stair ${s.name} treads`, mesh: merge([...parts.tread, ...parts.landing]), color: [0.72, 0.55, 0.35, 1], extras: { kind: 'stair', id: s.id } });
    if (parts.riser.length) nodes.push({ name: `Stair ${s.name} risers`, mesh: merge(parts.riser), color: [0.85, 0.8, 0.7, 1], extras: { kind: 'stair-risers', id: s.id } });
  }

  for (const fp of arch.floors ?? []) {
    if (!fp.pieces?.length) continue;
    const L = LUMBER[fp.floor.size], depth = L.d, top = (fp.floor.mode === 'ceiling' ? feetToInches(lvl(fp.floor.levelId)?.height ?? ceilingHeightFt) : 0) + elev(fp.floor.levelId) * IN, meshes = [];
    for (const piece of fp.pieces) {
      const a = piece.from, b = piece.to, x0 = Math.min(a.x, b.x) * IN, x1 = Math.max(a.x, b.x) * IN, y0 = Math.min(a.y, b.y) * IN, y1 = Math.max(a.y, b.y) * IN, t = L.t / 2;
      const alongX = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
      meshes.push(box(alongX ? x0 : x0 - t, alongX ? y0 - t : y0, top - depth, alongX ? x1 : x1 + t, alongX ? y1 + t : y1, top));
    }
    nodes.push({ name: `Framing ${fp.floor.name}`, mesh: merge(meshes), color: [0.82, 0.68, 0.45, 1], extras: { kind: 'framing', id: fp.floor.id } });
  }

  const t = arch.site?.terrain;
  if (t?.triangles?.length) {
    const positions = [], indices = [];
    t.triangles.forEach((tri, k) => { for (const v of tri) positions.push(v.x * IN, v.y * IN, v.z * IN); indices.push(k * 3, k * 3 + 1, k * 3 + 2); });
    // the triangles come counter-clockwise in plan; make sure they face up
    for (let k = 0; k < indices.length; k += 3) { const [a, b, c] = [indices[k], indices[k + 1], indices[k + 2]], cross = (positions[b * 3] - positions[a * 3]) * (positions[c * 3 + 1] - positions[a * 3 + 1]) - (positions[c * 3] - positions[a * 3]) * (positions[b * 3 + 1] - positions[a * 3 + 1]); if (cross < 0) { indices[k + 1] = c; indices[k + 2] = b; } }
    nodes.push({ name: 'Terrain', mesh: { positions, indices }, color: [0.45, 0.55, 0.3, 1], extras: { kind: 'terrain', id: 'site' } });
  }
  return nodes;
}
