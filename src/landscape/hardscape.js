// @ts-check
// Hardscape: driveways, walks, patios (areas), stepping-stone paths, edging and curbs (lines), with a material takeoff.
// THICKNESSES, BASE DEPTHS, UNIT SIZES, WASTE AND WEIGHTS ARE STARTING VALUES TO CONFIRM with the installer, the supplier and the
// local code: a driveway's slab and base depend on the soil, the frost depth and the traffic. Plan feet; thickness in inches. Pure.

// form: 'area' (a closed outline) or 'line' (an open run)
export const HARDSCAPE_TYPES = {
  driveway: { label: 'Driveway', form: 'area', minWidth: 10 },
  walk: { label: 'Walk', form: 'area', minWidth: 3 },
  patio: { label: 'Patio', form: 'area', minWidth: 0 },
  stones: { label: 'Stepping stones', form: 'line' },
  edging: { label: 'Edging', form: 'line' },
  curb: { label: 'Curb', form: 'line' },
};

// thickness (in), base (in of compacted gravel), bed (in of sand under units), unit size (in) for unit pavers, waste fraction
export const HARDSCAPE_MATERIALS = {
  concrete: { label: 'Concrete', thickness: 4, base: 4, bed: 0, unit: null, waste: 0.1 },
  asphalt: { label: 'Asphalt', thickness: 3, base: 6, bed: 0, unit: null, waste: 0.05 },
  pavers: { label: 'Concrete pavers', thickness: 2.375, base: 6, bed: 1, unit: [4, 8], waste: 0.1 },
  brick: { label: 'Brick pavers', thickness: 2.25, base: 6, bed: 1, unit: [4, 8], waste: 0.1 },
  flagstone: { label: 'Flagstone', thickness: 1.5, base: 4, bed: 1, unit: null, waste: 0.15 },
  gravel: { label: 'Gravel', thickness: 3, base: 0, bed: 0, unit: null, waste: 0.1 },
  dg: { label: 'Decomposed granite', thickness: 3, base: 3, bed: 0, unit: null, waste: 0.1 },
};
// driveways carry cars: a deeper slab and base as the starting value
const DRIVEWAY = {
  concrete: { thickness: 5, base: 6 },
  asphalt: { thickness: 3, base: 8 },
  pavers: { thickness: 3.125, base: 10 },
  brick: { thickness: 2.625, base: 10 },
};

export const EDGE_MATERIALS = {
  plastic: { label: 'Plastic paver edging' },
  steel: { label: 'Steel edging' },
  aluminum: { label: 'Aluminum edging' },
  brick: { label: 'Brick soldier course' },
  concrete: { label: 'Concrete mow strip' },
};
// gravel base weighs about 1.4 tons a cubic yard (a starting value: it varies with the stone and its moisture)
export const GRAVEL_TONS_PER_CY = 1.4;

const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const pt = (p) => ({ x: num(p?.x, 0, -1e5, 1e5), y: num(p?.y, 0, -1e5, 1e5) });
const r2 = (v) => Math.round(v * 100) / 100;
const cy = (sqft, inches) => (sqft * inches) / 12 / 27;

export function normalizeHardscape(raw = {}) {
  const type = HARDSCAPE_TYPES[raw.type] ? raw.type : 'patio',
    T = HARDSCAPE_TYPES[type],
    material = HARDSCAPE_MATERIALS[raw.material] ? raw.material : type === 'driveway' ? 'concrete' : type === 'stones' ? 'flagstone' : 'pavers',
    M = { ...HARDSCAPE_MATERIALS[material], ...(type === 'driveway' ? (DRIVEWAY[material] ?? {}) : {}) };
  const pts = Array.isArray(raw.points) ? raw.points.map(pt) : [];
  const need = T.form === 'area' ? 3 : 2;
  const fallback =
    T.form === 'area' ? [pt({ x: 0, y: 0 }), pt({ x: 12, y: 0 }), pt({ x: 12, y: 12 }), pt({ x: 0, y: 12 })] : [pt({ x: 0, y: 0 }), pt({ x: 10, y: 0 })];
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? T.label).slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    type,
    material,
    edge: EDGE_MATERIALS[raw.edge] ? raw.edge : type === 'curb' ? 'concrete' : 'plastic',
    thickness: num(raw.thickness, M.thickness, 0, 24), // inches
    base: num(raw.base, M.base, 0, 36), // inches of compacted gravel
    bed: num(raw.bed, M.bed, 0, 6), // inches of bedding sand
    unitW: num(raw.unitW, M.unit?.[0] ?? 0, 0, 120), // inches, unit pavers
    unitL: num(raw.unitL, M.unit?.[1] ?? 0, 0, 120),
    waste: num(raw.waste, M.waste, 0, 1),
    // stepping stones: the stone size and the stride (centre to centre); a typical stride is about 24 in (a starting value)
    stone: num(raw.stone, 18, 6, 60),
    stride: num(raw.stride, 24, 8, 120),
    // curb: width and height in inches
    curbW: num(raw.curbW, 6, 2, 36),
    curbH: num(raw.curbH, 12, 2, 48),
    // an edged area gets edging round its outline
    // a walk on an accessible route is checked against the ADA slope limits
    accessible: !!raw.accessible,
    edged: typeof raw.edged === 'boolean' ? raw.edged : ['pavers', 'brick', 'gravel', 'dg', 'flagstone'].includes(material) && T.form === 'area',
    price: num(raw.price, 0, 0, 1e5), // per sq ft for areas, per ft for edging and curbs, per stone for stones
    points: pts.length >= need ? pts : fallback,
  };
}

const polyArea = (P) => {
  let a = 0;
  for (let i = 0; i < P.length; i++) a += P[i].x * P[(i + 1) % P.length].y - P[(i + 1) % P.length].x * P[i].y;
  return Math.abs(a) / 2;
};
const runLength = (P, closed) => {
  let L = 0;
  for (let i = 0; i < P.length - (closed ? 0 : 1); i++) L += Math.hypot(P[(i + 1) % P.length].x - P[i].x, P[(i + 1) % P.length].y - P[i].y);
  return L;
};
/** the width of the rectangle with the same area and perimeter: exact for a rectangle, a fair guide for a long strip */
export function equivalentWidth(area, perimeter) {
  const h = perimeter / 2,
    d = h * h - 4 * area;
  return d < 0 ? h / 2 : (h - Math.sqrt(d)) / 2;
}
/** points every `stride` feet along an open run, starting half a stride in */
export function stonesAlong(P, stride) {
  const L = runLength(P, false),
    out = [];
  if (!(L > 0)) return out;
  const n = Math.max(1, Math.floor(L / stride + 1e-9));
  const start = (L - (n - 1) * stride) / 2;
  let seg = 0,
    acc = 0;
  for (let k = 0; k < n; k++) {
    const s = start + k * stride;
    while (seg < P.length - 2 && acc + Math.hypot(P[seg + 1].x - P[seg].x, P[seg + 1].y - P[seg].y) < s) {
      acc += Math.hypot(P[seg + 1].x - P[seg].x, P[seg + 1].y - P[seg].y);
      seg++;
    }
    const a = P[seg],
      b = P[seg + 1],
      l = Math.hypot(b.x - a.x, b.y - a.y) || 1,
      t = (s - acc) / l;
    out.push({ x: r2(a.x + (b.x - a.x) * t), y: r2(a.y + (b.y - a.y) * t) });
  }
  return out;
}

/**
 * One hardscape piece with its takeoff.
 * areas: area, perimeter, width, material and base volumes, sand, paver count, edging length, cost.
 * stones: count and positions; edging: length; curb: length and concrete volume.
 */
export function planHardscape(input) {
  const h = normalizeHardscape(input),
    T = HARDSCAPE_TYPES[h.type],
    M = HARDSCAPE_MATERIALS[h.material],
    problems = [],
    notes = [],
    rows = [];
  const out = { hardscape: h, form: T.form, problems, notes, rows, cost: 0, area: 0, length: 0 };
  if (T.form === 'area') {
    const area = polyArea(h.points),
      perimeter = runLength(h.points, true),
      width = equivalentWidth(area, perimeter);
    Object.assign(out, { area: r2(area), perimeter: r2(perimeter), width: r2(width) });
    const w = 1 + h.waste;
    rows.push({ item: M.label, qty: r2(area), unit: 'sq ft' });
    if (['concrete', 'asphalt', 'gravel', 'dg'].includes(h.material))
      rows.push({ item: `${M.label}, ${h.thickness} in`, qty: r2(cy(area, h.thickness) * w), unit: 'cu yd' });
    if (h.unitW > 0 && h.unitL > 0 && M.unit) {
      const count = Math.ceil(Math.round(((area * 144) / (h.unitW * h.unitL)) * w * 1e6) / 1e6);
      out.units = count;
      rows.push({ item: `${M.label} ${h.unitW} x ${h.unitL} in`, qty: count, unit: 'each' });
    }
    if (h.bed > 0) rows.push({ item: `Bedding sand, ${h.bed} in`, qty: r2(cy(area, h.bed)), unit: 'cu yd' });
    if (h.base > 0) {
      const v = cy(area, h.base);
      out.baseCy = r2(v);
      rows.push({ item: `Gravel base, ${h.base} in compacted`, qty: r2(v), unit: 'cu yd' });
      rows.push({ item: 'Gravel base, by weight', qty: r2(v * GRAVEL_TONS_PER_CY), unit: 'tons' });
    }
    if (h.edged) {
      out.edgingFt = r2(perimeter);
      rows.push({ item: EDGE_MATERIALS[h.edge].label, qty: r2(perimeter), unit: 'ft' });
    }
    out.cost = r2(area * h.price);
    if (T.minWidth && width < T.minWidth - 1e-6)
      notes.push(
        `${h.name} is about ${width.toFixed(1)} ft wide; ${T.label.toLowerCase()}s are usually at least ${T.minWidth} ft (a starting value to confirm)`,
      );
    if (h.type === 'driveway' && ['pavers', 'brick'].includes(h.material) && h.thickness < 3.125)
      notes.push(`${h.name}: pavers under cars are usually 80 mm (3 1/8 in) thick`);
  } else {
    const L = runLength(h.points, false);
    out.length = r2(L);
    if (h.type === 'stones') {
      const at = stonesAlong(h.points, h.stride / 12);
      out.stones = at;
      rows.push({ item: `${M.label} stones, ${h.stone} in`, qty: at.length, unit: 'each' });
      if (h.bed > 0) rows.push({ item: `Bedding sand, ${h.bed} in`, qty: r2(cy(at.length * (h.stone / 12) ** 2, h.bed)), unit: 'cu yd' });
      out.cost = r2(at.length * h.price);
      if (h.stride < h.stone + 2) problems.push(`${h.name}: the stones overlap; make the stride at least ${h.stone + 2} in`);
    } else if (h.type === 'curb') {
      const v = (L * (h.curbW / 12) * (h.curbH / 12)) / 27;
      rows.push({ item: `Concrete curb ${h.curbW} x ${h.curbH} in`, qty: r2(L), unit: 'ft' });
      rows.push({ item: 'Curb concrete', qty: r2(v * (1 + HARDSCAPE_MATERIALS.concrete.waste)), unit: 'cu yd' });
      out.cost = r2(L * h.price);
    } else {
      rows.push({ item: EDGE_MATERIALS[h.edge].label, qty: r2(L), unit: 'ft' });
      out.cost = r2(L * h.price);
    }
  }
  out.ok = problems.length === 0;
  return out;
}

/** a combined takeoff: rows with the same item and unit added together, then the total cost */
export function hardscapeTakeoff(pieces) {
  const m = new Map();
  for (const P of pieces)
    for (const r of P.rows) {
      const k = r.item + '|' + r.unit;
      const e = m.get(k) ?? { item: r.item, unit: r.unit, qty: 0 };
      e.qty = r2(e.qty + r.qty);
      m.set(k, e);
    }
  return { rows: [...m.values()], cost: r2(pieces.reduce((a, P) => a + P.cost, 0)) };
}

// ---- paths and driveways on the ground ----
// a driveway steeper than about 15 % is hard to drive and to clear of snow (a starting value: local rules vary, often 10 to 15 %);
// an accessible walk follows the 2010 ADA Standards: running slope up to 1:20 (5 %) and cross slope up to 1:48 (2.08 %) (403.3);
// steeper than 1:20 it is a ramp, up to 1:12 (8.33 %) (405.2), with a landing at least every 30 in of rise (405.6)
export const DRIVEWAY_MAX = 15;
export const WALK_RUNNING = 100 / 20;
export const WALK_CROSS = 100 / 48;
export const RAMP_MAX = 100 / 12;
export const RAMP_RISE_IN = 30;

/** the long axis of a shape (the direction its points spread most) and its centre */
export function longAxis(P) {
  const n = P.length,
    cx = P.reduce((a, q) => a + q.x, 0) / n,
    cy = P.reduce((a, q) => a + q.y, 0) / n;
  let sxx = 0,
    syy = 0,
    sxy = 0;
  for (const q of P) {
    sxx += (q.x - cx) ** 2;
    syy += (q.y - cy) ** 2;
    sxy += (q.x - cx) * (q.y - cy);
  }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { c: { x: cx, y: cy }, u: { x: Math.cos(ang), y: Math.sin(ang) }, v: { x: -Math.sin(ang), y: Math.cos(ang) } };
}

/**
 * The running and cross slope of a driveway or walk from the ground under it, and the checks.
 * @param {any} hp planHardscape result (an area)
 * @param {(x: number, y: number) => number | null} groundAt finished ground (any datum)
 */
export function hardscapeGrade(hp, groundAt) {
  if (hp.form !== 'area' || !groundAt) return null;
  const h = hp.hardscape,
    P = h.points,
    { c, u, v } = longAxis(P);
  const along = P.map((q) => (q.x - c.x) * u.x + (q.y - c.y) * u.y),
    across = P.map((q) => (q.x - c.x) * v.x + (q.y - c.y) * v.y),
    a0 = Math.min(...along),
    a1 = Math.max(...along),
    w = (Math.max(...across) - Math.min(...across)) / 2;
  const at = (s, t) => groundAt(c.x + u.x * s + v.x * t, c.y + u.y * s + v.y * t);
  // the steepest stretch along the centre line, sampled every 2 ft
  const n = Math.max(2, Math.ceil((a1 - a0) / 2)),
    prof = [];
  for (let i = 0; i <= n; i++) {
    // 2 % in from the ends, so the samples stay on the paving
    const s = (a0 + ((a1 - a0) * i) / n) * 0.98,
      z = at(s, 0);
    if (z !== null) prof.push({ s, z });
  }
  if (prof.length < 2) return null;
  let running = 0;
  for (let i = 1; i < prof.length; i++) running = Math.max(running, Math.abs(prof[i].z - prof[i - 1].z) / (prof[i].s - prof[i - 1].s || 1));
  // the overall slope between the sampled ends, and the rise it gives over the whole length
  const overall = Math.abs(prof.at(-1).z - prof[0].z) / (prof.at(-1).s - prof[0].s || 1),
    rise = overall * (a1 - a0);
  // the cross slope: the worst of the sampled stations, side to side
  let cross = 0;
  for (const { s } of prof) {
    const l = at(s, -w * 0.9),
      r = at(s, w * 0.9);
    if (l !== null && r !== null && w > 0) cross = Math.max(cross, Math.abs(l - r) / (1.8 * w));
  }
  const pct = (x) => Math.round(x * 1000) / 10;
  const out = {
    running: pct(running),
    overall: pct(overall),
    cross: pct(cross),
    rise: Math.round(rise * 100) / 100,
    length: Math.round((a1 - a0) * 100) / 100,
    problems: [],
    notes: [],
  };
  if (h.type === 'driveway' && out.running > DRIVEWAY_MAX)
    out.notes.push(
      `${h.name} is ${out.running} % at its steepest; driveways over about ${DRIVEWAY_MAX} % are hard to drive and clear (a starting value to confirm)`,
    );
  if (h.type === 'walk' && h.accessible) {
    if (out.cross > WALK_CROSS + 0.05)
      out.problems.push(`${h.name} slopes ${out.cross} % across; an accessible route may slope at most 1:48 (2.08 %) across (ADA 403.3)`);
    if (out.running > RAMP_MAX + 0.05)
      out.problems.push(
        `${h.name} is ${out.running} % at its steepest; an accessible route steeper than 1:12 (8.33 %) is not allowed even as a ramp (ADA 405.2): regrade it or add steps and another route`,
      );
    else if (out.running > WALK_RUNNING + 0.05) {
      out.notes.push(`${h.name} is ${out.running} % at its steepest, so it is a ramp (over 1:20): it needs handrails, edge protection and landings (ADA 405)`);
      if (out.rise * 12 > RAMP_RISE_IN)
        out.problems.push(`${h.name} rises ${Math.round(out.rise * 12)} in; a ramp run may rise at most 30 in before a landing (ADA 405.6)`);
    }
  } else if (h.type === 'walk' && out.running > RAMP_MAX + 0.05)
    out.notes.push(`${h.name} is ${out.running} % at its steepest; steeper than 1:12 a walk usually needs steps`);
  return out;
}
