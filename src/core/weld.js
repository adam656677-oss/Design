// @ts-check
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Close small gaps: merge nearby endpoints, then pull endpoints onto walls they nearly touch (T-gaps).
export function weldWalls(walls, tol = 0.05) {
  const out = walls.map((w) => ({ ...w, start: { ...w.start }, end: { ...w.end } }));
  const pts = [];
  out.forEach((w) => {
    pts.push({ w, k: 'start' }, { w, k: 'end' });
  });
  const parent = pts.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++) if (dist(pts[i].w[pts[i].k], pts[j].w[pts[j].k]) <= tol) parent[find(i)] = find(j);
  const groups = new Map();
  pts.forEach((p, i) => {
    const r = find(i);
    (groups.get(r) ?? groups.set(r, []).get(r)).push(p);
  });
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const c = { x: g.reduce((s, p) => s + p.w[p.k].x, 0) / g.length, y: g.reduce((s, p) => s + p.w[p.k].y, 0) / g.length };
    g.forEach((p) => {
      p.w[p.k] = { ...c };
    });
  }
  for (const p of pts) {
    const e = p.w[p.k];
    for (const o of out) {
      if (o === p.w) continue;
      const dx = o.end.x - o.start.x,
        dy = o.end.y - o.start.y,
        L2 = dx * dx + dy * dy;
      if (L2 === 0) continue;
      const t = ((e.x - o.start.x) * dx + (e.y - o.start.y) * dy) / L2;
      const L = Math.sqrt(L2);
      if (t * L <= tol || (1 - t) * L <= tol || t < 0 || t > 1) continue;
      const q = { x: o.start.x + t * dx, y: o.start.y + t * dy };
      if (dist(e, q) <= tol && dist(e, q) > 0) {
        p.w[p.k] = q;
        break;
      }
    }
  }
  return out;
}
