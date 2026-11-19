// @ts-check
// General wall junction solver: corners, T-junctions, crossings and 3+ wall joins.
// Walls are split at every node; each piece gets a polygon whose ends are trimmed to the junction.
const TOL = 1e-5;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function cross2(a, b) {
  return a.x * b.y - a.y * b.x;
}
function lineHit(p, r, q, s) {
  const den = cross2(r, s);
  if (Math.abs(den) < 1e-9) return null;
  const t = cross2({ x: q.x - p.x, y: q.y - p.y }, s) / den;
  return { x: p.x + t * r.x, y: p.y + t * r.y };
}
function segHit(a, b, c, d) {
  const r = { x: b.x - a.x, y: b.y - a.y },
    s = { x: d.x - c.x, y: d.y - c.y };
  const den = cross2(r, s);
  if (Math.abs(den) < 1e-12) return null;
  const t = cross2({ x: c.x - a.x, y: c.y - a.y }, s) / den;
  const u = cross2({ x: c.x - a.x, y: c.y - a.y }, r) / den;
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  return { x: a.x + t * r.x, y: a.y + t * r.y };
}
const polyArea = (p) =>
  p.reduce((s, a, i) => {
    const b = p[(i + 1) % p.length];
    return s + (a.x * b.y - b.x * a.y);
  }, 0) / 2;

// A through wall is a pair of opposite arms from the same wall; the thicker one wins.
function findThrough(arms) {
  let best = null;
  for (let i = 0; i < arms.length; i++)
    for (let j = i + 1; j < arms.length; j++) {
      const a = arms[i],
        b = arms[j];
      if (a.piece.wallId !== b.piece.wallId) continue;
      if (Math.abs(a.dir.x + b.dir.x) > 1e-6 || Math.abs(a.dir.y + b.dir.y) > 1e-6) continue;
      if (!best || a.h > best[0].h + 1e-12) best = [a, b];
    }
  return best;
}

export function solveJunctions(wallsIn, { miterLimit = 4 } = {}) {
  const walls = Array.isArray(wallsIn) ? wallsIn : Object.values(wallsIn);
  for (const w of walls) {
    if (!(dist(w.start, w.end) > TOL)) throw new Error(`Wall ${w.id} has zero length`);
    if (!(w.thickness > 0)) throw new Error(`Wall ${w.id} needs a positive thickness`);
  }
  const nodes = [];
  const nodeAt = (p) => {
    let n = nodes.find((q) => dist(q.point, p) <= TOL);
    if (!n) {
      n = { id: `n${nodes.length + 1}`, point: { x: p.x, y: p.y }, arms: [] };
      nodes.push(n);
    }
    return n;
  };
  const onBody = (w, p) => {
    const L = dist(w.start, w.end),
      dx = (w.end.x - w.start.x) / L,
      dy = (w.end.y - w.start.y) / L;
    const rx = p.x - w.start.x,
      ry = p.y - w.start.y;
    const t = rx * dx + ry * dy;
    return Math.abs(rx * dy - ry * dx) <= TOL && t >= -TOL && t <= L + TOL;
  };

  const pieces = [];
  for (const w of walls) {
    const pts = [w.start, w.end];
    for (const o of walls) {
      if (o === w) continue;
      for (const p of [o.start, o.end]) if (onBody(w, p)) pts.push(p);
      const h = segHit(w.start, w.end, o.start, o.end);
      if (h) pts.push(h);
    }
    const L = dist(w.start, w.end),
      d = { x: (w.end.x - w.start.x) / L, y: (w.end.y - w.start.y) / L };
    const ids = [];
    for (const p of pts) {
      const n = nodeAt(p);
      const t = (n.point.x - w.start.x) * d.x + (n.point.y - w.start.y) * d.y;
      if (!ids.some((q) => q.n === n)) ids.push({ n, t });
    }
    ids.sort((a, b) => a.t - b.t);
    for (let i = 0; i < ids.length - 1; i++) {
      const a = ids[i].n,
        b = ids[i + 1].n;
      if (a === b) continue;
      const piece = { id: `${w.id}#${pieces.filter((x) => x.wallId === w.id).length + 1}`, wallId: w.id, from: a.id, to: b.id, dir: d, thickness: w.thickness };
      pieces.push(piece);
      a.arms.push({ piece, at: 'from', dir: d, h: w.thickness / 2 });
      b.arms.push({ piece, at: 'to', dir: { x: -d.x, y: -d.y }, h: w.thickness / 2 });
    }
  }

  const warnings = [];
  for (const n of nodes) {
    for (const a of n.arms) a.angle = Math.atan2(a.dir.y, a.dir.x);
    n.arms.sort((a, b) => a.angle - b.angle);
    for (let i = 1; i < n.arms.length; i++)
      if (n.arms[i].angle - n.arms[i - 1].angle < 1e-6) throw new Error(`Overlapping walls at (${n.point.x}, ${n.point.y})`);
    const m = n.arms.length,
      c = n.point;
    const nl = (u) => ({ x: -u.y, y: u.x });
    if (m === 1) {
      const a = n.arms[0];
      a.leftEnd = { x: c.x + nl(a.dir).x * a.h, y: c.y + nl(a.dir).y * a.h };
      a.rightEnd = { x: c.x - nl(a.dir).x * a.h, y: c.y - nl(a.dir).y * a.h };
      n.kind = 'end';
      n.corners = [];
      continue;
    }
    n.corners = [];
    const through = m >= 3 ? findThrough(n.arms) : null;
    if (through) {
      const [T1, T2] = through;
      const nT = nl(T1.dir),
        H = T1.h;
      for (const A of [T1, T2]) {
        A.leftEnd = { x: c.x + nl(A.dir).x * A.h, y: c.y + nl(A.dir).y * A.h };
        A.rightEnd = { x: c.x - nl(A.dir).x * A.h, y: c.y - nl(A.dir).y * A.h };
      }
      for (const A of n.arms) {
        if (A === T1 || A === T2) continue;
        const side = Math.sign(A.dir.x * nT.x + A.dir.y * nT.y);
        const face = { x: c.x + nT.x * H * side, y: c.y + nT.y * H * side };
        const left = { x: c.x + nl(A.dir).x * A.h, y: c.y + nl(A.dir).y * A.h };
        const right = { x: c.x - nl(A.dir).x * A.h, y: c.y - nl(A.dir).y * A.h };
        A.leftEnd = lineHit(left, A.dir, face, T1.dir);
        A.rightEnd = lineHit(right, A.dir, face, T1.dir);
        n.corners.push({ between: [A.piece.id, T1.piece.id], angleDeg: null, kind: 'butt', point: A.leftEnd });
      }
      const otherThrough = n.arms.filter((a) => a !== T1 && a !== T2);
      n.kind =
        m === 3
          ? 'T'
          : m === 4 &&
              otherThrough.length === 2 &&
              Math.abs(otherThrough[0].dir.x + otherThrough[1].dir.x) < 1e-6 &&
              Math.abs(otherThrough[0].dir.y + otherThrough[1].dir.y) < 1e-6
            ? 'cross'
            : 'multi';
      continue;
    }
    for (let k = 0; k < m; k++) {
      const A = n.arms[k],
        B = n.arms[(k + 1) % m];
      const P = { x: c.x + nl(A.dir).x * A.h, y: c.y + nl(A.dir).y * A.h };
      const Q = { x: c.x - nl(B.dir).x * B.h, y: c.y - nl(B.dir).y * B.h };
      let gap = (B.angle - A.angle + 2 * Math.PI) % (2 * Math.PI);
      if (m === 2 && k === 1 && gap === 0) gap = 2 * Math.PI;
      const hit = lineHit(P, A.dir, Q, B.dir);
      const limit = miterLimit * 2 * Math.max(A.h, B.h);
      let kind = 'miter';
      if (hit && dist(hit, c) <= limit && gap < Math.PI - 1e-6) {
        A.leftEnd = hit;
        B.rightEnd = hit;
      } else if (Math.abs(gap - Math.PI) <= 1e-6) {
        A.leftEnd = P;
        B.rightEnd = Q;
        kind = Math.abs(A.h - B.h) < 1e-9 ? 'straight' : 'step';
      } else if (hit && dist(hit, c) <= limit) {
        A.leftEnd = hit;
        B.rightEnd = hit;
      } else {
        A.leftEnd = P;
        B.rightEnd = Q;
        kind = 'bevel';
        warnings.push(`Sharp angle at (${c.x}, ${c.y}) was bevelled`);
      }
      n.corners.push({ between: [A.piece.id, B.piece.id], angleDeg: (gap * 180) / Math.PI, kind, point: A.leftEnd });
    }
    const dirsAt = n.arms.map((a) => a.angle);
    const opposite = (x, y) => Math.abs((Math.abs(x - y) % (2 * Math.PI)) - Math.PI) < 1e-6;
    const hasStraight = dirsAt.some((x, i) => dirsAt.some((y, j) => j > i && opposite(x, y)));
    if (m === 2) n.kind = hasStraight ? 'straight' : 'corner';
    else if (m === 3 && hasStraight) n.kind = 'T';
    else if (m === 4 && dirsAt.filter((x, i) => dirsAt.some((y, j) => j !== i && opposite(x, y))).length === 4) n.kind = 'cross';
    else n.kind = 'multi';
  }

  for (const p of pieces) {
    const a = nodes.find((n) => n.id === p.from).arms.find((x) => x.piece === p && x.at === 'from');
    const b = nodes.find((n) => n.id === p.to).arms.find((x) => x.piece === p && x.at === 'to');
    p.polygon = [a.rightEnd, b.leftEnd, b.rightEnd, a.leftEnd];
    p.area = polyArea(p.polygon);
  }
  return {
    nodes: nodes.map((n) => ({
      id: n.id,
      point: n.point,
      kind: n.kind,
      armCount: n.arms.length,
      corners: n.corners,
      arms: n.arms.map((a) => ({ pieceId: a.piece.id, wallId: a.piece.wallId, angleDeg: (a.angle * 180) / Math.PI })),
    })),
    pieces: pieces.map(({ id, wallId, from, to, polygon, area }) => ({ id, wallId, from, to, polygon, area })),
    warnings,
  };
}
