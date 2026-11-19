// @ts-check
// Things that go through a roof: chimneys and skylights. A chimney is a rectangular masonry stack that rises through the roof; the rule used is the common residential one (IRC R1003.9):
// it ends at least 3 ft above the highest point where it passes through the roof and at least 2 ft above any part of the roof within 10 ft of it. A skylight is a glazed unit set on a curb
// on one planar roof face. Both stand on a roof (by id) and are checked against that roof's faces. Plan feet; heights are feet above the floor of the roof's level, like the roof's.
// The clearances and the 3 and 2 ft rule are starting values to confirm with the local code; flashing, flues, liners and framing around the openings are not drawn or sized. Pure.
import { planeOf } from './dormers.js';

const r2 = (x) => Math.round(x * 100) / 100,
  r3 = (x) => Math.round(x * 1000) / 1000;
const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const inside = (pt, poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
};

export function normalizeChimney(raw = {}) {
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Chimney'),
    roofId: String(raw.roofId ?? ''),
    x: num(raw.x, 0, -1e4, 1e4),
    y: num(raw.y, 0, -1e4, 1e4),
    width: num(raw.width, 2.5, 1, 8),
    depth: num(raw.depth, 2, 1, 8),
    rotation: num(raw.rotation, 0, -180, 180),
    base: num(raw.base, 0, -30, 60),
    extra: num(raw.extra, 0, 0, 20),
  }; // base: where it starts (feet above the level's floor); extra: height added over what the rule asks
}
export function normalizeSkylight(raw = {}) {
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Skylight'),
    roofId: String(raw.roofId ?? ''),
    x: num(raw.x, 0, -1e4, 1e4),
    y: num(raw.y, 0, -1e4, 1e4),
    width: num(raw.width, 2, 1, 8),
    length: num(raw.length, 3, 1, 10),
    curb: num(raw.curb, 0.3, 0.1, 1),
    kind: raw.kind === 'venting' ? 'venting' : 'fixed',
  };
}

// the roof surface height at a plan point, or null if the point is not over a face
export function roofHeightAt(rp, p) {
  for (const f of rp.faces ?? [])
    if (f.poly2 && f.poly3?.length >= 3 && inside(p, f.poly2)) {
      const pl = f.plane ?? planeOf(f.poly3);
      return pl.A * p.x + pl.B * p.y + pl.C;
    }
  return null;
}
const faceAt = (rp, p) => (rp.faces ?? []).find((f) => f.poly2 && f.poly3?.length >= 3 && inside(p, f.poly2));
const rot = (c, deg) => {
  const a = (deg * Math.PI) / 180,
    co = Math.cos(a),
    s = Math.sin(a);
  return (dx, dy) => ({ x: c.x + dx * co - dy * s, y: c.y + dx * s + dy * co });
};

export function planChimney(input, roofPlans = []) {
  const c = normalizeChimney(input),
    problems = [],
    notes = [],
    fail = (m) => ({ chimney: c, ok: false, problems: [...problems, m], notes, geometry: null, quantities: null });
  const rp = roofPlans.find((r) => r.roof.id === c.roofId);
  if (!rp) return fail('The chimney needs a roof: the one it stood on is gone or not chosen');
  const at = rot({ x: c.x, y: c.y }, c.rotation),
    corners = [at(-c.width / 2, -c.depth / 2), at(c.width / 2, -c.depth / 2), at(c.width / 2, c.depth / 2), at(-c.width / 2, c.depth / 2)];
  const zs = corners.map((q) => roofHeightAt(rp, q));
  if (zs.some((z) => z === null)) return fail('The chimney is not wholly on the roof: move it onto the roof');
  // the highest roof under the footprint: its corners and a grid across it (a ridge can run through the middle)
  let zPass = Math.max(...zs);
  const back = rot({ x: c.x, y: c.y }, c.rotation);
  for (let dx = -c.width / 2; dx <= c.width / 2 + 1e-9; dx += 0.25)
    for (let dy = -c.depth / 2; dy <= c.depth / 2 + 1e-9; dy += 0.25) {
      const z = roofHeightAt(rp, back(dx, dy));
      if (z !== null && z > zPass) zPass = z;
    }
  // the highest roof within 10 ft of the chimney, sampled over the roof faces
  let zNear = -Infinity;
  const R = 10 + Math.hypot(c.width, c.depth) / 2;
  for (let dx = -R; dx <= R; dx += 0.5)
    for (let dy = -R; dy <= R; dy += 0.5) {
      if (Math.hypot(dx, dy) > R) continue;
      const q = { x: c.x + dx, y: c.y + dy };
      const nearest = Math.min(...corners.map((k) => Math.hypot(q.x - k.x, q.y - k.y)));
      if (nearest > 10 + 1e-9 && !inside(q, corners)) continue;
      const z = roofHeightAt(rp, q);
      if (z !== null && z > zNear) zNear = z;
    }
  const top = r3(Math.max(zPass + 3, zNear + 2) + c.extra),
    above = r3(top - zPass);
  const cap = [
    at(-c.width / 2 - 0.17, -c.depth / 2 - 0.17),
    at(c.width / 2 + 0.17, -c.depth / 2 - 0.17),
    at(c.width / 2 + 0.17, c.depth / 2 + 0.17),
    at(-c.width / 2 - 0.17, c.depth / 2 + 0.17),
  ];
  const flue = [at(-0.35, -0.35), at(0.35, -0.35), at(0.35, 0.35), at(-0.35, 0.35)];
  const geometry = {
    corners: corners.map((q) => ({ x: r3(q.x), y: r3(q.y) })),
    cap: cap.map((q) => ({ x: r3(q.x), y: r3(q.y) })),
    flue: flue.map((q) => ({ x: r3(q.x), y: r3(q.y) })),
    base: c.base,
    top,
    capTop: r3(top + 0.25),
    flueTop: r3(top + 0.75),
    passZ: r3(zPass),
    center: { x: c.x, y: c.y },
  };
  const quantities = {
    height: r3(top - c.base),
    aboveRoof: above,
    throughRoof: r3(zPass - Math.min(...zs)),
    highestNear: r2(zNear),
    masonryVolume: r2(c.width * c.depth * (top - c.base)),
    faceArea: r2(2 * (c.width + c.depth) * (top - c.base)),
  };
  if (c.width < 1.5 || c.depth < 1.2) problems.push('A chimney under 18 x 14 in does not leave room for a flue and its walls: make it bigger');
  notes.push(
    `Top: ${r2(above)} ft over the highest point it passes through (3 ft needed) and ${r2(top - zNear)} ft over the highest roof within 10 ft (2 ft needed). Confirm with the local code, and keep combustible framing the distance the code asks from the masonry.`,
  );
  return {
    chimney: c,
    ok: problems.length === 0,
    problems,
    notes,
    geometry,
    quantities,
    roofId: rp.roof.id,
    levelId: rp.roof.levelId,
    faceEdge: faceAt(rp, { x: c.x, y: c.y })?.edge ?? null,
  };
}

export function planSkylight(input, roofPlans = []) {
  const s = normalizeSkylight(input),
    problems = [],
    notes = [],
    fail = (m) => ({ skylight: s, ok: false, problems: [...problems, m], notes, geometry: null, quantities: null });
  const rp = roofPlans.find((r) => r.roof.id === s.roofId);
  if (!rp) return fail('The skylight needs a roof: the one it was on is gone or not chosen');
  const P = { x: s.x, y: s.y },
    face = faceAt(rp, P);
  if (!face) return fail('The skylight is not on a roof face: move it onto the roof');
  const pl = face.plane ?? planeOf(face.poly3),
    g = Math.hypot(pl.A, pl.B);
  if (g < 1e-6) return fail('A flat roof has no slope for a skylight to sit on: use a curb-mounted unit on a flat roof by adding it to a sloped face');
  const Dn = { x: -pl.A / g, y: -pl.B / g },
    Rt = { x: Dn.y, y: -Dn.x },
    run = Math.sqrt(1 + g * g),
    zAt = (x, y) => pl.A * x + pl.B * y + pl.C;
  const corner = (r, u) => {
    const x = P.x + Rt.x * r - Dn.x * (u / run),
      y = P.y + Rt.y * r - Dn.y * (u / run);
    return { x: r3(x), y: r3(y), z: r3(zAt(x, y)) };
  }; // r across, u along the slope (3D distance), up the slope positive
  const base = [corner(-s.width / 2, -s.length / 2), corner(s.width / 2, -s.length / 2), corner(s.width / 2, s.length / 2), corner(-s.width / 2, s.length / 2)];
  for (const b of base)
    if (!inside(b, face.poly2)) {
      problems.push('The skylight runs off the roof face: make it smaller, or move it onto the middle of the face');
      break;
    }
  const glass = base.map((b) => ({ ...b, z: r3(b.z + s.curb) }));
  const geometry = { base, glass, curb: s.curb, outline: base.map((b) => ({ x: b.x, y: b.y })), frontDir: Dn, right: Rt };
  const quantities = { area: r2(s.width * s.length), flashingFeet: r2(2 * (s.width + s.length)), pitch: r2(g * 12) };
  if (g * 12 < 3) notes.push("Skylights on a roof under 3:12 often need a manufacturer's low-slope kit.");
  notes.push(
    'The roof framing is not cut open for the skylight in the quantities: its area and rafters include the opening. Flashing and the light shaft are not drawn.',
  );
  return { skylight: s, ok: problems.length === 0, problems, notes, geometry, quantities, roofId: rp.roof.id, levelId: rp.roof.levelId, faceEdge: face.edge };
}
