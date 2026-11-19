// @ts-check
// Meshes for countertop slabs and backsplash strips. Convex polygons only (every piece the surfaces module makes is a rectangle,
// trapezoid or triangle). Inches, plan x/y, z up, like the cabinet meshes; polygons from buildRoomSurfaces are in feet and are scaled here.
import { feetToInches } from '../core/scale.js';
const signedArea = (p) =>
  p.reduce((s, a, i) => {
    const b = p[(i + 1) % p.length];
    return s + (a.x * b.y - b.x * a.y);
  }, 0) / 2;

export function prismMesh(polygon, z0, z1) {
  if (!Array.isArray(polygon) || polygon.length < 3) throw new Error('A prism needs at least three points');
  if (!(z1 > z0)) throw new Error('A prism needs a positive height');
  const poly = signedArea(polygon) < 0 ? [...polygon].reverse() : polygon; // counter-clockwise, so the faces point outward
  const positions = [],
    normals = [],
    indices = [];
  const quad = (pts, n) => {
    const base = positions.length / 3;
    for (const p of pts) {
      positions.push(p[0], p[1], p[2]);
      normals.push(...n);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const fan = (z, n, flip) => {
    const base = positions.length / 3;
    for (const p of poly) {
      positions.push(p.x, p.y, z);
      normals.push(...n);
    }
    for (let i = 1; i < poly.length - 1; i++) indices.push(base, flip ? base + i + 1 : base + i, flip ? base + i : base + i + 1);
  };
  fan(z1, [0, 0, 1], false);
  fan(z0, [0, 0, -1], true);
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length],
      dx = q.x - p.x,
      dy = q.y - p.y,
      len = Math.hypot(dx, dy);
    if (len < 1e-9) return;
    quad(
      [
        [p.x, p.y, z0],
        [q.x, q.y, z0],
        [q.x, q.y, z1],
        [p.x, p.y, z1],
      ],
      [dy / len, -dx / len, 0],
    );
  });
  return { positions, normals, indices };
}

const toInches = (poly) => poly.map((p) => ({ x: feetToInches(p.x), y: feetToInches(p.y) }));

export function buildSurfaceNodes(surfaces, { stone = [0.55, 0.55, 0.57, 1], splash = [0.8, 0.8, 0.78, 1] } = {}) {
  if (!surfaces) return [];
  const { thickness, counterHeight } = surfaces.settings,
    nodes = [];
  for (const top of surfaces.tops)
    top.polygons.forEach((poly, i) =>
      nodes.push({
        name: `Countertop ${top.id} piece ${i + 1}`,
        mesh: prismMesh(toInches(poly), counterHeight - thickness, counterHeight),
        color: stone,
        extras: { kind: 'countertop', id: top.id, shape: top.kind, areaSqFt: top.areaSqFt },
      }),
    );
  for (const b of surfaces.backsplashes)
    b.strips.forEach((st, i) =>
      nodes.push({
        name: `Backsplash wall ${b.wall} strip ${i + 1}`,
        mesh: prismMesh(toInches(st.polygon), st.z0, st.z1),
        color: splash,
        extras: { kind: 'backsplash', id: `backsplash-wall-${b.wall}`, wall: b.wall },
      }),
    );
  return nodes;
}

// End panels and crown for buildRoomTrim output. Panels are plain slabs beside the cabinet side. Crown is drawn as the box it fits in (see roomTrim.js).
// The toe kick is already part of the cabinet meshes, so it is not drawn again.
export function buildTrimNodes(trim, { wood = [0.82, 0.7, 0.52, 1], molding = [0.9, 0.88, 0.82, 1] } = {}) {
  if (!trim) return [];
  const nodes = [];
  trim.endPanels.forEach((p) =>
    nodes.push({
      name: `End panel ${p.itemId} ${p.side}`,
      mesh: prismMesh(toInches(p.polygon), p.z0, p.z1),
      color: wood,
      extras: { kind: 'endpanel', id: `${p.itemId}-${p.side}`, cabinet: p.itemId, areaSqFt: p.areaSqFt },
    }),
  );
  const { height } = trim.settings.crown;
  trim.crown.boards.forEach((b, i) =>
    nodes.push({
      name: `Crown wall ${b.wall} board ${i + 1}`,
      mesh: prismMesh(toInches(b.polygon), b.top, b.top + height),
      color: molding,
      extras: { kind: 'crown', id: `crown-${b.runId}-${i + 1}`, wall: b.wall, lengthIn: b.lengthIn },
    }),
  );
  return nodes;
}
