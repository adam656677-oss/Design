// @ts-check
// Water features: pools, spas, ponds and fountains as a plan outline with a depth. Volume, surface, coping, a pump size from the
// turnover, a pond liner size, and the barrier a pool or spa needs.
// THE BARRIER RULE FOLLOWS IRC APPENDIX AG AND THE ISPSC (a barrier at least 48 in high round a pool or spa that holds water 24 in
// deep or more, gates that self-close and self-latch) AS COMMONLY ADOPTED: confirm the local code, which may differ. Turnover times,
// liner overlap and the pond depth guide are starting values to confirm with the builder or supplier. Plan feet; depths in feet. Pure.

export const WATER_KINDS = {
  pool: { label: 'Pool', shallow: 3.5, deep: 6, turnover: 8, barrier: true },
  spa: { label: 'Spa', shallow: 3, deep: 3, turnover: 0.5, barrier: true },
  pond: { label: 'Pond', shallow: 1.5, deep: 2, turnover: 1, barrier: false },
  fountain: { label: 'Fountain', shallow: 1, deep: 1, turnover: 0.25, barrier: false },
};
export const GALLONS_PER_CUFT = 7.48052;
// IRC AG105.2 / ISPSC 305: barrier at least 48 in; it applies to water 24 in deep or more
export const BARRIER_MIN_FT = 4;
export const BARRIER_DEPTH_FT = 2;

const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const pt = (p) => ({ x: num(p?.x, 0, -1e5, 1e5), y: num(p?.y, 0, -1e5, 1e5) });
const r2 = (v) => Math.round(v * 100) / 100;

export function normalizeWater(raw = {}) {
  const kind = WATER_KINDS[raw.kind] ? raw.kind : 'pool',
    K = WATER_KINDS[kind];
  const pts = Array.isArray(raw.points) ? raw.points.map(pt) : [];
  const shallow = num(raw.shallow, K.shallow, 0.25, 20);
  const fallback =
    kind === 'pool'
      ? [pt({ x: 0, y: 0 }), pt({ x: 32, y: 0 }), pt({ x: 32, y: 16 }), pt({ x: 0, y: 16 })]
      : kind === 'spa'
        ? [pt({ x: 0, y: 0 }), pt({ x: 8, y: 0 }), pt({ x: 8, y: 8 }), pt({ x: 0, y: 8 })]
        : [pt({ x: 0, y: 0 }), pt({ x: 10, y: 0 }), pt({ x: 10, y: 8 }), pt({ x: 0, y: 8 })];
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? K.label).slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    kind,
    shallow,
    deep: Math.max(shallow, num(raw.deep, Math.max(K.deep, shallow), 0.25, 20)),
    turnover: num(raw.turnover, K.turnover, 0.1, 48), // hours to pass the whole volume through the filter once
    coping: num(raw.coping, kind === 'pool' || kind === 'spa' ? 12 : 0, 0, 36), // inches wide
    price: num(raw.price, 0, 0, 1e7),
    points: pts.length >= 3 ? pts : fallback,
  };
}

const area = (P) => {
  let a = 0;
  for (let i = 0; i < P.length; i++) a += P[i].x * P[(i + 1) % P.length].y - P[(i + 1) % P.length].x * P[i].y;
  return Math.abs(a) / 2;
};
const perimeter = (P) => P.reduce((a, q, i) => a + Math.hypot(P[(i + 1) % P.length].x - q.x, P[(i + 1) % P.length].y - q.y), 0);
export function pointInPolygon(q, P) {
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++)
    if (P[i].y > q.y !== P[j].y > q.y && q.x < ((P[j].x - P[i].x) * (q.y - P[i].y)) / (P[j].y - P[i].y) + P[i].x) inside = !inside;
  return inside;
}

export function planWater(input) {
  const w = normalizeWater(input),
    K = WATER_KINDS[w.kind],
    problems = [],
    notes = [],
    rows = [];
  const A = area(w.points),
    Pm = perimeter(w.points),
    avgDepth = (w.shallow + w.deep) / 2,
    cuft = A * avgDepth,
    gallons = cuft * GALLONS_PER_CUFT;
  const out = { water: w, area: r2(A), perimeter: r2(Pm), avgDepth: r2(avgDepth), gallons: Math.round(gallons), rows, problems, notes, cost: r2(w.price) };
  rows.push({ item: 'Water surface', qty: r2(A), unit: 'sq ft' });
  rows.push({ item: 'Water volume', qty: Math.round(gallons), unit: 'gal' });
  // a pump to pass the volume through once in the turnover time
  out.pumpGpm = r2(gallons / (w.turnover * 60));
  rows.push({ item: `Pump, one turnover in ${w.turnover} h`, qty: out.pumpGpm, unit: 'gpm' });
  if (w.coping > 0) rows.push({ item: `Coping, ${w.coping} in`, qty: r2(Pm), unit: 'ft' });
  if (w.kind === 'pond' || w.kind === 'fountain') {
    // a flexible liner covers the bottom, both sides at the deepest depth, plus 1 ft overlap all round (a common rule; a starting value)
    const xs = w.points.map((q) => q.x),
      ys = w.points.map((q) => q.y),
      lw = Math.max(...xs) - Math.min(...xs) + 2 * w.deep + 2,
      ll = Math.max(...ys) - Math.min(...ys) + 2 * w.deep + 2;
    out.liner = { w: Math.ceil(lw), l: Math.ceil(ll) };
    rows.push({ item: `Liner ${Math.ceil(lw)} x ${Math.ceil(ll)} ft`, qty: Math.ceil(lw) * Math.ceil(ll), unit: 'sq ft' });
  }
  out.needsBarrier = K.barrier || w.deep >= BARRIER_DEPTH_FT;
  if (w.kind === 'pond' && w.deep >= BARRIER_DEPTH_FT)
    notes.push(`${w.name} is ${w.deep} ft deep; many codes treat water ${BARRIER_DEPTH_FT} ft deep or more as a pool that needs a barrier`);
  if (w.kind === 'pool' && w.deep < 5) notes.push(`${w.name} is ${w.deep} ft at its deepest; a diving board needs a much deeper diving envelope`);
  out.ok = problems.length === 0;
  return out;
}

/**
 * The barrier round each pool or spa: a closed fence run at least 48 in high (its ends within 1 ft, or meeting the house) that encloses the water.
 * @param {any[]} waters planWater results
 * @param {any[]} fences planFence results
 * @param {{x:number,y:number}[][]} houseOutlines the house's outer outlines (a wall of the house may be part of the barrier)
 */
export function barrierChecks(waters, fences, houseOutlines = []) {
  const problems = [],
    notes = [];
  for (const W of waters) {
    if (!W.needsBarrier) continue;
    const P = W.water.points,
      c = { x: P.reduce((a, q) => a + q.x, 0) / P.length, y: P.reduce((a, q) => a + q.y, 0) / P.length };
    let found = null;
    for (const F of fences) {
      const Q = F.fence.points;
      if (Q.length < 3) continue;
      const closed = Math.hypot(Q[0].x - Q.at(-1).x, Q[0].y - Q.at(-1).y) < 1;
      // an open run whose ends both meet the house counts as closed by the house
      const nearHouse = (q) => houseOutlines.some((H) => H.some((a, i) => segDist(q, a, H[(i + 1) % H.length]) < 1.5));
      const shut = closed || (nearHouse(Q[0]) && nearHouse(Q.at(-1)));
      if (shut && pointInPolygon(c, Q)) {
        found = F;
        break;
      }
    }
    if (!found) {
      problems.push(`${W.water.name} needs a barrier at least 48 in high all round it (draw a closed fence round it); confirm the local code`);
      continue;
    }
    if (found.fence.height < BARRIER_MIN_FT)
      problems.push(`${W.water.name}: the barrier ${found.fence.name} is ${found.fence.height} ft high; it must be at least 4 ft (48 in)`);
    if (found.fence.style === 'splitRail') problems.push(`${W.water.name}: a split-rail fence is not a barrier a child cannot climb through`);
    if (found.gates.length)
      notes.push(
        `${W.water.name}: gates in ${found.fence.name} must open away from the pool and self-close and self-latch, with the latch at least 54 in up or on the pool side`,
      );
  }
  return { problems, notes };
}
function segDist(q, a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy);
}
