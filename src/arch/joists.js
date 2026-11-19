// @ts-check
// Smart joists: lay out the joists of a floor or a ceiling over a rectangle. The joists run the short way (the shorter span) unless told otherwise, at the chosen spacing, with a rim
// joist at each end, blocking at mid-span when the span is long, and doubled joists and headers around openings (a stair opening, a chimney). The result is every piece with its plan
// position, a lumber list (size, length, count, board feet) and a check of the span against a table.
//
// THE SPAN TABLE IS A PLACEHOLDER. The values below are deliberately conservative round numbers for common framing lumber at 16 in on centre; they are not the code's tables, which
// depend on species, grade, load and deflection limit. Replace them with the table for your lumber and local code (they are editable: pass `spanTable`), or have the sizes checked
// by an engineer. Plan coordinates are feet; sizes are nominal lumber. Pure: no document, no drawing.
import { inchesToFeet } from '../core/scale.js';

export const LUMBER = {
  '2x6': { t: 1.5, d: 5.5, nominal: [2, 6] },
  '2x8': { t: 1.5, d: 7.25, nominal: [2, 8] },
  '2x10': { t: 1.5, d: 9.25, nominal: [2, 10] },
  '2x12': { t: 1.5, d: 11.25, nominal: [2, 12] },
};
export const DEFAULT_SPAN_TABLE = { floor: { '2x6': 9, '2x8': 12, '2x10': 15, '2x12': 18 }, ceiling: { '2x6': 12, '2x8': 16, '2x10': 20, '2x12': 24 } }; // feet at 16 in on centre (placeholder)
const SPACING_FACTOR = { 12: 1.1, 16: 1, 19.2: 0.92, 24: 0.8 };
const MAX_STOCK = 20,
  TOL = 1e-6,
  r3 = (x) => Math.round(x * 1000) / 1000;

export function normalizeFloor(raw = {}) {
  const n = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
  const rect =
    raw.rect && ['x0', 'y0', 'x1', 'y1'].every((k) => Number.isFinite(raw.rect[k]))
      ? {
          x0: Math.min(raw.rect.x0, raw.rect.x1),
          y0: Math.min(raw.rect.y0, raw.rect.y1),
          x1: Math.max(raw.rect.x0, raw.rect.x1),
          y1: Math.max(raw.rect.y0, raw.rect.y1),
        }
      : null;
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Floor framing'),
    levelId: String(raw.levelId ?? ''),
    mode: raw.mode === 'ceiling' ? 'ceiling' : 'floor',
    rect,
    direction: ['x', 'y'].includes(raw.direction) ? raw.direction : 'auto',
    spacing: n(raw.spacing, 16, 8, 48),
    size: LUMBER[raw.size] ? raw.size : '2x10',
    beams: Array.isArray(raw.beams) ? raw.beams.map(Number).filter(Number.isFinite) : [], // beam positions across the span, feet from the start edge
    openings: Array.isArray(raw.openings)
      ? raw.openings
          .filter((o) => ['x0', 'y0', 'x1', 'y1'].every((k) => Number.isFinite(o?.[k])))
          .map((o) => ({ x0: Math.min(o.x0, o.x1), y0: Math.min(o.y0, o.y1), x1: Math.max(o.x0, o.x1), y1: Math.max(o.y0, o.y1) }))
      : [],
    blocking: raw.blocking !== false,
    rim: raw.rim !== false,
  };
}

const stockLength = (len) => Math.min(MAX_STOCK, Math.max(8, Math.ceil(len - TOL) + (Math.ceil(len - TOL) % 2))); // the next even foot, 8 ft at least
export function maxSpan(size, mode, spacing, table = DEFAULT_SPAN_TABLE) {
  const base = table[mode]?.[size];
  if (base === undefined) return 0;
  const keys = Object.keys(SPACING_FACTOR).map(Number),
    nearest = keys.reduce((m, k) => (Math.abs(k - spacing) < Math.abs(m - spacing) ? k : m), keys[0]);
  return r3(base * (SPACING_FACTOR[nearest] ?? 1) * (spacing >= 12 && spacing <= 24 ? 1 : 0.7));
}
export function recommendSize(span, mode, spacing, table = DEFAULT_SPAN_TABLE) {
  return Object.keys(LUMBER).find((s) => maxSpan(s, mode, spacing, table) >= span - TOL) ?? null;
}

export function layoutJoists(input, { spanTable = DEFAULT_SPAN_TABLE, tableLabel = null } = {}) {
  const f = normalizeFloor(input),
    problems = [],
    notes = [];
  if (!f.rect) return { floor: f, ok: false, problems: ['The framing needs a rectangle to cover'], notes, pieces: [], lumber: [], totals: null };
  const { x0, y0, x1, y1 } = f.rect,
    W = x1 - x0,
    D = y1 - y0;
  if (W < 1 || D < 1) return { floor: f, ok: false, problems: ['The rectangle is too small to frame'], notes, pieces: [], lumber: [], totals: null };
  const alongX = f.direction === 'x' ? true : f.direction === 'y' ? false : W <= D; // joists run along x when x is the shorter way
  const S = alongX ? W : D,
    L = alongX ? D : W,
    spacingFt = inchesToFeet(f.spacing),
    th = inchesToFeet(LUMBER[f.size].t),
    depthIn = LUMBER[f.size].d;
  const at = (a, p) => (alongX ? { x: x0 + a, y: y0 + p } : { x: x0 + p, y: y0 + a }); // a along the joists, p across them
  const beams = [...new Set(f.beams.filter((b) => b > 0.5 && b < S - 0.5))].sort((a, b) => a - b);
  const bearings = [0, ...beams, S],
    spans = bearings.slice(1).map((b, i) => r3(b - bearings[i]));
  const worst = Math.max(...spans),
    limit = maxSpan(f.size, f.mode, f.spacing, spanTable),
    pieces = [];

  // joist lines across the width: the first at one edge, then every spacing, then one at the far edge
  const ps = [];
  for (let p = 0; p < L - TOL; p += spacingFt) ps.push(r3(p));
  ps.push(r3(L));
  const opens = f.openings
    .map((o) => ({
      ...o,
      a0: alongX ? o.x0 - x0 : o.y0 - y0,
      a1: alongX ? o.x1 - x0 : o.y1 - y0,
      p0: alongX ? o.y0 - y0 : o.x0 - x0,
      p1: alongX ? o.y1 - y0 : o.x1 - x0,
    }))
    .filter((o) => o.a1 > 0 && o.a0 < S && o.p1 > 0 && o.p0 < L);
  const add = (kind, a0, a1, p) => {
    const len = r3(a1 - a0);
    if (len > 0.04) pieces.push({ kind, size: f.size, length: len, from: at(a0, p), to: at(a1, p) });
  };
  // a joist whose line crosses an opening is cut short on both sides of it, leaving room for the double header at each end
  for (const p of ps) {
    let runs = [[0, S]];
    for (const o of opens)
      if (p > o.p0 + TOL && p < o.p1 - TOL)
        runs = runs.flatMap(([a, b]) =>
          [
            [a, Math.min(b, o.a0 - 2 * th)],
            [Math.max(a, o.a1 + 2 * th), b],
          ].filter(([u, v]) => v - u > 0.04),
        );
    for (const [a, b] of runs) add('joist', a, b, p);
  }
  // around each opening: a double header at each end, across the opening and between the trimmers, and a trimmer along each side
  for (const o of opens) {
    const p0 = Math.max(0, o.p0),
      p1 = Math.min(L, o.p1),
      across = r3(p1 - p0 + 2 * th);
    for (const a of [o.a0 - 2 * th, o.a0 - th, o.a1, o.a1 + th])
      if (a >= -TOL && a + th <= S + TOL) pieces.push({ kind: 'header', size: f.size, length: across, from: at(a, p0 - th), to: at(a, p1 + th) });
    for (const p of [p0 - th, p1]) if (p >= -TOL && p + th <= L + TOL) add('trimmer', Math.max(0, o.a0 - 2 * th), Math.min(S, o.a1 + 2 * th), p);
  }
  if (f.rim) for (const a of [0, S]) pieces.push({ kind: 'rim', size: f.size, length: r3(L), from: at(a, 0), to: at(a, L) });
  if (f.blocking && worst > 8)
    for (let i = 0; i < bearings.length - 1; i++) {
      if (spans[i] <= 8) continue;
      const mid = (bearings[i] + bearings[i + 1]) / 2;
      for (let k = 0; k < ps.length - 1; k++) {
        const len = r3(ps[k + 1] - ps[k] - th);
        if (len > 0.1) pieces.push({ kind: 'blocking', size: f.size, length: len, from: at(mid, ps[k] + th / 2), to: at(mid, ps[k + 1] - th / 2) });
      }
    }

  // lumber list: pieces rounded up to stock lengths, and board feet by the nominal size
  const lumberMap = new Map();
  for (const p of pieces) {
    const stock = stockLength(p.length),
      key = `${p.size}|${stock}`,
      e = lumberMap.get(key) ?? { size: p.size, stock, count: 0 };
    e.count++;
    lumberMap.set(key, e);
  }
  const lumber = [...lumberMap.values()]
    .sort((a, b) => a.size.localeCompare(b.size) || a.stock - b.stock)
    .map((e) => ({ ...e, boardFeet: r3(((LUMBER[e.size].nominal[0] * LUMBER[e.size].nominal[1]) / 12) * e.stock * e.count) }));
  const count = (k) => pieces.filter((p) => p.kind === k).length;
  const totals = {
    joists: count('joist'),
    rim: count('rim'),
    headers: count('header'),
    trimmers: count('trimmer'),
    blocking: count('blocking'),
    pieces: pieces.length,
    boardFeet: r3(lumber.reduce((a, e) => a + e.boardFeet, 0)),
    area: r3(W * D),
    spanAcross: r3(S),
    spanOfJoists: worst,
    direction: alongX ? 'x' : 'y',
  };

  if (worst > limit + TOL) {
    const better = recommendSize(worst, f.mode, f.spacing, spanTable);
    if (tableLabel && !limit)
      problems.push(`${tableLabel} has no entry for a ${f.size} ${f.mode} joist: enter one in Framing > Size tables, or choose a size it lists`);
    else
      problems.push(
        `The joists span ${worst} ft; a ${f.size} at ${f.spacing} in is good to about ${limit} ft in ${tableLabel ?? 'this table'}. ${better ? `Use ${better}, or add a beam` : 'Add a beam or use engineered joists'}`,
      );
  }
  if (spans.length > 1)
    notes.push(`${beams.length} beam${beams.length > 1 ? 's' : ''} shorten the span to ${worst} ft; size the beam${beams.length > 1 ? 's' : ''} separately`);
  if (stockLength(S) >= MAX_STOCK && S > MAX_STOCK) notes.push(`Joists longer than ${MAX_STOCK} ft are lapped over a beam or need engineered lumber`);
  if (depthIn / LUMBER[f.size].t > 6)
    notes.push(
      'A joist more than six times as deep as it is thick needs blocking or bridging at the ends and at mid-span (the layout adds rim joists and, over 8 ft, mid-span blocking)',
    );
  notes.push(
    tableLabel
      ? `Span limits come from ${tableLabel}: the species, grade, loads and deflection limit must match that table`
      : 'Span limits are placeholder values, not the code tables: confirm the size for your lumber and loads',
  );
  return {
    floor: f,
    rect: f.rect,
    ok: problems.length === 0,
    problems,
    notes,
    pieces,
    lumber,
    totals,
    spans,
    bearings,
    maxSpan: limit,
    recommended: recommendSize(worst, f.mode, f.spacing, spanTable),
  };
}
