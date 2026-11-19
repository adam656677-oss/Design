// @ts-check
// 3D for a door or window: its frame, and the glass or the door leaf, as simple boxes standing in the wall's hole. Plan feet in, plan feet out (the caller scales to inches).
// Types come from src/core/openingLibrary.js: glazing, leaves and operation decide what is drawn. A closed door is a slab; a window has a pane in its frame.
import { openingType, casingById } from '../core/openingLibrary.js';
import { inchesToFeet } from '../core/scale.js';
import { shapeOutline, spandrels, hasShape, bayLayout, bayRoof } from '../core/openingShapes.js';

const CUBE = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];

export function buildOpeningParts(wall, op, baseElevation = 0) {
  const L = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y),
    d = { x: (wall.end.x - wall.start.x) / L, y: (wall.end.y - wall.start.y) / L },
    n = { x: -d.y, y: d.x };
  const t = wall.thickness ?? 0.375,
    lib = openingType(op.type),
    oper = lib?.operation ?? (op.kind === 'door' ? 'swing' : 'fixed'),
    fw = Math.min(0.16, op.width / 6, op.height / 6);
  const P = (u, v, s) => [wall.start.x + d.x * u + n.x * s, wall.start.y + d.y * u + n.y * s, baseElevation + v];
  const box = (u0, u1, v0, v1, s0, s1) => {
    const pos = [];
    for (const v of [v0, v1])
      for (const [u, s] of [
        [u0, s0],
        [u1, s0],
        [u1, s1],
        [u0, s1],
      ])
        pos.push(...P(u, v, s));
    // keep the faces pointing outward whichever way the wall runs
    const ux = u1 - u0,
      sx = s1 - s0,
      flip = (d.x * n.y - d.y * n.x) * ux * sx < 0;
    return { positions: pos, indices: flip ? CUBE.map((v, i, a) => a[i - (i % 3) + (2 - (i % 3))]) : CUBE.slice() };
  };
  const u0 = op.offset,
    u1 = op.offset + op.width,
    v0 = op.sill,
    v1 = op.sill + op.height,
    depth = t * 0.8,
    parts = [];
  const frame = [
    box(u0, u0 + fw, v0, v1, -depth / 2, depth / 2),
    box(u1 - fw, u1, v0, v1, -depth / 2, depth / 2),
    box(u0 + fw, u1 - fw, v1 - fw, v1, -depth / 2, depth / 2),
  ];
  if (op.kind === 'window') frame.push(box(u0 + fw, u1 - fw, v0, v0 + fw * 1.4, -depth / 2 - 0.03, depth / 2 + 0.03));
  parts.push({ name: 'frame', mesh: frame, color: [0.94, 0.93, 0.9, 1] });
  const inner = { u0: u0 + fw, u1: u1 - fw, v0: op.kind === 'window' ? v0 + fw * 1.4 : v0, v1: v1 - fw };
  const glass = (a, b, c, e) => box(a, b, c, e, -0.012, 0.012);
  if (op.kind === 'window') {
    const leaves = lib?.leaves ?? 1,
      w = (inner.u1 - inner.u0) / leaves,
      g = [];
    for (let k = 0; k < leaves; k++)
      g.push(glass(inner.u0 + k * w + (leaves > 1 ? 0.01 : 0), inner.u0 + (k + 1) * w - (leaves > 1 ? 0.01 : 0), inner.v0, inner.v1));
    parts.push({ name: 'glass', mesh: g, color: [0.66, 0.82, 0.92, 0.35] });
    if (oper === 'double-hung' || oper === 'single-hung')
      parts.push({
        name: 'sash',
        mesh: [box(inner.u0, inner.u1, (inner.v0 + inner.v1) / 2 - 0.03, (inner.v0 + inner.v1) / 2 + 0.03, -0.03, 0.03)],
        color: [0.94, 0.93, 0.9, 1],
      });
  } else if (oper === 'garage') parts.push({ name: 'door', mesh: [box(inner.u0, inner.u1, inner.v0, inner.v1, -0.06, 0.06)], color: [0.9, 0.9, 0.88, 1] });
  else if (oper === 'sliding')
    parts.push({
      name: 'glass',
      mesh: [glass(inner.u0, (inner.u0 + inner.u1) / 2, inner.v0, inner.v1), glass((inner.u0 + inner.u1) / 2, inner.u1, inner.v0, inner.v1)],
      color: [0.66, 0.82, 0.92, 0.35],
    });
  else {
    const leaves = lib?.leaves ?? 1,
      w = (inner.u1 - inner.u0) / leaves,
      slabs = [],
      g = [],
      gl = lib?.glazing ?? 0;
    for (let k = 0; k < leaves; k++) {
      const a = inner.u0 + k * w + 0.01,
        b = inner.u0 + (k + 1) * w - 0.01;
      slabs.push(box(a, b, inner.v0, inner.v1, -0.06, 0.06));
      if (gl > 0)
        g.push(
          box(
            a + (b - a) * 0.15,
            b - (b - a) * 0.15,
            inner.v1 - (inner.v1 - inner.v0) * (gl * 0.85 + 0.08),
            inner.v1 - (inner.v1 - inner.v0) * 0.08,
            -0.075,
            0.075,
          ),
        );
    }
    parts.push({ name: 'leaf', mesh: slabs, color: [0.62, 0.45, 0.3, 1] });
    if (g.length) parts.push({ name: 'glass', mesh: g, color: [0.66, 0.82, 0.92, 0.45] });
  }
  // shaped openings (arch, round): the glazing follows the shape, and the corners the shape leaves open are filled with wall, with the curved reveal between
  const shaped = hasShape(lib);
  if (shaped) {
    const rise = lib.riseRatio ?? 0.5,
      W0 = u1 - u0,
      H0 = v1 - v0,
      two = (m) => ({ positions: m.positions, indices: [...m.indices, ...m.indices.map((v, i, a) => a[i - (i % 3) + (2 - (i % 3))])] });
    const flat = (pts, s) => ({
      positions: pts.flatMap((q) => [...P(u0 + q.u, v0 + q.v, s)]),
      indices: pts.flatMap((_, i) => (i >= 1 && i < pts.length - 1 ? [0, i, i + 1] : [])),
    });
    const ring = (pts, s0b, s1b) => {
      const pos = [],
        idx = [];
      pts.forEach((q, i) => {
        const r = pts[(i + 1) % pts.length],
          base = pos.length / 3;
        pos.push(...P(u0 + q.u, v0 + q.v, s0b), ...P(u0 + r.u, v0 + r.v, s0b), ...P(u0 + r.u, v0 + r.v, s1b), ...P(u0 + q.u, v0 + q.v, s1b));
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      });
      return { positions: pos, indices: idx };
    };
    const outer = shapeOutline(lib.shape, W0, H0, rise),
      inner = shapeOutline(lib.shape, W0 - 2 * fw, H0 - 2 * fw, rise).map((q) => ({ u: q.u + fw, v: q.v + fw }));
    // swap the plain frame and glass already made for rectangular ones
    for (let i = parts.length - 1; i >= 0; i--)
      if (parts[i].name === 'frame' || parts[i].name === 'glass' || parts[i].name === 'sash' || parts[i].name === 'leaf') parts.splice(i, 1);
    const frameBands = [];
    outer.forEach((q, i) => {
      const r = outer[(i + 1) % outer.length],
        qi = inner[i],
        ri = inner[(i + 1) % inner.length];
      for (const s of [-depth / 2, depth / 2])
        frameBands.push(
          two({
            positions: [...P(u0 + q.u, v0 + q.v, s), ...P(u0 + r.u, v0 + r.v, s), ...P(u0 + ri.u, v0 + ri.v, s), ...P(u0 + qi.u, v0 + qi.v, s)],
            indices: [0, 1, 2, 0, 2, 3],
          }),
        );
    });
    frameBands.push(ring(outer, -depth / 2, depth / 2));
    parts.push({ name: 'frame', mesh: frameBands, color: [0.94, 0.93, 0.9, 1] });
    if (op.kind === 'window') parts.push({ name: 'glass', mesh: [two(flat(inner, 0))], color: [0.66, 0.82, 0.92, 0.35] });
    else
      parts.push(
        { name: 'leaf', mesh: [two(flat(inner, -0.04)), two(flat(inner, 0.04)), ring(inner, -0.04, 0.04)], color: [0.62, 0.45, 0.3, 1] },
        ...(lib.glazing > 0
          ? [
              {
                name: 'glass',
                mesh: [
                  two(
                    flat(
                      inner.filter((q) => q.v > H0 - fw - H0 * lib.glazing),
                      0.06,
                    ),
                  ),
                ],
                color: [0.66, 0.82, 0.92, 0.45],
              },
            ]
          : []),
      );
    const fill = [];
    for (const poly of spandrels(lib.shape, W0, H0, rise)) {
      if (poly.length < 3) continue;
      fill.push(two(flat(poly, -t / 2)), two(flat(poly, t / 2)), ring(poly.slice(0, -1).length ? poly : poly, -t / 2, t / 2));
    }
    if (fill.length) parts.push({ name: 'spandrel', mesh: fill, color: [0.9, 0.9, 0.88, 1] });
  }
  // a bay window: seat, skirt, framed and glazed panels at the angle, and a flat roof, standing out from the wall
  if (oper === 'bay') {
    const lay = bayLayout(op.width, lib?.bay),
      out = op.outside === 'left' ? 1 : -1,
      W0 = op.width,
      sillZ = v0,
      headZ = v1,
      T = 0.15;
    const Q = (uu, ss, vv) => P(u0 + uu, vv, out * ss);
    const bandAlong = (a, b, z0, z1, th) => {
      const dx = b.u - a.u,
        ds = b.s - a.s,
        l = Math.hypot(dx, ds) || 1,
        nu = ((-ds / l) * th) / 2,
        ns = ((dx / l) * th) / 2,
        pos = [];
      for (const z of [z0, z1]) pos.push(...Q(a.u + nu, a.s + ns, z), ...Q(b.u + nu, b.s + ns, z), ...Q(b.u - nu, b.s - ns, z), ...Q(a.u - nu, a.s - ns, z));
      return { positions: pos, indices: [...CUBE, ...CUBE.map((v, i, aa) => aa[i - (i % 3) + (2 - (i % 3))])] };
    };
    const polyPrism = (poly, z0, z1) => {
      const n = poly.length,
        pos = [],
        idx = [];
      for (const z of [z0, z1]) for (const q of poly) pos.push(...Q(q.u, q.s, z));
      for (let i = 1; i < n - 1; i++) idx.push(0, i, i + 1, n, n + i + 1, n + i);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        idx.push(i, j, n + j, i, n + j, n + i);
      }
      return { positions: pos, indices: [...idx, ...idx.map((v, i, aa) => aa[i - (i % 3) + (2 - (i % 3))])] };
    };
    // a pitched roof over the bay: each face a thin slab on its own plane, above the head
    const roof = bayRoof(lay, { pitch: lib?.bay?.pitch ?? 4 }),
      eave = headZ + 0.06,
      rt = 0.1,
      roofFaces = [];
    for (const f of roof.faces) {
      const n = f.pts.length,
        pos = [],
        idx = [];
      for (const dz of [0, -rt]) for (const q of f.pts) pos.push(...Q(q.u, q.s, eave + q.h + dz));
      for (let k = 1; k < n - 1; k++) idx.push(0, k, k + 1, n, n + k + 1, n + k);
      for (let k = 0; k < n; k++) {
        const m = (k + 1) % n;
        idx.push(k, m, n + m, k, n + m, n + k);
      }
      roofFaces.push({ positions: pos, indices: [...idx, ...idx.map((v, q, aa) => aa[q - (q % 3) + (2 - (q % 3))])] });
    }
    const frames = [],
      glassP = [],
      skirts = [];
    for (const pn of lay.panels) {
      frames.push(
        bandAlong(pn.a, pn.b, headZ - fw, headZ, T),
        bandAlong(pn.a, pn.b, sillZ, sillZ + fw * 1.4, T),
        bandAlong(pn.a, pn.a, sillZ, headZ, T * 1.4),
        bandAlong(pn.b, pn.b, sillZ, headZ, T * 1.4),
      );
      glassP.push(bandAlong(pn.a, pn.b, sillZ + fw * 1.4, headZ - fw, 0.024));
      skirts.push(bandAlong(pn.a, pn.b, sillZ - 0.7, sillZ, T));
    }
    // the wall's own hole is the bay's way in: no frame or glass in it
    for (let i = parts.length - 1; i >= 0; i--) if (['frame', 'glass', 'sash'].includes(parts[i].name)) parts.splice(i, 1);
    parts.push(
      { name: 'bay-frame', mesh: frames, color: [0.94, 0.93, 0.9, 1] },
      { name: 'glass', mesh: glassP, color: [0.66, 0.82, 0.92, 0.35] },
      { name: 'bay-skirt', mesh: skirts, color: [0.88, 0.86, 0.8, 1] },
      { name: 'bay-seat', mesh: [polyPrism(lay.outline, sillZ - 0.12, sillZ)], color: [0.78, 0.62, 0.42, 1] },
      { name: 'bay-roof', mesh: roofFaces, color: [0.55, 0.3, 0.2, 1] },
    );
    void W0;
  }
  // casings: the inside one on the left of the wall's direction (the room side), the outside one on the right
  const casings = [];
  for (const [id, side] of [
    [op.casing, 1],
    [op.casingOut, -1],
  ]) {
    const c = casingById(id);
    if (!c) continue;
    const cw = inchesToFeet(c.width),
      aprons = op.kind === 'window' && c.sill,
      s0 = side * (t / 2),
      s1 = side * (t / 2 + 0.05),
      bottom = aprons ? v0 - cw : v0,
      headTop = v1 + cw + (c.head ? 0.12 : 0);
    casings.push(
      box(u0 - cw, u1 + cw, v1, headTop, Math.min(s0, s1), Math.max(s0, s1)),
      box(u0 - cw, u0, bottom, v1, Math.min(s0, s1), Math.max(s0, s1)),
      box(u1, u1 + cw, bottom, v1, Math.min(s0, s1), Math.max(s0, s1)),
    );
    if (aprons) casings.push(box(u0 - cw, u1 + cw, v0 - cw, v0, Math.min(s0, s1), Math.max(s0, s1)));
  }
  if (casings.length) parts.push({ name: 'casing', mesh: casings, color: [0.95, 0.94, 0.9, 1] });
  return parts;
}
