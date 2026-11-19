// @ts-check
import { solveJunctions } from './junctions.js';

const EPS = 1e-6;
const same = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < EPS;
const dir = (a, b) => {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  return { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
};

function intersect(p, r, q, s) {
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < EPS) return null;
  const t = ((q.x - p.x) * s.y - (q.y - p.y) * s.x) / den;
  return { x: p.x + t * r.x, y: p.y + t * r.y };
}

// Legacy two-wall helper; retained for callers expecting inner/outer points.
export function mitreCorner(w1, w2) {
  for (const k1 of ['start', 'end'])
    for (const k2 of ['start', 'end']) {
      if (!same(w1[k1], w2[k2])) continue;
      const c = w1[k1];
      const u1 = dir(c, k1 === 'end' ? w1.start : w1.end);
      const u2 = dir(c, k2 === 'end' ? w2.start : w2.end);
      const pts = [];
      for (const s1 of [1, -1])
        for (const s2 of [1, -1]) {
          const p = { x: c.x - ((u1.y * w1.thickness) / 2) * s1, y: c.y + ((u1.x * w1.thickness) / 2) * s1 };
          const q = { x: c.x - ((u2.y * w2.thickness) / 2) * s2, y: c.y + ((u2.x * w2.thickness) / 2) * s2 };
          const pt = intersect(p, u1, q, u2);
          if (!pt) return null;
          pts.push({ pt, side: (pt.x - c.x) * (u1.x + u2.x) + (pt.y - c.y) * (u1.y + u2.y) });
        }
      pts.sort((a, b) => b.side - a.side);
      return { joint: c, inner: pts[0].pt, outer: pts[3].pt };
    }
  return null;
}

// Full geometry API: split pieces, junction nodes and solver warnings.
// Coordinates and thickness remain in the input project's units.
export function buildWallJoins(project, options = {}) {
  return solveJunctions(project.walls, options);
}

// Ordinary mitres retain their original record shape. General junctions have
// kind/wallIds/pieceIds/corners instead of the two-wall inner/outer fields.
// Free ends and straight continuations are available via buildWallJoins only.
export function findJoints(project, options = {}) {
  const walls = Object.values(project.walls);
  const byId = new Map(walls.map((w) => [w.id, w]));
  const solved = buildWallJoins(project, options);
  const out = [];
  for (const node of solved.nodes) {
    if (node.kind === 'end' || node.kind === 'straight') continue;
    const wallIds = [...new Set(node.arms.map((a) => a.wallId))];
    if (node.kind === 'corner' && wallIds.length === 2 && node.corners.every((c) => c.kind === 'miter')) {
      const pair = walls.filter((w) => wallIds.includes(w.id));
      const legacy = mitreCorner(byId.get(pair[0].id), byId.get(pair[1].id));
      if (legacy) {
        out.push({ a: pair[0].id, b: pair[1].id, ...legacy });
        continue;
      }
    }
    out.push({
      id: node.id,
      kind: node.kind,
      joint: node.point,
      wallIds,
      pieceIds: node.arms.map((a) => a.pieceId),
      corners: node.corners,
    });
  }
  return out;
}
