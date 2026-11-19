// @ts-check
// Backsplash zones above countertop segments, with window and outlet holes. Inches; run frame (u along the wall).
import { sqInToSqFt, sqFtToSqIn } from '../core/scale.js';
const EPS = 1e-9;
const overlap1 = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

export function backsplashZones(run, segments, opts = {}) {
  const { counterHeight = 36, style = 'short', shortHeight = 4, openAreaTop = 54, cutouts = [], pricePerSqFtCents = 0 } = opts;
  if (!['short', 'full'].includes(style)) throw new Error(`Unknown backsplash style: ${style}`);
  const wallItems = run.items.filter((i) => i.bottom > 0);
  const holesSrc = [...(run.openings ?? []).map((o) => ({ ...o, kind: o.kind ?? 'opening' })), ...cutouts];
  const problems = [];
  const zones = segments.map((seg) => {
    const cuts = new Set([seg.u0, seg.u1]);
    if (style === 'full') for (const w of wallItems) for (const x of [w.u, w.u + w.width]) if (x > seg.u0 + EPS && x < seg.u1 - EPS) cuts.add(x);
    const xs = [...cuts].sort((a, b) => a - b);
    const intervals = [];
    for (let i = 0; i < xs.length - 1; i++) {
      const u0 = xs[i],
        u1 = xs[i + 1],
        mid = (u0 + u1) / 2;
      let top;
      if (style === 'short') top = counterHeight + shortHeight;
      else {
        const cover = wallItems.filter((w) => mid > w.u + EPS && mid < w.u + w.width - EPS);
        top = cover.length ? Math.min(...cover.map((w) => w.bottom)) : openAreaTop;
      }
      if (top - counterHeight <= EPS) {
        problems.push(`no backsplash room at ${u0}"-${u1}" (top ${top}" is not above the counter)`);
        continue;
      }
      intervals.push({ u0, u1, top });
    }
    const holes = [];
    for (const h of holesSrc) {
      if (h.bottom < counterHeight - EPS && h.top > counterHeight + EPS && overlap1(h.u, h.u + h.width, seg.u0, seg.u1) > 0)
        problems.push(`${h.kind ?? 'opening'} ${h.id ?? ''} starts below the countertop height`.replace('  ', ' '));
      for (const iv of intervals) {
        const w = overlap1(h.u, h.u + h.width, iv.u0, iv.u1);
        const v = overlap1(h.bottom, h.top, counterHeight, iv.top);
        if (w > EPS && v > EPS)
          holes.push({
            id: h.id,
            kind: h.kind ?? 'cutout',
            u0: Math.max(h.u, iv.u0),
            u1: Math.min(h.u + h.width, iv.u1),
            v0: Math.max(h.bottom, counterHeight),
            v1: Math.min(h.top, iv.top),
          });
      }
    }
    for (let i = 0; i < holes.length; i++)
      for (let j = i + 1; j < holes.length; j++) {
        const a = holes[i],
          b = holes[j];
        if (overlap1(a.u0, a.u1, b.u0, b.u1) > EPS && overlap1(a.v0, a.v1, b.v0, b.v1) > EPS) problems.push(`holes ${a.id ?? i} and ${b.id ?? j} overlap`);
      }
    const gross = intervals.reduce((s, iv) => s + (iv.u1 - iv.u0) * (iv.top - counterHeight), 0);
    const holeArea = holes.reduce((s, h) => s + (h.u1 - h.u0) * (h.v1 - h.v0), 0);
    const areaSqFt = sqInToSqFt(gross - holeArea);
    return { segment: seg.index, base: counterHeight, intervals, holes, areaSqFt, priceCents: Math.round(areaSqFt * pricePerSqFtCents) };
  });
  return { style, zones, problems, totalAreaSqFt: zones.reduce((s, z) => s + z.areaSqFt, 0), totalCents: zones.reduce((s, z) => s + z.priceCents, 0) };
}

export function tileCount(areaSqFt, tileWidthIn, tileHeightIn, waste = 0.1) {
  if (!(tileWidthIn > 0) || !(tileHeightIn > 0)) throw new Error('Tile size must be positive');
  return Math.ceil((sqFtToSqIn(areaSqFt) / (tileWidthIn * tileHeightIn)) * (1 + waste) - 1e-9);
}
