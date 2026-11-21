// @ts-check
// Public playgrounds: play equipment, the use zone around each piece, protective surfacing and the safety checks between them.
//
// SOURCE: U.S. Consumer Product Safety Commission, Public Playground Safety Handbook (Pub. 325). The numbers below are taken from it:
//   - stationary equipment (structures, climbers, spinners, spring riders): the use zone reaches 6 ft from the perimeter of the equipment
//   - two pieces of stationary equipment may share use zone when neither play surface is more than 30 in above the ground and they are at
//     least 6 ft apart; when either is more than 30 in high they should be at least 9 ft apart
//   - slides: the exit zone in front of the slide's exit is 6 ft long for slides 6 ft high or less, and as long as the slide is high (up to
//     8 ft) for taller slides; no other equipment's use zone may overlap it (parallel slides excepted, not modelled)
//   - single-axis (to and fro) swings: 6 ft to each side; in front and behind, twice the height of the pivot, measured from a point straight
//     under the pivot; that front and rear zone may not overlap any other use zone
//   - tire (multi-axis) swings: 6 ft plus the length of the suspending members, all round from the point under the pivot; no overlap
//   - the fall height of a structure is its highest designated play surface; of a slide, the transition platform; of a swing, the pivot
//   - loose-fill surfacing, compressed depths from the handbook's table: 9 in of sand protects to 4 ft, pea gravel to 5 ft, wood mulch (not
//     CCA-treated) to 7 ft, wood chips to 10 ft; 6 in of shredded or recycled rubber to 10 ft. Unitary surfaces (poured rubber, rubber tiles,
//     engineered wood fibre, synthetic turf) are rated by their maker to ASTM F1292: the rated critical height is entered by hand.
// Not modelled: equipment for children under 2, parallel slides sharing an exit zone, the full ASTM F1487 rules, entrapment and protrusion
// checks, heights for each age group. These checks help a designer; they do not certify a playground.
//
// Plan feet throughout; part sizes in inches (the same frame as furniture: origin at the front left corner, x across, y front to back, z up).
// Pure: plain objects in and out.

export const PLAY_KINDS = {
  structure: { label: 'Play structure', zone: 'stationary' },
  slide: { label: 'Slide', zone: 'slide' },
  swing: { label: 'Swings (to and fro)', zone: 'swing' },
  tireSwing: { label: 'Tire swing', zone: 'tire' },
  climber: { label: 'Climber', zone: 'stationary' },
  spinner: { label: 'Spinner', zone: 'stationary' },
  springRider: { label: 'Spring rider', zone: 'stationary' },
  overheadLadder: { label: 'Overhead ladder', zone: 'stationary' },
  fitness: { label: 'Fitness station', zone: 'stationary' },
  // site furnishings: no use zone of their own, and they must stay out of the equipment's use zones (the handbook keeps use zones free of obstacles)
  bench: { label: 'Bench', zone: 'none' },
  picnicTable: { label: 'Picnic table', zone: 'none' },
  shade: { label: 'Shade structure', zone: 'none' },
  sign: { label: 'Sign', zone: 'none' },
  trash: { label: 'Trash receptacle', zone: 'none' },
  bikeRack: { label: 'Bike rack', zone: 'none' },
};
export const AGE_GROUPS = { '2-5': 'Ages 2 to 5', '5-12': 'Ages 5 to 12', '2-12': 'Ages 2 to 12' };

// Starting sizes for generic pieces (feet). They are typical sizes to start from, not any maker's product: change them to the product's own.
export const PLAY_TEMPLATES = {
  structure512: { kind: 'structure', label: 'Play structure, ages 5-12', w: 30, d: 20, height: 12, deck: 6, age: '5-12', elevated: 6 },
  structure25: { kind: 'structure', label: 'Play structure, ages 2-5', w: 20, d: 14, height: 9, deck: 4, age: '2-5', elevated: 4 },
  slide: { kind: 'slide', label: 'Freestanding slide', w: 3, d: 14, height: 8, deck: 6, age: '5-12', ground: 'sliding' },
  swing2: { kind: 'swing', label: 'Belt swings, 2 seats', w: 12, d: 8, height: 8, deck: 8, age: '5-12', ground: 'swing' },
  swing4: { kind: 'swing', label: 'Belt swings, 4 seats', w: 22, d: 8, height: 8, deck: 8, age: '5-12', ground: 'swing' },
  tireSwing: { kind: 'tireSwing', label: 'Tire swing', w: 12, d: 12, height: 8, deck: 8, chain: 5, age: '5-12', ground: 'swing' },
  climber: { kind: 'climber', label: 'Dome climber', w: 10, d: 10, height: 6, deck: 6, age: '5-12', ground: 'climbing' },
  spinner: { kind: 'spinner', label: 'Spinner', w: 6, d: 6, height: 2.5, deck: 2, age: '2-12', ground: 'spinning' },
  springRider: { kind: 'springRider', label: 'Spring rider', w: 2, d: 4, height: 3, deck: 2, age: '2-5', ground: 'rocking' },
  bench: { kind: 'bench', label: 'Bench, 6 ft', w: 6, d: 2, height: 3, deck: 0, age: '2-12' },
  picnicTable: { kind: 'picnicTable', label: 'Picnic table', w: 6, d: 5, height: 2.5, deck: 0, age: '2-12' },
  shade: { kind: 'shade', label: 'Shade structure, 20 x 20', w: 20, d: 20, height: 12, deck: 0, age: '2-12' },
  sign: { kind: 'sign', label: 'Playground sign', w: 3, d: 0.5, height: 6, deck: 0, age: '2-12' },
  trash: { kind: 'trash', label: 'Trash receptacle', w: 2, d: 2, height: 3, deck: 0, age: '2-12' },
  bikeRack: { kind: 'bikeRack', label: 'Bike rack, 5 bikes', w: 8, d: 2, height: 3, deck: 0, age: '2-12' },
  overheadLadder: { kind: 'overheadLadder', label: 'Overhead ladder', w: 2, d: 12, height: 7, deck: 7, age: '5-12', ground: 'climbing' },
  fitness: { kind: 'fitness', label: 'Fitness station', w: 6, d: 3, height: 7, deck: 1.5, age: '5-12', ground: 'fitness' },
};

export const SURFACES = {
  sand: { label: 'Sand', loose: true, table: { 9: 4 } },
  peaGravel: { label: 'Pea gravel', loose: true, table: { 9: 5 } },
  woodMulch: { label: 'Wood mulch (not CCA-treated)', loose: true, table: { 9: 7 } },
  woodChips: { label: 'Wood chips', loose: true, table: { 9: 10 } },
  rubberMulch: { label: 'Shredded or recycled rubber', loose: true, table: { 6: 10 } },
  ewf: { label: 'Engineered wood fibre (rated by the maker)', loose: false },
  pouredRubber: { label: 'Poured-in-place rubber (rated by the maker)', loose: false },
  rubberTiles: { label: 'Rubber tiles (rated by the maker)', loose: false },
  turf: { label: 'Synthetic turf on pad (rated by the maker)', loose: false },
};

const GROUND_KEYS = ['swing', 'spinning', 'rocking', 'climbing', 'sliding', 'social', 'sensory', 'fitness'];
export const GUARDS = { none: 'None', guardrail: 'Guardrail', barrier: 'Protective barrier' };
export const EDGINGS = { none: 'No border', timber: 'Timber border', plastic: 'Plastic border', concrete: 'Concrete curb' };
export const PLAY_RULES = { zone: 6, lowSurface: 2.5, lowGap: 6, highGap: 9, slideExitMin: 6, slideExitMax: 8, tireBase: 6 };

const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const pt = (p) => ({ x: num(p?.x, 0, -1e5, 1e5), y: num(p?.y, 0, -1e5, 1e5) });

export function normalizePlay(raw = {}) {
  const t = PLAY_TEMPLATES[raw.template] ? raw.template : 'structure512',
    T = PLAY_TEMPLATES[t];
  const kind = PLAY_KINDS[raw.kind] ? raw.kind : T.kind;
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? T.label).slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    template: t,
    kind,
    model: String(raw.model ?? '').slice(0, 60),
    maker: String(raw.maker ?? '').slice(0, 60),
    x: num(raw.x, 0, -1e5, 1e5),
    y: num(raw.y, 0, -1e5, 1e5),
    rotation: num(raw.rotation, 0, -360, 360),
    w: num(raw.w, T.w, 0.5, 200),
    d: num(raw.d, T.d, 0.5, 200),
    height: num(raw.height, T.height, 0.5, 40),
    // the fall height: highest play surface (structures, climbers), transition platform (slides), pivot (swings)
    deck: num(raw.deck, T.deck, 0, 40),
    chain: num(raw.chain, T.chain ?? 5, 0.5, 20),
    age: AGE_GROUPS[raw.age] ? raw.age : T.age,
    price: num(raw.price, 0, 0, 1e7),
    // accessibility (src/playground/access.js): elevated play components on this piece and how many a ramp or transfer system reaches;
    // the type of a ground-level component ('' when the piece is not one)
    elevated: Math.round(num(raw.elevated, T.elevated ?? 0, 0, 200)),
    elevatedRamp: Math.round(num(raw.elevatedRamp, 0, 0, 200)),
    elevatedTransfer: Math.round(num(raw.elevatedTransfer, 0, 0, 200)),
    // the maker's own shape: a 3D model (src/core/modelImport.js fitModel) and a top-view drawing (dxfTopView), both scaled to w, d and height
    // what stops a fall from the platform (CPSC handbook Table 4): none, a guardrail or a protective barrier
    guard: GUARDS[raw.guard] ? raw.guard : (T.guard ?? (['structure', 'slide'].includes(T.kind) ? 'barrier' : 'none')),
    model3d: cleanModel(raw.model3d),
    topView: cleanTopView(raw.topView),
    groundType: typeof raw.groundType === 'string' && GROUND_KEYS.includes(raw.groundType) ? raw.groundType : raw.groundType === '' ? '' : (T.ground ?? ''),
  };
}

const finiteArr = (a) => Array.isArray(a) && a.every((v) => Number.isFinite(v));
function cleanModel(m) {
  if (!m || !finiteArr(m.positions) || !finiteArr(m.indices) || !(m.w > 0 && m.d > 0 && m.h > 0)) return null;
  const n = m.positions.length / 3;
  if (m.positions.length % 3 || m.indices.length % 3 || m.indices.some((i) => i < 0 || i >= n)) return null;
  return { positions: m.positions, indices: m.indices, w: m.w, d: m.d, h: m.h, name: String(m.name ?? '').slice(0, 80) };
}
function cleanTopView(t) {
  if (!t || !Array.isArray(t.lines) || !(t.w > 0 && t.d > 0) || !t.lines.every((l) => finiteArr(l) && l.length === 4)) return null;
  return { lines: t.lines, w: t.w, d: t.d, name: String(t.name ?? '').slice(0, 80) };
}

export function normalizeSurfacing(raw = {}) {
  const pts = Array.isArray(raw.points) ? raw.points.map(pt) : [];
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Surfacing').slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    material: SURFACES[raw.material] ? raw.material : 'woodChips',
    depth: num(raw.depth, 9, 0, 36), // inches
    rated: num(raw.rated, 0, 0, 30), // feet: the maker's ASTM F1292 critical height, for unitary surfaces
    pricePerSqFt: num(raw.pricePerSqFt, 0, 0, 1e4),
    // border round the surfacing to hold loose fill in: none, timber, plastic or concrete, and its price per linear foot
    edging: EDGINGS[raw.edging] ? raw.edging : 'none',
    edgingPerFt: num(raw.edgingPerFt, 0, 0, 1e4),
    // meets ASTM F1951 (firm enough for a wheelchair): unitary surfaces and engineered wood fibre by default (the maker certifies it), loose fill not
    f1951:
      typeof raw.f1951 === 'boolean' ? raw.f1951 : ['ewf', 'pouredRubber', 'rubberTiles', 'turf'].includes(SURFACES[raw.material] ? raw.material : 'woodChips'),
    points: pts.length >= 3 ? pts : [pt({ x: 0, y: 0 }), pt({ x: 10, y: 0 }), pt({ x: 10, y: 10 }), pt({ x: 0, y: 10 })],
  };
}

// ---- geometry ----
const frame = (p) => {
  const c = Math.cos((p.rotation * Math.PI) / 180),
    s = Math.sin((p.rotation * Math.PI) / 180);
  return (lx, ly) => ({ x: Math.round((p.x + lx * c - ly * s) * 1e4) / 1e4, y: Math.round((p.y + lx * s + ly * c) * 1e4) / 1e4 });
};
// a rectangle grown by r on every side with rounded corners (the 6 ft zone), in the piece's frame
function grownRect(x0, y0, x1, y1, r, seg = 6) {
  const out = [],
    corners = [
      [x1, y0, -90],
      [x1, y1, 0],
      [x0, y1, 90],
      [x0, y0, 180],
    ];
  for (const [cx, cy, a0] of corners)
    for (let k = 0; k <= seg; k++) {
      const a = ((a0 + (90 * k) / seg) * Math.PI) / 180;
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  return out;
}
const circle = (cx, cy, r, n = 32) => Array.from({ length: n }, (_, k) => [cx + r * Math.cos((2 * Math.PI * k) / n), cy + r * Math.sin((2 * Math.PI * k) / n)]);

export function polygonArea(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i],
      q = poly[(i + 1) % poly.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}
export function pointInPolygon(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
const project = (poly, ax) => {
  let lo = Infinity,
    hi = -Infinity;
  for (const p of poly) {
    const d = p.x * ax.x + p.y * ax.y;
    lo = Math.min(lo, d);
    hi = Math.max(hi, d);
  }
  return [lo, hi];
};
// how deep two convex polygons overlap (0 when apart)
export function overlapDepth(a, b) {
  let depth = Infinity;
  for (const poly of [a, b])
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i],
        q = poly[(i + 1) % poly.length],
        L = Math.hypot(q.x - p.x, q.y - p.y);
      if (L < 1e-9) continue;
      const ax = { x: -(q.y - p.y) / L, y: (q.x - p.x) / L },
        [a0, a1] = project(a, ax),
        [b0, b1] = project(b, ax),
        o = Math.min(a1, b1) - Math.max(a0, b0);
      if (o <= 0) return 0;
      depth = Math.min(depth, o);
    }
  return depth === Infinity ? 0 : depth;
}
const segDist = (p, a, b) => {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    L2 = dx * dx + dy * dy,
    t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
// the gap between two convex polygons (0 when they touch or overlap)
export function polygonGap(a, b) {
  if (overlapDepth(a, b) > 0) return 0;
  let d = Infinity;
  for (const [P, Q] of [
    [a, b],
    [b, a],
  ])
    for (const p of P) for (let i = 0; i < Q.length; i++) d = Math.min(d, segDist(p, Q[i], Q[(i + 1) % Q.length]));
  return d;
}

// ---- parts for 3D (inches, the piece's frame) ----
function partsFor(p) {
  const W = p.w * 12,
    D = p.d * 12,
    H = p.height * 12,
    deck = p.deck * 12,
    post = 5,
    out = [];
  const box = (name, x, y, z, w, d, h, finish) => out.push({ name, x, y, z, w, d, h, finish });
  const posts = (x0, y0, x1, y1, h, finish = 'post') => {
    for (const [x, y] of [
      [x0, y0],
      [x1 - post, y0],
      [x1 - post, y1 - post],
      [x0, y1 - post],
    ])
      box('Post', x, y, 0, post, post, h, finish);
  };
  if (p.kind === 'structure') {
    // a deck in the middle on four posts with a roof, a slide off the front and a ladder at the back
    const dw = Math.min(W * 0.4, 96),
      dd = Math.min(D * 0.4, 96),
      dx = (W - dw) / 2,
      dy = (D - dd) / 2;
    posts(dx, dy, dx + dw, dy + dd, H);
    box('Deck', dx, dy, deck - 2, dw, dd, 2, 'deck');
    box('Roof', dx - 6, dy - 6, H, dw + 12, dd + 12, 4, 'roof');
    box('Slide', dx + dw / 2 - 12, 0, deck / 2, 24, dy, 3, 'slide');
    box('Ladder', dx + dw / 2 - 12, dy + dd, 0, 24, Math.max(6, D - dy - dd), deck, 'post');
  } else if (p.kind === 'slide') {
    box('Platform', 0, D - 24, deck - 2, W, 24, 2, 'deck');
    posts(0, D - 24, W, D, deck + 36);
    box('Chute', 0, 0, deck / 2, W, D - 24, 3, 'slide');
  } else if (p.kind === 'swing' || p.kind === 'tireSwing') {
    // A-frame legs at the ends, the top beam at the pivot height, and the seats
    const pivot = deck;
    for (const x of [0, W - post]) {
      box('Leg', x, 0, 0, post, post, pivot);
      box('Leg', x, D - post, 0, post, post, pivot);
    }
    box('Beam', 0, D / 2 - 2.5, pivot - 5, W, 5, 5, 'post');
    if (p.kind === 'swing') {
      const seats = Math.max(1, Math.round((W - 24) / 60));
      for (let k = 0; k < seats; k++) box('Seat', ((k + 0.5) * W) / seats - 12, D / 2 - 4, 22, 24, 8, 2, 'seat');
    } else box('Tire', W / 2 - 16, D / 2 - 16, Math.max(18, pivot - p.chain * 12 - 8), 32, 32, 8, 'seat');
  } else if (p.kind === 'spinner') box('Spinner', 0, 0, 0, W, D, deck, 'slide');
  else if (p.kind === 'springRider') {
    box('Spring', W / 2 - 4, D / 2 - 4, 0, 8, 8, deck - 6, 'post');
    box('Rider', 0, 0, deck - 6, W, D, 10, 'slide');
  } else if (p.kind === 'overheadLadder') {
    for (const x of [0, W - 4]) {
      box('Post', x, 0, 0, 4, 4, H);
      box('Post', x, D - 4, 0, 4, 4, H);
    }
    box('Rail', 0, 0, H - 2, W, 2, 2, 'post');
    for (let y = 6; y < D - 6; y += 12) box('Rung', 0, y, H - 2, W, 1.5, 1.5, 'slide');
  } else if (p.kind === 'climber') {
    posts(0, 0, W, D, H);
    for (let z = 24; z < H; z += 24) box('Rung', 0, D / 2 - 1, z, W, 2, 2, 'post');
  } else if (p.kind === 'bench') {
    box('Seat', 0, 0, 16, W, D * 0.7, 2, 'deck');
    box('Back', 0, D - 3, 16, W, 3, H - 16, 'deck');
    for (const x of [6, W - 10]) box('Leg', x, 0, 0, 4, D, 16, 'post');
  } else if (p.kind === 'picnicTable') {
    box('Top', 0, D / 2 - 15, H - 2, W, 30, 2, 'deck');
    for (const y of [0, D - 10]) box('Seat', 0, y, 16, W, 10, 2, 'deck');
    for (const x of [12, W - 16]) box('Frame', x, 0, 0, 4, D, H - 2, 'post');
  } else if (p.kind === 'shade') {
    posts(0, 0, W, D, H - 12);
    box('Canopy', -12, -12, H - 12, W + 24, D + 24, 2, 'roof');
  } else if (p.kind === 'sign') {
    for (const x of [0, W - 3]) box('Post', x, 0, 0, 3, D, H, 'post');
    box('Panel', 0, 0, H - 30, W, D, 28, 'slide');
  } else if (p.kind === 'trash') box('Receptacle', 0, 0, 0, W, D, H, 'seat');
  else if (p.kind === 'bikeRack') {
    for (let x = 0; x + 2 <= W; x += 18) box('Hoop', x, D / 2 - 1, 0, 2, 2, H, 'post');
    box('Rail', 0, D / 2 - 1, H - 2, W, 2, 2, 'post');
  } else {
    posts(0, 0, W, D, H);
    box('Bar', 0, D / 2 - 1, H - 6, W, 2, 2, 'post');
  }
  return out;
}
export const PLAY_FINISHES = {
  post: [0.2, 0.42, 0.25],
  deck: [0.35, 0.36, 0.38],
  roof: [0.85, 0.32, 0.18],
  slide: [0.95, 0.72, 0.15],
  seat: [0.12, 0.12, 0.13],
};

/**
 * One piece of play equipment: footprint, use zones, fall height, parts.
 * zones: { kind: 'stationary'|'slideExit'|'swingPath'|'tire', poly, noOverlap }
 */
export function planPlay(input) {
  const p = normalizePlay(input),
    at = frame(p),
    toPlan = (list) => list.map(([x, y]) => at(x, y)),
    R = PLAY_RULES,
    problems = [],
    notes = [];
  const footprint = toPlan([
    [0, 0],
    [p.w, 0],
    [p.w, p.d],
    [0, p.d],
  ]);
  const zones = [];
  const kindZone = PLAY_KINDS[p.kind].zone;
  // every piece gets the 6 ft zone round its perimeter; swings and tire swings add their own zones on top
  if (kindZone !== 'none') zones.push({ kind: 'stationary', poly: toPlan(grownRect(0, 0, p.w, p.d, R.zone)), noOverlap: false });
  if (kindZone === 'slide') {
    const len = p.deck <= 6 ? R.slideExitMin : Math.min(p.deck, R.slideExitMax);
    // the exit is at the front (y = 0); the zone runs forward from it, the width of the 6 ft side zones
    zones.push({
      kind: 'slideExit',
      poly: toPlan([
        [-R.zone, 0],
        [p.w + R.zone, 0],
        [p.w + R.zone, -len],
        [-R.zone, -len],
      ]),
      noOverlap: true,
      length: len,
    });
  } else if (kindZone === 'swing') {
    // the beam runs across (x) at the middle of the depth; the seats swing front and back
    const reach = 2 * p.deck,
      mid = p.d / 2;
    zones.push({
      kind: 'swingPath',
      poly: toPlan([
        [0, mid - reach],
        [p.w, mid - reach],
        [p.w, mid + reach],
        [0, mid + reach],
      ]),
      noOverlap: true,
      length: reach,
    });
  } else if (kindZone === 'tire') {
    const r = R.tireBase + p.chain;
    zones.push({ kind: 'tire', poly: toPlan(circle(p.w / 2, p.d / 2, r)), noOverlap: true, length: r });
  }
  problems.push(...ageChecks(p));
  if (p.kind === 'tireSwing' && p.chain + 1.5 > p.deck)
    problems.push(`The chains (${p.chain} ft) are too long for the ${p.deck} ft pivot: the tire would touch the ground`);
  const parts = p.model3d ? [] : partsFor(p);
  // the maker's top view, stretched to the piece's size and turned with it
  const topLines = p.topView
    ? p.topView.lines.map(([x0, y0, x1, y1]) => {
        const sx = p.w / p.topView.w,
          sy = p.d / p.topView.d;
        return [at(x0 * sx, y0 * sy), at(x1 * sx, y1 * sy)];
      })
    : null;
  // the outer outline of all zones (for fitting the view and sizing the surfacing)
  const all = zones.flatMap((z) => z.poly);
  return {
    piece: p,
    footprint,
    zones,
    fallHeight: p.deck,
    parts,
    topLines,
    extent: all,
    problems,
    notes,
    ok: problems.length === 0,
  };
}

// Heights for the age group, from the CPSC Public Playground Safety Handbook (checked against the printed pages):
//   Table 4, guardrails and barriers on elevated platforms: preschool-age (2-5) a guardrail or barrier when the platform is over 20 in and
//   up to 30 in high, a barrier above 30 in; school-age (5-12) a guardrail or barrier over 30 in up to 48 in, a barrier above 48 in.
//   Section 5.3.2.4, horizontal (overhead) ladders: no more than 60 in high for preschool-age (4 and 5 years), 84 in for school-age;
//   not for toddlers and 3-year-olds.
// A piece for ages 2 to 12 is held to the preschool rules (the stricter ones).
export const AGE_RULES = {
  preschool: { guardrailAbove: 20, barrierAbove: 30, ladderMax: 60 },
  school: { guardrailAbove: 30, barrierAbove: 48, ladderMax: 84 },
};
export function ageChecks(p) {
  const out = [],
    young = p.age === '2-5' || p.age === '2-12',
    rule = young ? AGE_RULES.preschool : AGE_RULES.school,
    group = young ? 'preschool-age children' : 'school-age children',
    hIn = Math.round(p.deck * 12 * 10) / 10;
  if (p.kind === 'structure' || p.kind === 'slide') {
    if (hIn > rule.barrierAbove && p.guard !== 'barrier')
      out.push(`A ${hIn} in platform for ${group} needs a protective barrier (over ${rule.barrierAbove} in; CPSC handbook Table 4)`);
    else if (hIn > rule.guardrailAbove && p.guard === 'none')
      out.push(`A ${hIn} in platform for ${group} needs a guardrail or a protective barrier (over ${rule.guardrailAbove} in; CPSC handbook Table 4)`);
  }
  if (p.kind === 'overheadLadder') {
    if (hIn > rule.ladderMax)
      out.push(`An overhead ladder for ${group} should be no more than ${rule.ladderMax} in high; this one is ${hIn} in (CPSC handbook 5.3.2.4)`);
    if (young) out.push('Overhead ladders are not for toddlers and 3-year-olds: set the age group to 5-12, or use another piece (CPSC handbook 5.3.2.4)');
  }
  return out;
}

// the height a surfacing protects (feet), and why when it is not known
export function protectedHeight(s) {
  const m = SURFACES[s.material];
  if (!m.loose)
    return s.rated > 0 ? { height: s.rated, why: `rated ${s.rated} ft by its maker (ASTM F1292)` } : { height: 0, why: 'no rated critical height entered' };
  // loose fill: the deepest table depth this surfacing reaches
  let best = null;
  for (const [depth, h] of Object.entries(m.table)) if (s.depth >= Number(depth) && (!best || h > best.h)) best = { depth: Number(depth), h };
  if (!best) {
    const need = Math.min(...Object.keys(m.table).map(Number));
    return { height: 0, why: `${s.depth} in is less than the ${need} in the handbook's table lists for ${m.label.toLowerCase()}` };
  }
  return { height: best.h, why: `${best.depth} in of ${m.label.toLowerCase()} protects to ${best.h} ft (CPSC handbook table)` };
}

export function planSurfacing(input) {
  const s = normalizeSurfacing(input),
    problems = [],
    notes = [];
  const area = Math.round(polygonArea(s.points) * 100) / 100,
    m = SURFACES[s.material],
    prot = protectedHeight(s);
  if (!m.loose && !(s.rated > 0)) problems.push(`Enter the critical height the maker rates this surface for (ASTM F1292)`);
  // loose fill is installed deeper than the compressed depth it is rated at; a common allowance is a quarter more (a starting value to confirm with the supplier)
  const cubicYards = m.loose ? Math.round(((area * (s.depth / 12) * 1.25) / 27) * 100) / 100 : 0;
  let perimeter = 0;
  for (let i = 0; i < s.points.length; i++) {
    const a = s.points[i],
      b = s.points[(i + 1) % s.points.length];
    perimeter += Math.hypot(b.x - a.x, b.y - a.y);
  }
  perimeter = Math.round(perimeter * 100) / 100;
  if (m.loose && s.edging === 'none') notes.push('Loose fill needs a border to hold it in: choose an edging');
  const edgingCost = s.edging === 'none' ? 0 : Math.round(perimeter * s.edgingPerFt * 100) / 100;
  return {
    perimeter,
    edgingFeet: s.edging === 'none' ? 0 : perimeter,
    edgingCost,
    surfacing: s,
    accessible: s.f1951,
    area,
    protects: prot.height,
    why: prot.why,
    cubicYards,
    cost: Math.round((area * s.pricePerSqFt + edgingCost) * 100) / 100,
    problems,
    notes,
    ok: problems.length === 0,
  };
}

/**
 * Checks between pieces and against the surfacing.
 * @param {{ play: any[], surfacing?: any[], levels?: {id:string}[] }} input planPlay and planSurfacing results
 */
export function playgroundChecks({ play, surfacing = [], levels = [] }) {
  const problems = [],
    notes = [],
    R = PLAY_RULES;
  const first = levels[0]?.id ?? '',
    lv = (id) => id || first;
  for (let i = 0; i < play.length; i++)
    for (let j = i + 1; j < play.length; j++) {
      const A = play[i],
        B = play[j];
      if (lv(A.piece.levelId) !== lv(B.piece.levelId)) continue;
      const a = A.piece.name,
        b = B.piece.name;
      if (overlapDepth(A.footprint, B.footprint) > 0.01) {
        problems.push(`${a} and ${B.piece.name} overlap: move one of them`);
        continue;
      }
      // a bench, table, sign or other furnishing inside a piece's use zone (the handbook keeps use zones free of obstacles)
      for (const [X, Y] of [
        [A, B],
        [B, A],
      ])
        if (!Y.zones.length && X.zones.length) {
          const z = X.zones.find((q) => q.kind === 'stationary');
          if (z && overlapDepth(z.poly, Y.footprint) > 0.01)
            problems.push(
              `${Y.piece.name} stands in the use zone of ${X.piece.name}: keep use zones free of benches, tables, signs and other obstacles (CPSC handbook)`,
            );
        }
      // zones that may not be shared
      for (const [X, Y] of [
        [A, B],
        [B, A],
      ])
        for (const z of X.zones.filter((q) => q.noOverlap)) {
          const hit = Y.zones.some((q) => overlapDepth(z.poly, q.poly) > 0.01) || overlapDepth(z.poly, Y.footprint) > 0.01;
          if (hit)
            problems.push(
              `${Y.piece.name} is in the ${z.kind === 'slideExit' ? 'slide exit zone' : z.kind === 'swingPath' ? 'zone in front of and behind the swings' : 'tire swing zone'} of ${X.piece.name}; no other use zone may overlap it (CPSC handbook)`,
            );
        }
      // stationary zones that overlap: allowed only far enough apart
      const za = A.zones.find((q) => q.kind === 'stationary'),
        zb = B.zones.find((q) => q.kind === 'stationary');
      if (za && zb && overlapDepth(za.poly, zb.poly) > 0.01) {
        const gap = polygonGap(A.footprint, B.footprint),
          high = A.fallHeight > R.lowSurface || B.fallHeight > R.lowSurface,
          need = high ? R.highGap : R.lowGap;
        if (gap + 1e-6 < need)
          problems.push(
            `${a} and ${b} are ${Math.round(gap * 10) / 10} ft apart; with ${high ? 'a play surface over 30 in high' : 'both play surfaces 30 in high or less'} they should be at least ${need} ft apart (CPSC handbook)`,
          );
      }
    }
  // surfacing: every point of each piece's use zone should stand on surfacing that protects the piece's fall height
  const surf = surfacing.map((s) => ({ s, poly: s.surfacing.points, lv: lv(s.surfacing.levelId) }));
  for (const P of play) {
    if (!P.zones.length) continue; // furnishings need no protective surfacing
    const samples = [...P.zones.flatMap((z) => z.poly), ...P.footprint];
    let bare = 0,
      thin = null;
    for (const q of samples) {
      const under = surf.filter((S) => S.lv === lv(P.piece.levelId) && (pointInPolygon(q, S.poly) || onEdge(q, S.poly)));
      if (!under.length) bare++;
      else {
        const best = Math.max(...under.map((S) => S.s.protects));
        if (best + 1e-6 < P.fallHeight && (!thin || best < thin.best)) thin = { best, S: under.find((S) => S.s.protects === best) };
      }
    }
    if (bare)
      problems.push(`${P.piece.name}: part of its use zone has no protective surfacing (add surfacing over the whole zone, ${P.fallHeight} ft fall height)`);
    if (thin)
      problems.push(`${P.piece.name}: ${thin.S.s.surfacing.name} protects to ${thin.best} ft but the fall height is ${P.fallHeight} ft (${thin.S.s.why})`);
  }
  if (play.length)
    notes.push(
      'Playground checks follow the CPSC Public Playground Safety Handbook; they help a design, they do not certify it (have a certified inspector check the built playground).',
    );
  return { problems, notes };
}
function onEdge(p, poly) {
  for (let i = 0; i < poly.length; i++) if (segDist(p, poly[i], poly[(i + 1) % poly.length]) < 0.01) return true;
  return false;
}

// a surfacing outline that covers every use zone of the given pieces: the bounding box of their zones, squared to the plan
export function surfacingAround(play) {
  const pts = play.flatMap((P) => P.extent);
  if (!pts.length) return null;
  const r = (v, f) => f(v * 2) / 2;
  const x0 = r(Math.min(...pts.map((q) => q.x)), Math.floor),
    y0 = r(Math.min(...pts.map((q) => q.y)), Math.floor),
    x1 = r(Math.max(...pts.map((q) => q.x)), Math.ceil),
    y1 = r(Math.max(...pts.map((q) => q.y)), Math.ceil);
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}
