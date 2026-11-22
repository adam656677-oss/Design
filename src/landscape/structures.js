// @ts-check
// Outdoor structures as parametric objects: pergola, arbor, gazebo, shed and outdoor kitchen. Each is placed by its centre with a width,
// depth, height and rotation, and built from parts (posts, beams, rafters, slats, walls, roof, counter) as boxes in its own frame, so the
// plan, the 3D model and a takeoff all come from the same parts.
// SIZES (POSTS, BEAMS, RAFTERS, SPACING, OVERHANGS), THE 12 FT BEAM SPAN GUIDE, THE 200 SQ FT SHED PERMIT GUIDE AND THE KITCHEN
// CLEARANCES ARE STARTING VALUES TO CONFIRM with the local code, a builder and, for anything that carries snow or wind loads, an engineer.
// Plan feet; heights in feet; member sizes in inches. Pure.

export const STRUCTURE_TYPES = {
  pergola: { label: 'Pergola', w: 12, d: 10, h: 9 },
  arbor: { label: 'Arbor', w: 5, d: 2, h: 8 },
  gazebo: { label: 'Gazebo (8 sides)', w: 12, d: 12, h: 9 },
  shed: { label: 'Shed', w: 10, d: 8, h: 8 },
  kitchen: { label: 'Outdoor kitchen', w: 10, d: 2.5, h: 3 },
};
// kitchen appliances along the counter: width in inches
export const KITCHEN_ITEMS = {
  grill: { label: 'Grill', w: 36 },
  sink: { label: 'Sink', w: 24 },
  burner: { label: 'Side burner', w: 12 },
  fridge: { label: 'Under-counter fridge', w: 24 },
  storage: { label: 'Doors and drawers', w: 30 },
};

const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const r2 = (v) => Math.round(v * 100) / 100;
const IN = 1 / 12;

export function normalizeStructure(raw = {}) {
  const type = STRUCTURE_TYPES[raw.type] ? raw.type : 'pergola',
    T = STRUCTURE_TYPES[type];
  const items = Array.isArray(raw.items)
    ? raw.items.filter((k) => KITCHEN_ITEMS[k]).slice(0, 12)
    : type === 'kitchen'
      ? ['storage', 'grill', 'storage', 'sink']
      : [];
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? T.label).slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    type,
    x: num(raw.x, 0, -1e5, 1e5),
    y: num(raw.y, 0, -1e5, 1e5),
    rotation: num(raw.rotation, 0, -360, 360),
    width: num(raw.width, T.w, 1, 60),
    depth: num(raw.depth, T.d, 1, 60),
    height: num(raw.height, T.h, 2, 20),
    post: num(raw.post, type === 'arbor' ? 4 : 6, 3, 12), // inches square
    spacing: num(raw.spacing, type === 'pergola' ? 16 : 12, 2, 48), // rafter or slat spacing, inches on centre
    overhang: num(raw.overhang, type === 'kitchen' ? 0 : 1, 0, 4), // feet past the posts
    pitch: num(raw.pitch, type === 'shed' ? 4 : type === 'gazebo' ? 8 : 0, 0, 12), // in 12
    items,
    price: num(raw.price, 0, 0, 1e7),
  };
}

/** a box part in the structure's frame: x along the width, y along the depth, z up, all in feet from the centre and the ground */
const box = (kind, x0, y0, z0, x1, y1, z1, extra = {}) => ({ kind, x0, y0, z0, x1, y1, z1, ...extra });

export function planStructure(input) {
  const s = normalizeStructure(input),
    problems = [],
    notes = [],
    /** @type {any[]} */ parts = [],
    W = s.width / 2,
    D = s.depth / 2,
    p = s.post * IN,
    H = s.height;
  if (s.type === 'pergola' || s.type === 'arbor') {
    // posts at the corners (and in the middle of long sides), two beams along the width, rafters across them, then slats
    const nx = s.width > 14 ? 3 : 2;
    const xs = Array.from({ length: nx }, (_, i) => -W + p / 2 + ((s.width - p) * i) / (nx - 1));
    const beamD = (s.type === 'arbor' ? 6 : 10) * IN;
    for (const x of xs) for (const y of [-D + p / 2, D - p / 2]) parts.push(box('post', x - p / 2, y - p / 2, 0, x + p / 2, y + p / 2, H - 8 * IN - beamD));
    for (const y of [-D + p / 2, D - p / 2])
      parts.push(box('beam', -W - s.overhang, y - 0.75 * IN, H - 8 * IN - beamD, W + s.overhang, y + 0.75 * IN, H - 8 * IN));
    const n = Math.max(2, Math.floor((s.width + 2 * s.overhang) / (s.spacing * IN)) + 1);
    for (let i = 0; i < n; i++) {
      const x = -W - s.overhang + 0.75 * IN + ((s.width + 2 * s.overhang - 1.5 * IN) * i) / (n - 1);
      parts.push(box('rafter', x - 0.75 * IN, -D - s.overhang, H - 8 * IN, x + 0.75 * IN, D + s.overhang, H));
    }
    const span = (s.width - p) / (nx - 1);
    if (span > 12) notes.push(`${s.name}: the beams span ${r2(span)} ft between posts; much over 12 ft a beam usually needs to be deeper or doubled`);
  } else if (s.type === 'gazebo') {
    // eight posts on a circle, a ring beam, a pyramid roof to a centre point
    const R = Math.min(W, D) - p / 2;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8,
        x = R * Math.cos(a),
        y = R * Math.sin(a);
      parts.push(box('post', x - p / 2, y - p / 2, 0, x + p / 2, y + p / 2, H));
    }
    const Rr = R + s.overhang,
      rise = (Rr * s.pitch) / 12;
    parts.push({ kind: 'roof', pyramid: { sides: 8, radius: Rr, z0: H, z1: H + rise } });
    parts.push(box('floor', -R, -R, 0, R, R, 0.5));
  } else if (s.type === 'shed') {
    // a floor, four walls and a shed (single-slope) roof sloping across the depth, a door on the front
    const t = 4.5 * IN,
      rise = (s.depth * s.pitch) / 12;
    parts.push(box('floor', -W, -D, 0, W, D, 0.5));
    parts.push(box('wall', -W, -D, 0.5, W, -D + t, H));
    parts.push(box('wall', -W, D - t, 0.5, W, D, H + rise));
    parts.push(box('wall', -W, -D, 0.5, -W + t, D, H));
    parts.push(box('wall', W - t, -D, 0.5, W, D, H));
    parts.push(box('door', -1.5, -D - 0.05, 0.5, 1.5, -D + 0.05, 7));
    parts.push({
      kind: 'roof',
      slope: { x0: -W - s.overhang, x1: W + s.overhang, y0: -D - s.overhang, y1: D + s.overhang, zLow: H + 0.4, zHigh: H + rise + 0.4 },
    });
    const area = s.width * s.depth;
    if (area > 200) notes.push(`${s.name} is ${r2(area)} sq ft; sheds over 200 sq ft usually need a building permit (a starting value to confirm)`);
    if (s.height + rise > 12) notes.push(`${s.name} is ${r2(s.height + rise)} ft to the top of the roof; check the height allowed for accessory buildings`);
  } else if (s.type === 'kitchen') {
    // a counter base and top along the width; the appliances laid out along the front
    parts.push(box('counter', -W, -D, 0, W, D, H - 1.5 * IN));
    parts.push(box('top', -W - 1 * IN, -D - 1 * IN, H - 1.5 * IN, W + 1 * IN, D + 1 * IN, H));
    let at = -W;
    const laid = [];
    for (const k of s.items) {
      const w = KITCHEN_ITEMS[k].w * IN;
      if (at + w > W + 1e-6) {
        problems.push(`${s.name}: the counter is ${r2(s.width)} ft but the appliances need ${r2(s.items.reduce((a, q) => a + KITCHEN_ITEMS[q].w, 0) * IN)} ft`);
        break;
      }
      laid.push({ item: k, x0: at, x1: at + w });
      parts.push(box(k === 'grill' ? 'grill' : 'front', at, -D - 0.05, 0.3, at + w, -D + 0.05, H - 3 * IN, { item: k }));
      at += w;
    }
    if (s.items.includes('grill'))
      notes.push(
        `${s.name}: keep the grill clear of the house and anything that burns, and follow the grill maker's clearances; a gas grill needs a gas line and a shutoff`,
      );
    if (s.items.includes('sink')) notes.push(`${s.name}: the sink needs water, a drain and protection from freezing`);
    if (s.items.some((k) => k === 'fridge' || k === 'grill'))
      notes.push(`${s.name}: outdoor outlets need GFCI protection; have an electrician run the circuit`);
    s.layout = laid;
  }
  // the outline in the plan (rotated into place)
  const c = Math.cos((s.rotation * Math.PI) / 180),
    sn = Math.sin((s.rotation * Math.PI) / 180),
    toPlan = (lx, ly) => ({ x: r2(s.x + lx * c - ly * sn), y: r2(s.y + lx * sn + ly * c) });
  const o = s.type === 'kitchen' ? 0 : s.overhang;
  const footprint =
    s.type === 'gazebo'
      ? Array.from({ length: 8 }, (_, i) => {
          const a = (i * Math.PI) / 4 + Math.PI / 8,
            R = Math.min(W, D) + o;
          return toPlan(R * Math.cos(a), R * Math.sin(a));
        })
      : [toPlan(-W - o, -D - o), toPlan(W + o, -D - o), toPlan(W + o, D + o), toPlan(-W - o, D + o)];
  // takeoff: posts and their length; beams, rafters, slats in lineal feet; floor and roof area; counter length
  const rows = [];
  const cnt = (k) => parts.filter((q) => q.kind === k).length;
  const len = (k) => r2(parts.filter((q) => q.kind === k).reduce((a, q) => a + Math.max(q.x1 - q.x0, q.y1 - q.y0, 0), 0));
  if (cnt('post')) rows.push({ item: `Posts ${s.post} x ${s.post} in, ${r2(s.height)} ft`, qty: cnt('post'), unit: 'each' });
  if (cnt('beam')) rows.push({ item: 'Beams', qty: len('beam'), unit: 'ft' });
  if (cnt('rafter')) rows.push({ item: `Rafters at ${s.spacing} in`, qty: cnt('rafter'), unit: 'each' });
  if (s.type === 'shed') {
    rows.push({ item: 'Floor', qty: r2(s.width * s.depth), unit: 'sq ft' });
    rows.push({ item: 'Wall sheathing', qty: r2(2 * (s.width + s.depth) * s.height), unit: 'sq ft' });
  }
  const roof = parts.find((q) => q.kind === 'roof');
  if (roof?.slope)
    rows.push({
      item: 'Roofing',
      qty: r2((roof.slope.x1 - roof.slope.x0) * Math.hypot(roof.slope.y1 - roof.slope.y0, roof.slope.zHigh - roof.slope.zLow)),
      unit: 'sq ft',
    });
  if (roof?.pyramid) {
    const { radius: R, z0, z1 } = roof.pyramid,
      side = 2 * R * Math.sin(Math.PI / 8),
      apothem = R * Math.cos(Math.PI / 8),
      slant = Math.hypot(apothem, z1 - z0);
    rows.push({ item: 'Roofing', qty: r2(8 * 0.5 * side * slant), unit: 'sq ft' });
  }
  if (s.type === 'kitchen') {
    rows.push({ item: 'Counter', qty: r2(s.width), unit: 'ft' });
    for (const [k, n] of Object.entries(s.items.reduce((a, q) => ({ ...a, [q]: (a[q] ?? 0) + 1 }), {})))
      rows.push({ item: KITCHEN_ITEMS[k].label, qty: Number(n), unit: 'each' });
  }
  return { structure: s, parts, footprint, rows, problems, notes, area: r2(s.width * s.depth), ok: problems.length === 0 };
}
