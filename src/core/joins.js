const EPS = 1e-6;
const same = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < EPS;
const dir = (a, b) => { const L = Math.hypot(b.x - a.x, b.y - a.y); return { x: (b.x - a.x) / L, y: (b.y - a.y) / L }; };

function intersect(p, r, q, s) {
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < EPS) return null;
  const t = ((q.x - p.x) * s.y - (q.y - p.y) * s.x) / den;
  return { x: p.x + t * r.x, y: p.y + t * r.y };
}

// Mitred inner/outer corner where two walls share an endpoint; null if unjoined or collinear.
export function mitreCorner(w1, w2) {
  for (const k1 of ["start", "end"]) for (const k2 of ["start", "end"]) {
    if (!same(w1[k1], w2[k2])) continue;
    const c = w1[k1];
    const u1 = dir(c, k1 === "end" ? w1.start : w1.end);
    const u2 = dir(c, k2 === "end" ? w2.start : w2.end);
    const pts = [];
    for (const s1 of [1, -1]) for (const s2 of [1, -1]) {
      const p = { x: c.x - u1.y * w1.thickness / 2 * s1, y: c.y + u1.x * w1.thickness / 2 * s1 };
      const q = { x: c.x - u2.y * w2.thickness / 2 * s2, y: c.y + u2.x * w2.thickness / 2 * s2 };
      const pt = intersect(p, u1, q, u2);
      if (!pt) return null;
      pts.push({ pt, side: (pt.x - c.x) * (u1.x + u2.x) + (pt.y - c.y) * (u1.y + u2.y) });
    }
    pts.sort((a, b) => b.side - a.side);   // inner lies along the angle bisector, outer opposite
    return { joint: c, inner: pts[0].pt, outer: pts[3].pt };
  }
  return null;
}

export function findJoints(project) {
  const ws = Object.values(project.walls), out = [];
  for (let i = 0; i < ws.length; i++) for (let j = i + 1; j < ws.length; j++) {
    const m = mitreCorner(ws[i], ws[j]);
    if (m) out.push({ a: ws[i].id, b: ws[j].id, ...m });
  }
  return out;
}
