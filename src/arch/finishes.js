// @ts-check
// Interior finishes for each room: the floor tile layout (straight, diagonal, running bond or herringbone) with full and cut tiles and
// the boxes to order, the paint for the walls and the ceiling (area net of doors and windows, gallons for the coats), and the baseboard
// and crown by profile (baseboard stops at doors). Tiles are laid from the room's centre so the cuts at opposite walls match.
// THE WASTE ALLOWANCES (10 % STRAIGHT AND RUNNING, 15 % DIAGONAL, 20 % HERRINGBONE), 350 SQ FT A GALLON AND 2 COATS ARE STARTING VALUES
// TO CONFIRM with the tile setter and the paint maker. Plan feet; tile sizes and grout in inches. Pure.
import { pointInPolygon } from '../core/rooms.js';
import { inchesToFeet } from '../core/scale.js';

export const PATTERNS = {
  straight: { label: 'Straight lay', waste: 0.1 },
  running: { label: 'Running bond (offset rows)', waste: 0.1 },
  diagonal: { label: 'Diagonal (45 degrees)', waste: 0.15 },
  herringbone: { label: 'Herringbone', waste: 0.2 },
};
export const PAINT_COVERAGE = 350; // sq ft a gallon, one coat
export const BASE_PROFILES = { none: 'None', square: 'Square edge', colonial: 'Colonial', craftsman: 'Craftsman flat', ogee: 'Ogee' };
export const CROWN_PROFILES = { none: 'None', cove: 'Cove', ogee: 'Ogee crown', stepped: 'Stepped crown' };
const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const r2 = (x) => Math.round(x * 100) / 100;
const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(String(v ?? '')) ? String(v).toLowerCase() : d);

/** a room's finish settings, kept in its room properties */
export function normalizeFinish(raw = {}) {
  /** @type {any} */
  const g = raw && typeof raw === 'object' ? raw : {};
  return {
    pattern: PATTERNS[g.pattern] ? g.pattern : null, // null: the floor is not tiled
    tileW: num(g.tileW, 12, 1, 72), // in
    tileL: num(g.tileL, 12, 1, 96), // in
    grout: num(g.grout, 0.125, 0, 1), // in
    tilesPerBox: Math.round(num(g.tilesPerBox, 0, 0, 500)), // 0: not known
    wallColor: hex(g.wallColor, null),
    ceilingColor: hex(g.ceilingColor, null),
    coats: Math.round(num(g.coats, 2, 1, 4)),
    base: BASE_PROFILES[g.base] ? g.base : 'none',
    baseHeight: num(g.baseHeight, 3.5, 1, 12), // in
    crown: CROWN_PROFILES[g.crown] ? g.crown : 'none',
  };
}

/**
 * The tile layout over a room's outline: the grout lines to draw (in plan feet) and the full and cut tiles, counted by their corners.
 * @param {{x:number,y:number}[]} poly
 */
export function tileLayout(poly, f) {
  const s = normalizeFinish(f);
  if (!s.pattern || poly.length < 3) return null;
  const W = inchesToFeet(s.tileW + s.grout),
    L = inchesToFeet(s.tileL + s.grout),
    xs = poly.map((p) => p.x),
    ys = poly.map((p) => p.y),
    cx = (Math.min(...xs) + Math.max(...xs)) / 2,
    cy = (Math.min(...ys) + Math.max(...ys)) / 2,
    R = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2 + Math.max(W, L),
    angle = s.pattern === 'diagonal' ? Math.PI / 4 : 0,
    c = Math.cos(angle),
    sn = Math.sin(angle),
    // a point in the tile grid (u across, v along) to the plan
    P = (u, v) => ({ x: cx + u * c - v * sn, y: cy + u * sn + v * c });
  let full = 0,
    cut = 0;
  const lines = [];
  // a corner exactly on the wall counts as inside: each is pulled a hair toward the tile's middle before the test
  const count = (corners) => {
    const mx = corners.reduce((a, q) => a + q.x, 0) / 4,
      my = corners.reduce((a, q) => a + q.y, 0) / 4,
      k = corners.filter((q) => pointInPolygon({ x: q.x + (mx - q.x) * 1e-6, y: q.y + (my - q.y) * 1e-6 }, poly)).length;
    if (k === 4) full++;
    else if (k > 0) cut++;
  };
  if (s.pattern === 'herringbone') {
    // pairs of tiles at right angles: each L-shaped pair repeats every (L + W) along both axes, shifted by W each row
    const step = L + W;
    for (let v = -R; v < R; v += W)
      for (let u = -R + ((v / W) % 2) * W; u < R; u += step) {
        count([P(u, v), P(u + L, v), P(u + L, v + W), P(u, v + W)]);
        count([P(u + L, v), P(u + L + W, v), P(u + L + W, v + L), P(u + L, v + L)]);
      }
    return { pattern: s.pattern, lines, full, cut, ...order(full, cut, s) };
  }
  for (let v = -Math.ceil(R / L) * L, row = 0; v < R; v += L, row++) {
    const shift = s.pattern === 'running' && row % 2 ? W / 2 : 0;
    for (let u = -Math.ceil(R / W) * W - shift; u < R; u += W) count([P(u, v), P(u + W, v), P(u + W, v + L), P(u, v + L)]);
    lines.push([P(-R, v), P(R, v)]);
  }
  if (s.pattern !== 'running') for (let u = -Math.ceil(R / W) * W; u < R; u += W) lines.push([P(u, -R), P(u, R)]);
  return { pattern: s.pattern, lines, full, cut, ...order(full, cut, s) };
}
function order(full, cut, s) {
  const net = full + cut,
    withWaste = Math.ceil(net * (1 + PATTERNS[s.pattern].waste) - 1e-9);
  return { tiles: withWaste, boxes: s.tilesPerBox ? Math.ceil(withWaste / s.tilesPerBox - 1e-9) : null };
}

/**
 * The finish schedule for the rooms with finishes set: floor tiles, paint and trim, and the totals by colour and profile.
 * @param {any[]} rooms rooms with props and walls (ids)
 * @param {{ openings?: any[], walls?: Record<string, any>, height?: (room:any)=>number }} [opts]
 */
export function finishSchedule(rooms, { openings = [], walls = {}, height = () => 8 } = {}) {
  const rows = [];
  const paint = new Map(),
    trim = new Map();
  rooms.forEach((r, i) => {
    const f = r.props?.finish ? normalizeFinish(r.props.finish) : null;
    if (!f) return;
    const name = r.props?.name || `Room ${i + 1}`,
      h = r.props?.ceilingHeight ?? height(r),
      P = r.interior ?? r.polygon,
      perim = P.reduce((a, p, k) => a + Math.hypot(P[(k + 1) % P.length].x - p.x, P[(k + 1) % P.length].y - p.y), 0),
      ops = openings.filter((o) => (r.walls ?? []).includes(o.wallId) && walls[o.wallId]),
      openArea = ops.reduce((a, o) => a + o.width * o.height, 0),
      doorWidth = ops.filter((o) => o.kind === 'door').reduce((a, o) => a + o.width, 0),
      wallArea = Math.max(0, perim * h - openArea),
      tiles = tileLayout(P, f);
    const gal = (a) => r2((a * f.coats) / PAINT_COVERAGE);
    const row = {
      name,
      levelId: r.levelId ?? '',
      outline: P,
      area: r2(r.area ?? 0),
      tiles,
      tile: f.pattern ? `${f.tileW} x ${f.tileL} in, ${PATTERNS[f.pattern].label.toLowerCase()}` : '',
      wallColor: f.wallColor,
      wallArea: r2(wallArea),
      wallGallons: f.wallColor ? gal(wallArea) : 0,
      ceilingColor: f.ceilingColor,
      ceilingGallons: f.ceilingColor ? gal(r.area ?? 0) : 0,
      base: f.base,
      baseFeet: f.base !== 'none' ? r2(Math.max(0, perim - doorWidth)) : 0,
      crown: f.crown,
      crownFeet: f.crown !== 'none' ? r2(perim) : 0,
      coats: f.coats,
    };
    rows.push(row);
    if (row.wallColor) paint.set(row.wallColor, r2((paint.get(row.wallColor) ?? 0) + row.wallGallons));
    if (row.ceilingColor) paint.set(row.ceilingColor, r2((paint.get(row.ceilingColor) ?? 0) + row.ceilingGallons));
    if (row.baseFeet)
      trim.set(
        `Base: ${BASE_PROFILES[row.base]} ${f.baseHeight} in`,
        r2((trim.get(`Base: ${BASE_PROFILES[row.base]} ${f.baseHeight} in`) ?? 0) + row.baseFeet),
      );
    if (row.crownFeet) trim.set(`Crown: ${CROWN_PROFILES[row.crown]}`, r2((trim.get(`Crown: ${CROWN_PROFILES[row.crown]}`) ?? 0) + row.crownFeet));
  });
  return {
    rows,
    paint: [...paint].map(([color, gallons]) => ({ color, gallons, buy: Math.ceil(gallons - 1e-9) })),
    trim: [...trim].map(([item, feet]) => ({ item, feet })),
  };
}
