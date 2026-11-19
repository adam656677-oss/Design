// @ts-check
// Wall-local coordinates: u = distance along wall from start, v = height above wall base.
export const OPENING_PRESETS = {
  door: { width: 3, height: 6 + 8 / 12, sill: 0 },
  window: { width: 3, height: 4, sill: 3 },
};

const area = (poly) =>
  Math.abs(
    poly.reduce((s, p, i) => {
      const q = poly[(i + 1) % poly.length];
      return s + (p.x * q.y - q.x * p.y);
    }, 0) / 2,
  );
const wallLen = (w) => Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);

export function makeOpening(kind, offset, overrides = {}) {
  const p = OPENING_PRESETS[kind];
  if (!p) throw new Error(`Unknown opening kind "${kind}"`);
  return { kind, offset, ...p, ...overrides };
}

// Returns an array of problems (empty if valid).
export function validateOpenings(wall, openings, { minEdge = 0.01 } = {}) {
  const L = wallLen(wall),
    H = wall.height,
    problems = [];
  openings.forEach((o, i) => {
    const tag = `opening ${o.id ?? i}`;
    if (!(o.width > 0) || !(o.height > 0)) problems.push(`${tag}: size must be positive`);
    if (o.sill < 0) problems.push(`${tag}: sill below wall base`);
    if (o.sill + o.height >= H) problems.push(`${tag}: no header left above opening`);
    if (o.offset < minEdge || o.offset + o.width > L - minEdge) problems.push(`${tag}: outside wall length`);
  });
  const rects = openings.map((o, i) => ({ o, i }));
  for (let a = 0; a < rects.length; a++)
    for (let b = a + 1; b < rects.length; b++) {
      const A = rects[a].o,
        B = rects[b].o;
      const overlapU = A.offset < B.offset + B.width - 1e-9 && B.offset < A.offset + A.width - 1e-9;
      const overlapV = A.sill < B.sill + B.height - 1e-9 && B.sill < A.sill + A.height - 1e-9;
      if (overlapU && overlapV) problems.push(`openings ${A.id ?? a} and ${B.id ?? b} overlap`);
    }
  return problems;
}

// Wall face profile for extrusion: outline (CCW) with notches for floor-level openings, plus holes for the rest.
export function wallProfile(wall, openings, opts) {
  const problems = validateOpenings(wall, openings, opts);
  if (problems.length) throw new Error(problems.join('; '));
  const L = wallLen(wall),
    H = wall.height;
  const sorted = [...openings].sort((a, b) => a.offset - b.offset);
  const notches = sorted.filter((o) => o.sill === 0),
    holes = sorted.filter((o) => o.sill > 0);
  const outline = [{ x: 0, y: 0 }];
  for (const o of notches)
    outline.push({ x: o.offset, y: 0 }, { x: o.offset, y: o.height }, { x: o.offset + o.width, y: o.height }, { x: o.offset + o.width, y: 0 });
  outline.push({ x: L, y: 0 }, { x: L, y: H }, { x: 0, y: H });
  const holePolys = holes.map((o) => [
    { x: o.offset, y: o.sill },
    { x: o.offset + o.width, y: o.sill },
    { x: o.offset + o.width, y: o.sill + o.height },
    { x: o.offset, y: o.sill + o.height },
  ]);
  const netArea = area(outline) - holePolys.reduce((s, h) => s + area(h), 0);
  return { outline, holes: holePolys, netArea, grossArea: L * H, openingArea: L * H - netArea };
}

// Map wall-local (u, v) to plan/world coordinates. side: -1..1 across the thickness (0 = centerline).
export function toWorld(wall, u, v, side = 0) {
  const L = wallLen(wall),
    dx = (wall.end.x - wall.start.x) / L,
    dy = (wall.end.y - wall.start.y) / L;
  const off = side * (wall.thickness / 2);
  return { x: wall.start.x + dx * u - dy * off, y: wall.start.y + dy * u + dx * off, z: (wall.baseElevation ?? 0) + v };
}

export function moveOpening(wall, openings, id, newOffset) {
  const next = openings.map((o) => (o.id === id ? { ...o, offset: newOffset } : o));
  const problems = validateOpenings(wall, next);
  if (problems.length) throw new Error(problems.join('; '));
  return next;
}
