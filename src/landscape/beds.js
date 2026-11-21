// @ts-check
// Planting beds and lawns: an outline with mulch or soil to a depth, a lawn of sod or seed, and mass planting of one plant at a spacing.
// MULCH DEPTH, SOD ROLL SIZE, SEEDING RATES AND SPACINGS ARE STARTING VALUES TO CONFIRM with the supplier, the seed label and the
// nursery. Plan feet; depths and spacings in inches. Pure.
import { PLANTS } from './plants.js';

export const BED_KINDS = {
  bed: { label: 'Planting bed' },
  lawn: { label: 'Lawn' },
};
export const COVERS = {
  shreddedMulch: { label: 'Shredded hardwood mulch', depth: 3 },
  pineStraw: { label: 'Pine straw', depth: 3 },
  stone: { label: 'Decorative stone', depth: 2 },
  topsoil: { label: 'Topsoil', depth: 4 },
  compost: { label: 'Compost', depth: 2 },
  none: { label: 'None', depth: 0 },
};
// a sod roll covers about 10 sq ft, a pallet about 450 sq ft; seed in pounds per 1000 sq ft for a new lawn (starting values)
export const SOD_ROLL_SQFT = 10;
export const SOD_PALLET_SQFT = 450;
export const SEEDS = {
  tallFescue: { label: 'Tall fescue', rate: 8 },
  kentuckyBlue: { label: 'Kentucky bluegrass', rate: 3 },
  ryegrass: { label: 'Perennial ryegrass', rate: 8 },
  bermuda: { label: 'Bermuda (hulled)', rate: 2 },
};

const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const pt = (p) => ({ x: num(p?.x, 0, -1e5, 1e5), y: num(p?.y, 0, -1e5, 1e5) });
const r2 = (v) => Math.round(v * 100) / 100;

export function normalizeBed(raw = {}) {
  const kind = BED_KINDS[raw.kind] ? raw.kind : 'bed',
    cover = COVERS[raw.cover] ? raw.cover : kind === 'lawn' ? 'none' : 'shreddedMulch';
  const pts = Array.isArray(raw.points) ? raw.points.map(pt) : [];
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? BED_KINDS[kind].label).slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    kind,
    cover,
    depth: num(raw.depth, COVERS[cover].depth, 0, 24), // inches
    // lawns: sod or seed
    lawn: raw.lawn === 'seed' ? 'seed' : 'sod',
    seed: SEEDS[raw.seed] ? raw.seed : 'tallFescue',
    // mass planting: one plant filling the bed at a spacing, in a triangular (staggered) pattern
    species: PLANTS[raw.species] ? raw.species : '',
    spacing: num(raw.spacing, 18, 3, 240), // inches on centre
    plantPrice: num(raw.plantPrice, 0, 0, 1e5),
    price: num(raw.price, 0, 0, 1e5), // per cubic yard of cover, or per sq ft of lawn
    points: pts.length >= 3 ? pts : [pt({ x: 0, y: 0 }), pt({ x: 10, y: 0 }), pt({ x: 10, y: 6 }), pt({ x: 0, y: 6 })],
  };
}

const area = (P) => {
  let a = 0;
  for (let i = 0; i < P.length; i++) a += P[i].x * P[(i + 1) % P.length].y - P[(i + 1) % P.length].x * P[i].y;
  return Math.abs(a) / 2;
};
export function pointInPolygon(q, P) {
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++)
    if (P[i].y > q.y !== P[j].y > q.y && q.x < ((P[j].x - P[i].x) * (q.y - P[i].y)) / (P[j].y - P[i].y) + P[i].x) inside = !inside;
  return inside;
}
/** plant positions on a staggered grid at `s` feet, kept half a spacing in from the edge where the bed allows */
export function massPositions(P, s) {
  const xs = P.map((q) => q.x),
    ys = P.map((q) => q.y),
    row = s * Math.sin(Math.PI / 3),
    out = [];
  const edgeDist = (q) => {
    let d = Infinity;
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length],
        dx = b.x - a.x,
        dy = b.y - a.y,
        t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      d = Math.min(d, Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy));
    }
    return d;
  };
  let k = 0;
  for (let y = Math.min(...ys) + s / 2; y <= Math.max(...ys) + 1e-9 && out.length < 5000; y += row, k++)
    for (let x = Math.min(...xs) + s / 2 + (k % 2 ? s / 2 : 0); x <= Math.max(...xs) + 1e-9; x += s) {
      const q = { x: r2(x), y: r2(y) };
      if (pointInPolygon(q, P) && edgeDist(q) >= s / 2 - 1e-9) out.push(q);
    }
  return out;
}

export function planBed(input) {
  const b = normalizeBed(input),
    problems = [],
    notes = [],
    rows = [];
  const A = area(b.points);
  const out = { bed: b, area: r2(A), rows, problems, notes, cost: 0 };
  if (b.kind === 'lawn') {
    if (b.lawn === 'sod') {
      rows.push({ item: 'Sod', qty: Math.ceil(A / SOD_ROLL_SQFT), unit: 'rolls' });
      rows.push({ item: 'Sod, by the pallet', qty: Math.ceil(A / SOD_PALLET_SQFT), unit: 'pallets' });
    } else rows.push({ item: `${SEEDS[b.seed].label} seed`, qty: r2((A / 1000) * SEEDS[b.seed].rate), unit: 'lb' });
    out.cost = r2(A * b.price);
  }
  if (b.cover !== 'none' && b.depth > 0) {
    const v = (A * b.depth) / 12 / 27;
    out.coverCy = r2(v);
    rows.push({ item: `${COVERS[b.cover].label}, ${b.depth} in`, qty: r2(v), unit: 'cu yd' });
    if (b.kind === 'bed') out.cost = r2(v * b.price);
    if (b.cover === 'shreddedMulch' && b.depth > 4) notes.push(`${b.name}: mulch deeper than about 4 in can starve roots of air`);
  }
  if (b.kind === 'bed' && b.species) {
    const s = PLANTS[b.species],
      at = massPositions(b.points, b.spacing / 12);
    out.mass = at;
    rows.push({ item: `${s.label} (${s.botanical}) at ${b.spacing} in`, qty: at.length, unit: 'each' });
    out.cost = r2(out.cost + at.length * b.plantPrice);
    if (b.spacing / 12 < s.spread * 0.5) notes.push(`${b.name}: ${s.label} spreads about ${s.spread} ft; ${b.spacing} in apart they will crowd`);
  }
  out.ok = problems.length === 0;
  return out;
}
