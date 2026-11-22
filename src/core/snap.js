const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Priority: endpoint > midpoint > horizontal/vertical alignment with anchor > grid. ends: false skips the wall ends, midpoints and
// alignment; grid: 0 (or null) leaves the point where it is instead of rounding it (the status-bar snap switches).
export function snapPoint(p, project, { tolerance = 0.5, grid = 1 / 12, anchor = null, ends = true } = {}) {
  let best = null;
  const consider = (pt, type, rank) => {
    const dist = d(p, pt);
    if (dist <= tolerance && (!best || rank < best.rank || (rank === best.rank && dist < best.dist))) best = { point: pt, type, rank, dist };
  };
  for (const w of ends ? Object.values(project.walls) : []) {
    consider(w.start, 'endpoint', 0);
    consider(w.end, 'endpoint', 0);
    consider({ x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 }, 'midpoint', 1);
  }
  if (anchor && ends) {
    if (Math.abs(p.y - anchor.y) <= tolerance) consider({ x: p.x, y: anchor.y }, 'horizontal', 2);
    if (Math.abs(p.x - anchor.x) <= tolerance) consider({ x: anchor.x, y: p.y }, 'vertical', 2);
  }
  if (best) return { point: best.point, type: best.type };
  if (!grid) return { point: { x: p.x, y: p.y }, type: 'free' };
  return { point: { x: Math.round(p.x / grid) * grid, y: Math.round(p.y / grid) * grid }, type: 'grid' };
}

export function pointAtDistance(anchor, toward, length) {
  const L = d(anchor, toward);
  if (L === 0) throw new Error('Direction undefined');
  return { x: anchor.x + ((toward.x - anchor.x) / L) * length, y: anchor.y + ((toward.y - anchor.y) / L) * length };
}
