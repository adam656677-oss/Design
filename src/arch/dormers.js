// Dormers (gable, shed or hip): a small box standing on a sloping roof face, with a window in its front wall. Its front wall stands on the roof surface, its sides (cheeks) are triangles that
// rise out of the roof, and its two roof planes slope up to a ridge that runs back until it meets the main roof. The front is the downhill side of the face it stands on. Plan feet;
// heights are feet above the plate of the roof's level, like the roof's own. Gable, shed and hip dormers on planar faces: no doghouse across a ridge, no framing detail.
// Pure: no document, no drawing.
import { openingType } from '../core/openingLibrary.js';
import { inchesToFeet } from '../core/scale.js';

const r3 = (x) => Math.round(x * 1000) / 1000;
export function planeOf(poly3) {
  const p = poly3[0];
  for (let i = 1; i < poly3.length - 1; i++) {
    const a = poly3[i],
      b = poly3[i + 1],
      ux = a.x - p.x,
      uy = a.y - p.y,
      uz = a.z - p.z,
      vx = b.x - p.x,
      vy = b.y - p.y,
      vz = b.z - p.z,
      nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    if (Math.abs(nz) > 1e-9) return { A: -nx / nz, B: -ny / nz, C: p.z + (nx * p.x + ny * p.y) / nz };
  }
  return { A: 0, B: 0, C: poly3[0].z };
}
const inside = (pt, poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
};
const area3 = (q) => {
  let s = 0;
  for (let i = 1; i < q.length - 1; i++) {
    const a = q[0],
      b = q[i],
      c = q[i + 1],
      ux = b.x - a.x,
      uy = b.y - a.y,
      uz = b.z - a.z,
      vx = c.x - a.x,
      vy = c.y - a.y,
      vz = c.z - a.z;
    s += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return s;
};

export const DORMER_TYPES = ['gable', 'shed', 'hip'];
export function normalizeDormer(raw = {}) {
  const n = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Dormer'),
    type: DORMER_TYPES.includes(raw.type) ? raw.type : 'gable',
    roofId: String(raw.roofId ?? ''),
    x: n(raw.x, 0, -1e4, 1e4),
    y: n(raw.y, 0, -1e4, 1e4),
    width: n(raw.width, 4, 2, 16),
    wallHeight: n(raw.wallHeight, 4, 2, 10),
    pitch: n(raw.pitch, 0, 0, 24),
    windowType: openingType(raw.windowType)?.kind === 'window' ? raw.windowType : 'win-dh-3048',
  }; // pitch 0: the same as the roof under it
}

export function planDormer(input, roofPlans = []) {
  const d = normalizeDormer(input),
    problems = [],
    notes = [],
    fail = (m) => ({ dormer: d, ok: false, problems: [...problems, m], notes, geometry: null, quantities: null });
  const rp = roofPlans.find((r) => r.roof.id === d.roofId);
  if (!rp) return fail('The dormer needs a roof: the one it stood on is gone or not chosen');
  const P = { x: d.x, y: d.y },
    face = (rp.faces ?? []).find((f) => f.poly2 && inside(P, f.poly2) && f.poly3?.length >= 3);
  if (!face) return fail('The dormer is not on a roof face: move it onto the roof');
  const pl = face.plane ?? planeOf(face.poly3),
    g = Math.hypot(pl.A, pl.B);
  if (g < 1e-6) return fail('A flat roof has no slope to stand a dormer on');
  const Dn = { x: -pl.A / g, y: -pl.B / g },
    Rt = { x: Dn.y, y: -Dn.x },
    zAt = (x, y) => pl.A * x + pl.B * y + pl.C,
    zf = zAt(P.x, P.y);
  const w = d.width,
    type = d.type;
  const ds = d.pitch ? d.pitch / 12 : type === 'shed' ? Math.min(g * 0.5, 0.25) : g,
    ze = zf + d.wallHeight,
    zr = ze + (w / 2) * ds,
    dE = d.wallHeight / g,
    dR = (zr - zf) / g;
  const pt = (u, r, z) => ({ x: r3(P.x + Rt.x * r - Dn.x * u), y: r3(P.y + Rt.y * r - Dn.y * u), z: r3(z) }); // u back up the slope from the front, r to the right
  const FL = pt(0, -w / 2, zf),
    FR = pt(0, w / 2, zf),
    FLt = pt(0, -w / 2, ze),
    FRt = pt(0, w / 2, ze);
  let geometry, top;
  if (type === 'shed') {
    if (ds >= g - 1e-6) return fail(`A shed dormer's roof must be flatter than the roof under it (${r3(g * 12)}:12): lower its pitch`);
    const u = (ze - zf) / (g - ds),
      zb = zf + g * u,
      BL = pt(u, -w / 2, zb),
      BR = pt(u, w / 2, zb);
    geometry = {
      front: [FL, FR, FRt, FLt],
      gable: null,
      roofs: [[FLt, FRt, BR, BL]],
      cheeks: [
        [FL, FLt, BL],
        [FR, BR, FRt],
      ],
      outline: [FL, FR, BR, BL],
      ridge: null,
      valleys: [],
      hips: [],
      flashing: [[BL, BR]],
      eave: [FLt, FRt],
    };
    top = zb;
    for (const c of [BL, BR])
      if (!inside(c, face.poly2)) problems.push("The dormer's back corners run off the roof face: make it narrower or lower, or move it up the slope");
  } else {
    const apexF = pt(0, 0, zr),
      apexB = pt(dR, 0, zr),
      BL = pt(dE, -w / 2, ze),
      BR = pt(dE, w / 2, ze);
    if (type === 'hip') {
      const apexF2 = pt(w / 2, 0, zr);
      if (dR < w / 2) return fail('A hip dormer this wide meets the roof before its ridge starts: make it narrower or taller');
      geometry = {
        front: [FL, FR, FRt, FLt],
        gable: null,
        roofs: [
          [FLt, FRt, apexF2],
          [FLt, apexF2, apexB, BL],
          [FRt, BR, apexB, apexF2],
        ],
        cheeks: [
          [FL, FLt, BL],
          [FR, BR, FRt],
        ],
        outline: [FL, FR, BR, apexB, BL],
        ridge: [apexF2, apexB],
        valleys: [
          [BL, apexB],
          [BR, apexB],
        ],
        hips: [
          [FLt, apexF2],
          [FRt, apexF2],
        ],
        flashing: [],
        eave: [FLt, FRt],
      };
    } else
      geometry = {
        front: [FL, FR, FRt, FLt],
        gable: [FLt, FRt, apexF],
        roofs: [
          [FLt, apexF, apexB, BL],
          [FRt, BR, apexB, apexF],
        ],
        cheeks: [
          [FL, FLt, BL],
          [FR, BR, FRt],
        ],
        outline: [FL, FR, BR, apexB, BL],
        ridge: [apexF, apexB],
        valleys: [
          [BL, apexB],
          [BR, apexB],
        ],
        hips: [],
        flashing: [],
        eave: [FLt, FRt],
      };
    top = zr;
    for (const [name, q] of [
      ['front corners', [FL, FR]],
      ['back corners', [BL, BR]],
      ['ridge', [apexB]],
    ])
      if (q.some((c) => !inside(c, face.poly2))) problems.push(`The dormer's ${name} run off the roof face: make it narrower, lower, or move it up the slope`);
  }
  if (type === 'shed')
    for (const c of [FL, FR])
      if (!inside(c, face.poly2)) problems.push("The dormer's front corners run off the roof face: make it narrower, or move it up the slope");
  const win = openingType(d.windowType),
    winH = Math.min(win.height, d.wallHeight - 1),
    winW = Math.min(win.width, w - 1.2);
  if (d.wallHeight < win.height + 0.8)
    notes.push(
      `The front wall is ${r3(d.wallHeight)} ft high and the ${win.name.toLowerCase()} is ${r3(win.height)} ft: the window is shortened to fit; give the dormer a taller wall or pick a smaller window`,
    );
  if (top - zf > 12) notes.push('A tall dormer: check the ridge height and framing');
  geometry.window = { u0: (w - winW) / 2, u1: (w + winW) / 2, z0: zf + 0.5, z1: zf + 0.5 + winH, type: d.windowType };
  geometry.frontDir = Dn;
  geometry.right = Rt;
  const len3 = (a, b2) => Math.hypot(b2.x - a.x, b2.y - a.y, b2.z - a.z),
    roofArea = r3(geometry.roofs.reduce((a, q) => a + area3(q), 0)),
    wallArea = r3(area3(geometry.front) + (geometry.gable ? area3(geometry.gable) : 0) + geometry.cheeks.reduce((a, q) => a + area3(q), 0));
  const quantities = {
    roofArea,
    wallArea,
    ridgeLength: geometry.ridge ? r3(len3(...geometry.ridge)) : 0,
    valleyLength: r3(geometry.valleys.reduce((a, [p1, p2]) => a + len3(p1, p2), 0)),
    hipLength: r3(geometry.hips.reduce((a, [p1, p2]) => a + len3(p1, p2), 0)),
    flashingLength: r3(geometry.flashing.reduce((a, [p1, p2]) => a + len3(p1, p2), 0)),
    ridgeHeight: r3(top),
    frontHeight: r3(ze - zf),
  };
  notes.push('The main roof is not cut open under the dormer in the quantities: its area and rafters include the part the dormer covers.');
  return { dormer: d, ok: problems.length === 0, problems, notes, geometry, quantities, roofId: rp.roof.id, levelId: rp.roof.levelId, faceEdge: face.edge };
}
