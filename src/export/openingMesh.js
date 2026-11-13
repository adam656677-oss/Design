// 3D for a door or window: its frame, and the glass or the door leaf, as simple boxes standing in the wall's hole. Plan feet in, plan feet out (the caller scales to inches).
// Types come from src/core/openingLibrary.js: glazing, leaves and operation decide what is drawn. A closed door is a slab; a window has a pane in its frame.
import { openingType, casingById } from '../core/openingLibrary.js';
import { inchesToFeet } from '../core/scale.js';

const CUBE = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];

export function buildOpeningParts(wall, op, baseElevation = 0) {
  const L = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y), d = { x: (wall.end.x - wall.start.x) / L, y: (wall.end.y - wall.start.y) / L }, n = { x: -d.y, y: d.x };
  const t = wall.thickness ?? 0.375, lib = openingType(op.type), oper = lib?.operation ?? (op.kind === 'door' ? 'swing' : 'fixed'), fw = Math.min(0.16, op.width / 6, op.height / 6);
  const P = (u, v, s) => [wall.start.x + d.x * u + n.x * s, wall.start.y + d.y * u + n.y * s, baseElevation + v];
  const box = (u0, u1, v0, v1, s0, s1) => {
    const pos = []; for (const v of [v0, v1]) for (const [u, s] of [[u0, s0], [u1, s0], [u1, s1], [u0, s1]]) pos.push(...P(u, v, s));
    // keep the faces pointing outward whichever way the wall runs
    const ux = u1 - u0, sx = s1 - s0, flip = (d.x * n.y - d.y * n.x) * ux * sx < 0;
    return { positions: pos, indices: flip ? CUBE.map((v, i, a) => a[i - (i % 3) + (2 - (i % 3))]) : CUBE.slice() };
  };
  const u0 = op.offset, u1 = op.offset + op.width, v0 = op.sill, v1 = op.sill + op.height, depth = t * 0.8, parts = [];
  const frame = [box(u0, u0 + fw, v0, v1, -depth / 2, depth / 2), box(u1 - fw, u1, v0, v1, -depth / 2, depth / 2), box(u0 + fw, u1 - fw, v1 - fw, v1, -depth / 2, depth / 2)];
  if (op.kind === 'window') frame.push(box(u0 + fw, u1 - fw, v0, v0 + fw * 1.4, -depth / 2 - 0.03, depth / 2 + 0.03));
  parts.push({ name: 'frame', mesh: frame, color: [0.94, 0.93, 0.9, 1] });
  const inner = { u0: u0 + fw, u1: u1 - fw, v0: op.kind === 'window' ? v0 + fw * 1.4 : v0, v1: v1 - fw };
  const glass = (a, b, c, e) => box(a, b, c, e, -0.012, 0.012);
  if (op.kind === 'window') {
    const leaves = lib?.leaves ?? 1, w = (inner.u1 - inner.u0) / leaves, g = [];
    for (let k = 0; k < leaves; k++) g.push(glass(inner.u0 + k * w + (leaves > 1 ? 0.01 : 0), inner.u0 + (k + 1) * w - (leaves > 1 ? 0.01 : 0), inner.v0, inner.v1));
    parts.push({ name: 'glass', mesh: g, color: [0.66, 0.82, 0.92, 0.35] });
    if (oper === 'double-hung' || oper === 'single-hung') parts.push({ name: 'sash', mesh: [box(inner.u0, inner.u1, (inner.v0 + inner.v1) / 2 - 0.03, (inner.v0 + inner.v1) / 2 + 0.03, -0.03, 0.03)], color: [0.94, 0.93, 0.9, 1] });
  } else if (oper === 'garage') parts.push({ name: 'door', mesh: [box(inner.u0, inner.u1, inner.v0, inner.v1, -0.06, 0.06)], color: [0.9, 0.9, 0.88, 1] });
  else if (oper === 'sliding') parts.push({ name: 'glass', mesh: [glass(inner.u0, (inner.u0 + inner.u1) / 2, inner.v0, inner.v1), glass((inner.u0 + inner.u1) / 2, inner.u1, inner.v0, inner.v1)], color: [0.66, 0.82, 0.92, 0.35] });
  else {
    const leaves = lib?.leaves ?? 1, w = (inner.u1 - inner.u0) / leaves, slabs = [], g = [], gl = lib?.glazing ?? 0;
    for (let k = 0; k < leaves; k++) {
      const a = inner.u0 + k * w + 0.01, b = inner.u0 + (k + 1) * w - 0.01;
      slabs.push(box(a, b, inner.v0, inner.v1, -0.06, 0.06));
      if (gl > 0) g.push(box(a + (b - a) * 0.15, b - (b - a) * 0.15, inner.v1 - (inner.v1 - inner.v0) * (gl * 0.85 + 0.08), inner.v1 - (inner.v1 - inner.v0) * 0.08, -0.075, 0.075));
    }
    parts.push({ name: 'leaf', mesh: slabs, color: [0.62, 0.45, 0.3, 1] });
    if (g.length) parts.push({ name: 'glass', mesh: g, color: [0.66, 0.82, 0.92, 0.45] });
  }
  // casings: the inside one on the left of the wall's direction (the room side), the outside one on the right
  const casings = [];
  for (const [id, side] of [[op.casing, 1], [op.casingOut, -1]]) {
    const c = casingById(id); if (!c) continue; const cw = inchesToFeet(c.width), aprons = op.kind === 'window' && c.sill, s0 = side * (t / 2), s1 = side * (t / 2 + 0.05), bottom = aprons ? v0 - cw : v0, headTop = v1 + cw + (c.head ? 0.12 : 0);
    casings.push(box(u0 - cw, u1 + cw, v1, headTop, Math.min(s0, s1), Math.max(s0, s1)), box(u0 - cw, u0, bottom, v1, Math.min(s0, s1), Math.max(s0, s1)), box(u1, u1 + cw, bottom, v1, Math.min(s0, s1), Math.max(s0, s1)));
    if (aprons) casings.push(box(u0 - cw, u1 + cw, v0 - cw, v0, Math.min(s0, s1), Math.max(s0, s1)));
  }
  if (casings.length) parts.push({ name: 'casing', mesh: casings, color: [0.95, 0.94, 0.9, 1] });
  return parts;
}
