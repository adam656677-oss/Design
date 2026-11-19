// A limited IFC reader: an IFC STEP file (.ifc, schema IFC2X3 or IFC4, text) turned into levels, walls, and doors and windows, in plan feet. It reads what most architectural exports carry:
// the length unit, building storeys with their elevations, walls (IfcWall, IfcWallStandardCase) from their axis line or from the rectangle they are extruded from, and IfcDoor and
// IfcWindow placed in them. Everything else (slabs, roofs, stairs, furniture, curved or profiled walls, mapped and boolean geometry) is counted and reported, never guessed at.
// Only the walls' position, thickness and height and the openings' position, size and sill come across; types, materials and properties do not. Pure: text in, plain objects out.

// ---- STEP syntax: #12=IFCWALL('a',$,'name',(#1,#2),.T.,1.5,IFCLABEL('x'));
function tokenizeArgs(src) {
  let i = 0;
  const ws = () => {
    while (i < src.length && /\s/.test(src[i])) i++;
  };
  const value = () => {
    ws();
    const c = src[i];
    if (c === '$') {
      i++;
      return null;
    }
    if (c === '*') {
      i++;
      return '*';
    }
    if (c === "'") {
      let s = '';
      i++;
      while (i < src.length) {
        if (src[i] === "'") {
          if (src[i + 1] === "'") {
            s += "'";
            i += 2;
            continue;
          }
          i++;
          break;
        }
        s += src[i++];
      }
      return decode(s);
    }
    if (c === '(') {
      i++;
      const out = [];
      for (;;) {
        ws();
        if (src[i] === ')') {
          i++;
          break;
        }
        if (i >= src.length) throw new Error('A list is not closed');
        out.push(value());
        ws();
        if (src[i] === ',') i++;
      }
      return out;
    }
    if (c === '#') {
      const m = /^#(\d+)/.exec(src.slice(i));
      i += m[0].length;
      return { ref: Number(m[1]) };
    }
    if (c === '.') {
      const m = /^\.([A-Za-z0-9_]+)\./.exec(src.slice(i));
      if (!m) throw new Error('Bad enumeration');
      i += m[0].length;
      return m[1] === 'T' ? true : m[1] === 'F' ? false : { enum: m[1] };
    }
    const m = /^[+-]?(\d+\.?\d*([eE][+-]?\d+)?|\.\d+)/.exec(src.slice(i));
    if (m) {
      i += m[0].length;
      return Number(m[0]);
    }
    const id = /^([A-Za-z_][A-Za-z0-9_]*)\s*\(/.exec(src.slice(i));
    if (id) {
      i += id[0].length - 1;
      const args = value();
      return { type: id[1].toUpperCase(), args };
    }
    throw new Error(`Unexpected "${src.slice(i, i + 12)}"`);
  };
  const out = [];
  ws();
  if (src[i] !== '(') throw new Error('No argument list');
  const v = value();
  return Array.isArray(v) ? v : out;
}
const decode = (s) =>
  s.replace(/\\X2\\([0-9A-Fa-f]+)\\X0\\/g, (_, h) => (h.match(/.{4}/g) ?? []).map((q) => String.fromCharCode(parseInt(q, 16))).join('')).replace(/\\\\/g, '\\');

export function parseIfc(text) {
  const src = String(text ?? '');
  if (!/ISO-10303-21/.test(src.slice(0, 200)))
    throw new Error('This is not an IFC file (a text STEP file starting ISO-10303-21). IFCZIP and IFCXML are not read: export a plain .ifc');
  const schema = /FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i.exec(src)?.[1] ?? '';
  if (!/^IFC(2X3|4)/i.test(schema)) throw new Error(`Only IFC2X3 and IFC4 are read, this file is ${schema || 'of an unknown schema'}`);
  const data = src.slice(src.search(/\bDATA\s*;/) + 5, src.lastIndexOf('ENDSEC')),
    ents = new Map(),
    counts = {};
  let bad = 0;
  // an entity ends at a semicolon outside quotes
  let start = 0,
    inQ = false;
  for (let k = 0; k < data.length; k++) {
    const c = data[k];
    if (c === "'") inQ = !inQ;
    if (c === ';' && !inQ) {
      const rec = data.slice(start, k).trim();
      start = k + 1;
      const m = /^#(\d+)\s*=\s*([A-Za-z0-9_]+)\s*(\([\s\S]*\))$/.exec(rec);
      if (!m) {
        if (rec) bad++;
        continue;
      }
      try {
        ents.set(Number(m[1]), { id: Number(m[1]), type: m[2].toUpperCase(), args: tokenizeArgs(m[3]) });
        counts[m[2].toUpperCase()] = (counts[m[2].toUpperCase()] ?? 0) + 1;
      } catch {
        bad++;
      }
    }
  }
  if (!ents.size) throw new Error('No entities found in this IFC file');
  return { schema, ents, counts, bad };
}

const mul = (A, B) => A.map((row) => B[0].map((_, j) => row.reduce((s, v, k) => s + v * B[k][j], 0)));
const I4 = () => [
  [1, 0, 0, 0],
  [0, 1, 0, 0],
  [0, 0, 1, 0],
  [0, 0, 0, 1],
];
const unit3 = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function ifcToModel(parsed, { fileName = 'model.ifc' } = {}) {
  const { ents } = parsed,
    get = (r) => (r && r.ref !== undefined ? ents.get(r.ref) : null),
    skipped = {},
    notes = [];
  const skip = (what) => {
    skipped[what] = (skipped[what] ?? 0) + 1;
  };
  // length unit, in feet
  let toFt = 1 / 0.3048;
  const units = [...ents.values()].find((e) => e.type === 'IFCUNITASSIGNMENT');
  for (const r of units?.args[0] ?? []) {
    const u = get(r);
    if (u?.type === 'IFCSIUNIT' && u.args[1]?.enum === 'LENGTHUNIT') {
      const pre = { MILLI: 1e-3, CENTI: 1e-2, DECI: 1e-1, KILO: 1e3 }[u.args[2]?.enum] ?? 1;
      toFt = pre / 0.3048;
    } else if (u?.type === 'IFCCONVERSIONBASEDUNIT' && u.args[1]?.enum === 'LENGTHUNIT') {
      const nm = String(u.args[2] ?? '').toLowerCase();
      if (nm.includes('inch')) toFt = 1 / 12;
      else if (nm.includes('foot') || nm.includes('feet')) toFt = 1;
      else notes.push(`The length unit "${u.args[2]}" is not known: metres assumed`);
    }
  }
  const lengthKnown = !!units;
  if (!lengthKnown) notes.push('The file names no length unit: metres assumed');
  const pt = (r) => {
      const p = get(r);
      return p?.type === 'IFCCARTESIANPOINT' ? [...p.args[0], 0].slice(0, 3) : null;
    },
    dr = (r) => {
      const d = get(r);
      return d?.type === 'IFCDIRECTION' ? [...d.args[0], 0].slice(0, 3) : null;
    };
  const axis = (r) => {
    // an Axis2Placement as a 4x4 (columns are the axes)
    const a = get(r);
    if (!a) return I4();
    if (a.type === 'IFCAXIS2PLACEMENT2D') {
      const o = pt(a.args[0]) ?? [0, 0, 0],
        x = unit3(dr(a.args[1]) ?? [1, 0, 0]);
      return [
        [x[0], -x[1], 0, o[0]],
        [x[1], x[0], 0, o[1]],
        [0, 0, 1, 0],
        [0, 0, 0, 1],
      ];
    }
    const o = pt(a.args[0]) ?? [0, 0, 0],
      z = unit3(dr(a.args[1]) ?? [0, 0, 1]);
    let x = dr(a.args[2]) ?? (Math.abs(z[0]) < 0.99 ? [1, 0, 0] : [0, 1, 0]);
    const xz = x[0] * z[0] + x[1] * z[1] + x[2] * z[2];
    x = unit3(x.map((v, i) => v - xz * z[i]));
    const y = cross(z, x);
    return [
      [x[0], y[0], z[0], o[0]],
      [x[1], y[1], z[1], o[1]],
      [x[2], y[2], z[2], o[2]],
      [0, 0, 0, 1],
    ];
  };
  const placement = (r, depth = 0) => {
    const p = get(r);
    if (!p || p.type !== 'IFCLOCALPLACEMENT' || depth > 30) return I4();
    return mul(placement(p.args[0], depth + 1), axis(p.args[1]));
  };
  const apply = (M, p) => [0, 1, 2].map((i) => M[i][0] * p[0] + M[i][1] * p[1] + M[i][2] * (p[2] ?? 0) + M[i][3]);
  const rels = [...ents.values()];
  // storeys by elevation
  const storeyEnts = rels
    .filter((e) => e.type === 'IFCBUILDINGSTOREY')
    .map((e) => ({ e, elevation: (typeof e.args[9] === 'number' ? e.args[9] : placement(e.args[5])[2][3]) * toFt, name: String(e.args[2] ?? 'Level') }))
    .sort((a, b) => a.elevation - b.elevation);
  const levels = storeyEnts.map((s) => ({ name: s.name, elevation: Math.round(s.elevation * 1000) / 1000 }));
  const storeyOf = new Map();
  for (const r of rels)
    if (r.type === 'IFCRELCONTAINEDINSPATIALSTRUCTURE') {
      const s = get(r.args[5]);
      const k = storeyEnts.findIndex((x) => x.e === s);
      if (k >= 0) for (const q of r.args[4] ?? []) storeyOf.set(q.ref, k);
    }
  // an extruded rectangle of a product: its placement, size and height, in world feet
  // the corner points of a straight-sided closed curve: a polyline, or an indexed poly curve with no arc segments
  const curvePoints = (r) => {
    const c = get(r);
    if (c?.type === 'IFCPOLYLINE') return (c.args[0] ?? []).map((q) => pt(q)).filter(Boolean);
    if (c?.type === 'IFCINDEXEDPOLYCURVE' && !c.args[1]) {
      const l = get(c.args[0]);
      if (l?.type === 'IFCCARTESIANPOINTLIST2D') return (l.args[0] ?? []).map((q) => [q[0], q[1], 0]);
    }
    return null;
  };
  // a wall's Axis representation: a polyline of two points, in the wall's own coordinates
  const axisLine = (prod) => {
    const rep = get(prod.args[6]);
    for (const sr of rep?.args[2] ?? []) {
      const s = get(sr);
      if (String(s?.args[1] ?? '') !== 'Axis') continue;
      for (const ir of s.args[3] ?? []) {
        const pl = curvePoints(ir);
        if (pl && pl.length >= 2) return [pl[0], pl[pl.length - 1]];
      }
    }
    return null;
  };
  // the total thickness of the material layers a product is associated with
  const layerThickness = (prod) => {
    for (const r of rels) {
      if (r.type !== 'IFCRELASSOCIATESMATERIAL' || !(r.args[4] ?? []).some((q) => q.ref === prod.id)) continue;
      let m = get(r.args[5]);
      if (m?.type === 'IFCMATERIALLAYERSETUSAGE') m = get(m.args[0]);
      if (m?.type === 'IFCMATERIALLAYERSET') return (m.args[0] ?? []).reduce((a, lr) => a + (Number(get(lr)?.args[1]) || 0), 0);
    }
    return null;
  };
  const solidOf = (prod) => {
    const rep = get(prod.args[6]);
    if (!rep) return null;
    const M0 = placement(prod.args[5]);
    for (const sr of rep.args[2] ?? []) {
      const s = get(sr);
      if (!s) continue;
      const kind = String(s.args[1] ?? '');
      for (const ir of s.args[3] ?? []) {
        const it = get(ir);
        if (it?.type !== 'IFCEXTRUDEDAREASOLID') continue;
        const prof = get(it.args[0]);
        let xdim,
          ydim,
          cx = 0,
          cy = 0;
        if (prof?.type === 'IFCRECTANGLEPROFILEDEF') {
          xdim = prof.args[3];
          ydim = prof.args[4];
        } else if (prof?.type === 'IFCARBITRARYCLOSEDPROFILEDEF' && curvePoints(prof.args[2])) {
          // a closed outline that is a rectangle lying along the profile's axes
          const P = curvePoints(prof.args[2]),
            uniq = P.filter((p, i) => i === 0 || Math.hypot(p[0] - P[0][0], p[1] - P[0][1]) > 1e-9 || i < P.length - 1);
          const xs = [...new Set(uniq.map((p) => Math.round(p[0] * 1e6)))],
            ys = [...new Set(uniq.map((p) => Math.round(p[1] * 1e6)))];
          if (xs.length !== 2 || ys.length !== 2) continue;
          xdim = Math.abs(xs[1] - xs[0]) / 1e6;
          ydim = Math.abs(ys[1] - ys[0]) / 1e6;
          cx = (xs[0] + xs[1]) / 2e6;
          cy = (ys[0] + ys[1]) / 2e6;
        } else continue;
        const T = [
          [1, 0, 0, cx],
          [0, 1, 0, cy],
          [0, 0, 1, 0],
          [0, 0, 0, 1],
        ];
        const M = mul(M0, mul(axis(it.args[1]), mul(prof.args[2] && prof.type === 'IFCRECTANGLEPROFILEDEF' ? axis(prof.args[2]) : I4(), T)));
        void kind;
        return { M, xdim, ydim, depth: it.args[3], dirz: dr(it.args[2]) ?? [0, 0, 1] };
      }
    }
    return null;
  };
  const walls = [],
    wallIndex = new Map();
  for (const e of rels) {
    if (e.type !== 'IFCWALL' && e.type !== 'IFCWALLSTANDARDCASE') continue;
    let so = solidOf(e),
      axisWall = null;
    if (!so) {
      // no extruded rectangle: a two-point Axis line, with the thickness from the material layers
      const ax = axisLine(e);
      if (!ax) {
        skip('walls with geometry other than an extruded rectangle or an axis line');
        continue;
      }
      const M0 = placement(e.args[5]),
        a0 = apply(M0, ax[0]),
        b0 = apply(M0, ax[1]),
        len0 = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]),
        th0 = layerThickness(e);
      if (!(len0 > 1e-6) || !(th0 > 0)) {
        skip('walls with geometry other than an extruded rectangle or an axis line');
        continue;
      }
      const dx = (b0[0] - a0[0]) / len0,
        dy = (b0[1] - a0[1]) / len0,
        M = [
          [dx, -dy, 0, (a0[0] + b0[0]) / 2],
          [dy, dx, 0, (a0[1] + b0[1]) / 2],
          [0, 0, 1, a0[2]],
          [0, 0, 0, 1],
        ];
      so = { M, xdim: len0, ydim: th0, depth: null };
      axisWall = true;
    }
    const alongY = so.ydim > so.xdim,
      L2 = alongY ? so.ydim : so.xdim,
      th = alongY ? so.xdim : so.ydim; // the wall runs along the longer side of its rectangle
    const a = apply(so.M, alongY ? [0, -L2 / 2, 0] : [-L2 / 2, 0, 0]),
      b = apply(so.M, alongY ? [0, L2 / 2, 0] : [L2 / 2, 0, 0]),
      len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!(len > 1e-6) || Math.abs(so.M[2][2]) < 0.9) {
      skip('walls that are not upright');
      continue;
    }
    const k = storeyOf.get(e.id) ?? 0;
    wallIndex.set(e.id, walls.length);
    walls.push({
      ifcId: e.id,
      level: storeyEnts.length ? k : 0,
      start: { x: round(a[0] * toFt), y: round(a[1] * toFt) },
      end: { x: round(b[0] * toFt), y: round(b[1] * toFt) },
      thickness: round(th * toFt),
      height: so.depth ? round(so.depth * toFt) : null,
      z: round(a[2] * toFt),
    });
  }
  // doors and windows through the opening that cuts their wall
  const wallOfOpening = new Map();
  for (const r of rels) if (r.type === 'IFCRELVOIDSELEMENT') wallOfOpening.set(r.args[5]?.ref, r.args[4]?.ref);
  const openingOfFill = new Map();
  for (const r of rels) if (r.type === 'IFCRELFILLSELEMENT') openingOfFill.set(r.args[5]?.ref, r.args[4]?.ref);
  const openings = [];
  for (const e of rels) {
    if (e.type !== 'IFCDOOR' && e.type !== 'IFCWINDOW') continue;
    const wid = wallOfOpening.get(openingOfFill.get(e.id)),
      wi = wallIndex.get(wid);
    if (wi === undefined) {
      skip(`${e.type === 'IFCDOOR' ? 'doors' : 'windows'} not set in a wall that was read`);
      continue;
    }
    const w = walls[wi],
      M = placement(e.args[5]),
      p = apply(M, [0, 0, 0]),
      width = typeof e.args[9] === 'number' ? e.args[9] : null,
      height = typeof e.args[8] === 'number' ? e.args[8] : null;
    if (!(width > 0 && height > 0)) {
      skip('doors and windows with no overall size');
      continue;
    }
    const L = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y),
      ux = (w.end.x - w.start.x) / L,
      uy = (w.end.y - w.start.y) / L,
      ox = p[0] * toFt - w.start.x,
      oy = p[1] * toFt - w.start.y,
      along = ox * ux + oy * uy;
    // the placement is the left end of the unit if it runs along the wall, or the middle if it does not: take the left end as the smaller of the two readings
    const wFt = width * toFt,
      off = Math.min(Math.max(0, along), Math.max(0, L - wFt));
    openings.push({
      wall: wi,
      kind: e.type === 'IFCDOOR' ? 'door' : 'window',
      offset: round(off),
      width: round(wFt),
      height: round(height * toFt),
      sill: round(Math.max(0, p[2] * toFt - (storeyEnts[w.level]?.elevation ?? 0))),
    });
  }
  // roofs: the footprint of a roof, or of a slab typed as a roof, from its extruded outline or the corners of its faces
  const roofs = [];
  for (const e of rels) {
    const isRoof = e.type === 'IFCROOF' || (e.type === 'IFCSLAB' && e.args[8]?.enum === 'ROOF');
    if (!isRoof) continue;
    const M0 = placement(e.args[5]);
    let ring = null;
    for (const sr of get(e.args[6])?.args[2] ?? [])
      for (const ir of get(sr)?.args[3] ?? []) {
        const it = get(ir);
        if (it?.type === 'IFCEXTRUDEDAREASOLID') {
          const prof = get(it.args[0]),
            pts = prof?.type === 'IFCARBITRARYCLOSEDPROFILEDEF' ? curvePoints(prof.args[2]) : null;
          if (pts) {
            const M = mul(M0, axis(it.args[1]));
            ring = pts.map((q) => apply(M, q));
          }
        } else if (it?.type === 'IFCFACEBASEDSURFACEMODEL' || it?.type === 'IFCSHELLBASEDSURFACEMODEL') {
          const all = [];
          const walk = (v) => {
            if (Array.isArray(v)) v.forEach(walk);
            else if (v?.ref !== undefined) {
              const x = get(v);
              if (x?.type === 'IFCPOLYLOOP')
                for (const q of x.args[0] ?? []) {
                  const c = pt(q);
                  if (c) all.push(apply(M0, c));
                }
              else if (x && x.type !== 'IFCCARTESIANPOINT') walk(x.args);
            }
          };
          walk(it.args);
          if (all.length >= 3) ring = hull(all);
        }
      }
    if (!ring || ring.length < 3) {
      skip('roofs whose shape is not an outline or a set of flat faces');
      continue;
    }
    const z = Math.min(...ring.map((q) => q[2] ?? 0)),
      k = storeyOf.get(e.id) ?? (storeyEnts.length ? storeyEnts.length - 1 : 0);
    roofs.push({
      ifcId: e.id,
      level: k,
      name: String(e.args[2] ?? 'Roof'),
      polygon: dedupe(ring.map((q) => ({ x: round(q[0] * toFt), y: round(q[1] * toFt) }))),
      z: round(z * toFt),
    });
  }
  // stair flights: position, direction, the rise and the width
  const stairs = [];
  for (const e of rels) {
    if (e.type !== 'IFCSTAIRFLIGHT') continue;
    const risers = e.args[8],
      rh = e.args[10],
      tl = e.args[11];
    if (!(risers > 0 && rh > 0)) {
      skip('stair flights without a riser count and height');
      continue;
    }
    const M = placement(e.args[5]),
      o = apply(M, [0, 0, 0]),
      so = solidOf(e),
      k = storeyOf.get(e.id) ?? 0;
    stairs.push({
      ifcId: e.id,
      level: k,
      x: round(o[0] * toFt),
      y: round(o[1] * toFt),
      rotation: round((Math.atan2(M[1][0], M[0][0]) * 180) / Math.PI),
      risers,
      riser: round(rh * toFt * 12),
      tread: typeof tl === 'number' && tl > 0 ? round(tl * toFt * 12) : null,
      width: so ? round(Math.min(so.xdim, so.ydim) * toFt * 12) : null,
    });
  }
  for (const [t, c] of Object.entries(parsed.counts))
    if (/^IFC(SLAB|STAIR|COLUMN|BEAM|FURNISHINGELEMENT|FURNITURE|COVERING|RAILING|SPACE|PLATE|MEMBER|BUILDINGELEMENTPROXY)$/.test(t))
      skipped[t.slice(3).toLowerCase()] = c;
  // a level's wall height: its tallest wall, else the climb to the next storey (that includes the floor between them, so it is only a fallback)
  levels.forEach((lvl, i) => {
    const hs = walls.filter((w) => w.level === i).map((w) => w.height);
    lvl.height = hs.length ? Math.max(...hs) : i + 1 < levels.length ? round(levels[i + 1].elevation - lvl.elevation) : null;
  });
  return { fileName, levels, walls, openings, roofs, stairs, skipped, notes, unit: toFt };
}
const round = (x) => Math.round(x * 1000) / 1000;

// the outline of a set of points (x, y), counter-clockwise, by the monotone chain
function hull(P) {
  const pts = [...new Map(P.map((p) => [`${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)}`, p])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]),
    lo = [],
    up = [];
  for (const p of pts) {
    while (lo.length >= 2 && cr(lo.at(-2), lo.at(-1), p) <= 0) lo.pop();
    lo.push(p);
  }
  for (const p of [...pts].reverse()) {
    while (up.length >= 2 && cr(up.at(-2), up.at(-1), p) <= 0) up.pop();
    up.push(p);
  }
  return [...lo.slice(0, -1), ...up.slice(0, -1)];
}
// drop a repeated closing point and points on top of each other
const dedupe = (poly) =>
  poly
    .filter((p, i) => i === 0 || Math.hypot(p.x - poly[i - 1].x, p.y - poly[i - 1].y) > 1e-6)
    .filter((p, i, a) => !(i === a.length - 1 && i > 0 && Math.hypot(p.x - a[0].x, p.y - a[0].y) < 1e-6));
