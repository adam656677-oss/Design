// Geometry for drawing walls by pointing and typing. No DOM: main.js feeds it pointer positions in feet.
// A chain is a list of confirmed points; the segment being drawn runs from the last point to the pointer.
import { snapPoint, pointAtDistance } from '../src/core/snap.js';
import { inchesToFeet } from '../src/core/scale.js';

const INCH = inchesToFeet(1),
  STEP_DEG = 45,
  EPS = 1e-6;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angleDeg = (a, b) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
const onStep = (a, b, tolDeg = 0.5) => {
  const r = angleDeg(a, b) / STEP_DEG;
  return Math.abs(r - Math.round(r)) * STEP_DEG <= tolDeg;
};
const roundTo = (v, step) => (step ? Math.round(v / step) * step : v);

// What the next point would be for the pointer at `pointer`.
// Ortho (default) locks the direction to the nearest 45 degrees and rounds the length to 1 in, unless an existing wall end
// or midpoint is under the pointer and lies on a 45 degree line from the anchor (so loops can close exactly).
// ends: false and grid: 0 turn off snapping to wall ends and to the 1 in grid (the status-bar snap switches).
export function previewSegment(project, anchor, pointer, { ortho = true, tolerance = 0.5, grid = INCH, ends = true } = {}) {
  if (!anchor) {
    const s = snapPoint(pointer, project, { tolerance, grid, ends });
    return { start: null, end: s.point, snap: s.type, length: 0, angleDeg: 0 };
  }
  const s = snapPoint(pointer, project, { tolerance, grid, ends });
  if ((s.type === 'endpoint' || s.type === 'midpoint') && dist(anchor, s.point) > EPS && (!ortho || onStep(anchor, s.point)))
    return { start: anchor, end: s.point, snap: s.type, length: dist(anchor, s.point), angleDeg: angleDeg(anchor, s.point) };
  if (!ortho) {
    const end = { x: roundTo(pointer.x, grid), y: roundTo(pointer.y, grid) };
    return { start: anchor, end, snap: 'grid', length: dist(anchor, end), angleDeg: angleDeg(anchor, end) };
  }
  const dx = pointer.x - anchor.x,
    dy = pointer.y - anchor.y;
  const a = roundTo(Math.atan2(dy, dx) / (Math.PI / 180), STEP_DEG),
    rad = (a * Math.PI) / 180;
  const along = Math.max(0, dx * Math.cos(rad) + dy * Math.sin(rad));
  const length = roundTo(along, grid);
  const end = { x: anchor.x + Math.cos(rad) * length, y: anchor.y + Math.sin(rad) * length };
  // cos/sin of exact multiples of 45 degrees leave 1e-16 noise; clean it so walls are exactly horizontal or vertical
  for (const k of ['x', 'y']) end[k] = Math.round(end[k] * 1e9) / 1e9;
  return { start: anchor, end, snap: 'ortho', length, angleDeg: a };
}

// End point for a typed length, going from `anchor` toward `directionPoint`.
export function pointAlong(anchor, directionPoint, length) {
  if (dist(anchor, directionPoint) < EPS) throw new Error('Move the pointer to give the wall a direction first');
  if (!(length > 0)) throw new Error('Wall length must be positive');
  const p = pointAtDistance(anchor, directionPoint, length);
  return { x: Math.round(p.x * 1e9) / 1e9, y: Math.round(p.y * 1e9) / 1e9 };
}

export const closesLoop = (points, p, tol = 1e-6) => points.length >= 3 && dist(points[0], p) <= tol;

export const segmentsFromPoints = (points, closed = false) => {
  const out = [];
  for (let i = 0; i + 1 < points.length; i++) out.push({ start: points[i], end: points[i + 1] });
  if (closed && points.length >= 3) out.push({ start: points[points.length - 1], end: points[0] });
  return out;
};

// SVG for the rubber band while drawing: placed segments, the segment being drawn, its length, and the snap marker.
export function overlaySvg(points, preview, toScreen, fmt) {
  const o = [];
  const P = (p) => {
    const s = toScreen(p);
    return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
  };
  if (points.length > 1) o.push(`<polyline class="draw-placed" points="${points.map(P).join(' ')}"/>`);
  for (const p of points) {
    const s = toScreen(p);
    o.push(`<circle class="draw-vertex" cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="4"/>`);
  }
  if (preview) {
    const e = toScreen(preview.end);
    if (preview.start) {
      const a = toScreen(preview.start);
      o.push(`<line class="draw-rubber" x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${e.x.toFixed(1)}" y2="${e.y.toFixed(1)}"/>`);
      if (preview.length > 0)
        o.push(
          `<text class="draw-len" x="${((a.x + e.x) / 2).toFixed(1)}" y="${((a.y + e.y) / 2 - 8).toFixed(1)}" text-anchor="middle">${fmt(preview.length)}</text>`,
        );
    }
    o.push(`<circle class="draw-snap ${preview.snap}" cx="${e.x.toFixed(1)}" cy="${e.y.toFixed(1)}" r="${preview.snap === 'endpoint' ? 8 : 5}"/>`);
  }
  return o.join('');
}
