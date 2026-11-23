// @ts-check
// Find the walls in a picture of a floor plan. Pure pixel work, no drawing and no DOM: give it grey pixels (0 black .. 255 white) and it returns straight, axis-aligned wall segments in
// pixel coordinates, which the caller maps to the plan with the photo's scale (see references.js, imageToPlan) and adds as walls flagged "not measured".
//
// What it handles: dark lines on a light page, as in a drawn or printed plan, a CAD export or a scan, drawn horizontally and vertically, with some noise. What it does not: diagonal
// walls, curved walls, hollow (double-line) walls, shaded rooms, or a photo with strong perspective or uneven light. The result is a starting point to check against the picture
// and a tape measure, never a measurement.

export function grayFromRgba(rgba, width, height) {
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) gray[i] = Math.round(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
  return gray;
}

// Otsu's method: the grey level that best separates dark from light
export function otsuThreshold(gray) {
  const hist = new Array(256).fill(0);
  for (const g of gray) hist[g]++;
  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0,
    wB = 0,
    best = 0,
    threshold = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB,
      mF = (sum - sumB) / wF,
      between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      threshold = t;
    }
  }
  return threshold;
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

// horizontal wall candidates of a dark mask given row by row: runs at least minLength long (gaps of up to `bridge` pixels are closed), joined across rows where they overlap
function horizontalBars(dark, width, height, { minLength, bridge }) {
  const bars = [];
  let prev = [];
  for (let y = 0; y < height; y++) {
    const runs = [];
    let start = -1,
      gap = 0,
      last = -1;
    for (let x = 0; x <= width; x++) {
      const on = x < width && dark[y * width + x];
      if (on) {
        if (start < 0) start = x;
        last = x;
        gap = 0;
      } else if (start >= 0) {
        gap++;
        if (gap > bridge || x === width) {
          if (last - start + 1 >= minLength) runs.push({ x0: start, x1: last });
          start = -1;
          gap = 0;
        }
      }
    }
    const open = [];
    for (const r of runs) {
      const home = prev.find((b) => b.y1 === y - 1 && r.x0 <= b.rows.at(-1).x1 && b.rows.at(-1).x0 <= r.x1 && !b.taken);
      if (home) {
        home.rows.push(r);
        home.y1 = y;
        home.taken = true;
        open.push(home);
      } else {
        const b = { y0: y, y1: y, rows: [r], taken: true };
        bars.push(b);
        open.push(b);
      }
    }
    for (const b of open) b.taken = false;
    prev = open;
  }
  return bars.map((b) => ({
    y0: b.y0,
    y1: b.y1,
    thickness: b.y1 - b.y0 + 1,
    x0: median(b.rows.map((r) => r.x0)),
    x1: median(b.rows.map((r) => r.x1)),
    c: (b.y0 + b.y1) / 2,
  }));
}

export function traceWalls({
  width,
  height,
  gray,
  threshold = otsuThreshold(gray),
  minLength = 40,
  minThickness = 2,
  maxThickness = 24,
  bridge = 2,
  snap = 10,
}) {
  const n = width * height,
    dark = new Uint8Array(n);
  for (let i = 0; i < n; i++) dark[i] = gray[i] <= threshold ? 1 : 0;
  const trans = new Uint8Array(n);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) trans[x * height + y] = dark[y * width + x];
  const keep = (b) => b.thickness >= minThickness && b.thickness <= maxThickness && b.x1 - b.x0 + 1 >= minLength;
  let hs = horizontalBars(dark, width, height, { minLength, bridge })
    .filter(keep)
    .map((b) => ({ axis: 'h', a0: b.x0, a1: b.x1, c: b.c, thickness: b.thickness }));
  let vs = horizontalBars(trans, height, width, { minLength, bridge })
    .filter(keep)
    .map((b) => ({ axis: 'v', a0: b.x0, a1: b.x1, c: b.c, thickness: b.thickness }));

  // join pieces of the same line: same axis, centres within a few pixels, overlapping or nearly touching
  const merge = (list) => {
    const out = [];
    for (const s of [...list].sort((p, q) => p.c - q.c || p.a0 - q.a0)) {
      const m = out.find((o) => Math.abs(o.c - s.c) <= Math.max(3, (o.thickness + s.thickness) / 4) && s.a0 <= o.a1 + 6 && o.a0 <= s.a1 + 6);
      if (m) {
        m.a0 = Math.min(m.a0, s.a0);
        m.a1 = Math.max(m.a1, s.a1);
        m.c = (m.c + s.c) / 2;
        m.thickness = Math.max(m.thickness, s.thickness);
      } else out.push({ ...s });
    }
    return out;
  };
  hs = merge(hs);
  vs = merge(vs);

  // snap ends onto the lines they meet, so corners close and a T meets its wall exactly
  for (const s of hs)
    for (const end of ['a0', 'a1']) {
      const v = vs.find((q) => Math.abs(q.c - s[end]) <= snap + q.thickness / 2 && s.c >= q.a0 - snap && s.c <= q.a1 + snap);
      if (v) s[end] = v.c;
    }
  for (const s of vs)
    for (const end of ['a0', 'a1']) {
      const h = hs.find((q) => Math.abs(q.c - s[end]) <= snap + q.thickness / 2 && s.c >= q.a0 - snap && s.c <= q.a1 + snap);
      if (h) s[end] = h.c;
    }
  const segments = [
    ...hs.map((s) => ({ x0: s.a0, y0: s.c, x1: s.a1, y1: s.c, thickness: s.thickness, axis: 'h' })),
    ...vs.map((s) => ({ x0: s.c, y0: s.a0, x1: s.c, y1: s.a1, thickness: s.thickness, axis: 'v' })),
  ].filter((s) => Math.hypot(s.x1 - s.x0, s.y1 - s.y0) >= minLength);
  return { segments, threshold, darkFraction: dark.reduce((a, b) => a + b, 0) / n };
}

// Split walls where another wall ends on their length (a T), and drop duplicates, so the walls join end to end and rooms can be found. Plan feet; points closer than tol are the same.
export function splitAtJunctions(walls, tol = 0.02) {
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < tol,
    key = (p) => `${Math.round(p.x / tol)},${Math.round(p.y / tol)}`;
  const ends = walls.flatMap((w) => [w.start, w.end]);
  const out = [];
  for (const w of walls) {
    const dx = w.end.x - w.start.x,
      dy = w.end.y - w.start.y,
      len2 = dx * dx + dy * dy,
      cuts = [0, 1];
    for (const p of ends) {
      if (near(p, w.start) || near(p, w.end)) continue;
      const t = ((p.x - w.start.x) * dx + (p.y - w.start.y) * dy) / len2;
      if (t > 0 && t < 1 && Math.hypot(w.start.x + dx * t - p.x, w.start.y + dy * t - p.y) < tol * 2) cuts.push(t);
    }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++) {
      if (cuts[i + 1] - cuts[i] < 1e-9) continue;
      out.push({
        start: { x: w.start.x + dx * cuts[i], y: w.start.y + dy * cuts[i] },
        end: { x: w.start.x + dx * cuts[i + 1], y: w.start.y + dy * cuts[i + 1] },
      });
    }
  }
  const seen = new Set();
  return out.filter((w) => {
    const a = key(w.start),
      b = key(w.end),
      k = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (a === b || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// walls in plan feet from traced segments, through the photo's placement and scale (imageToPlan from references.js is passed in so this file stays free of imports)
export function segmentsToWalls(segments, toPlan) {
  return segments.map((s) => ({ start: toPlan({ x: s.x0, y: s.y0 }), end: toPlan({ x: s.x1, y: s.y1 }) }));
}

// Doors and windows in the traced walls. A plan draws an opening as a gap in a wall line: two traced segments on the same line with a gap
// between them of a door's or window's width (minGap..maxGap pixels), where no other wall meets the line (that would be a corner or a T, not
// an opening). What is in the gap says which it is: a swing arc beside it (dark pixels a quarter circle out from one jamb) is a door; thin
// lines across the gap, along the wall (thinner than a wall, so not traced as one), are a window; an empty gap is an opening with no door
// drawn, called a door. The two segments are joined into one wall across the gap. Pixel coordinates; the caller maps them to the plan. A
// guess to check against the picture, like the walls: the openings come in flagged as not measured.
export function findOpenings(segments, { gray, width, height, threshold }, { minGap = 20, maxGap = 120 } = {}) {
  const isDark = (x, y) => {
    const xi = Math.round(x),
      yi = Math.round(y);
    return xi >= 0 && yi >= 0 && xi < width && yi < height && gray[yi * width + xi] <= threshold;
  };
  // a thin line drawn a pixel or two off where it is looked for still counts
  const darkNear = (x, y, r) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (isDark(x + dx, y + dy)) return true;
    return false;
  };
  // the share of sample points that are dark (within r pixels)
  const share = (pts, r = 0) => pts.filter((p) => darkNear(p.x, p.y, r)).length / Math.max(1, pts.length);
  const lines = segments.map((s) =>
    s.axis === 'h'
      ? { ...s, c: s.y0, a0: Math.min(s.x0, s.x1), a1: Math.max(s.x0, s.x1) }
      : { ...s, c: s.x0, a0: Math.min(s.y0, s.y1), a1: Math.max(s.y0, s.y1) },
  );
  const used = new Set(),
    leaves = new Set(), // door leaves drawn as a line from a jamb: door evidence, not walls
    openings = [],
    out = [];
  // a point along a line: axis 'h' runs along x at y = c
  const at = (axis, a, c) => (axis === 'h' ? { x: a, y: c } : { x: c, y: a });
  for (const axis of ['h', 'v']) {
    const same = lines.filter((l) => l.axis === axis).sort((p, q) => p.c - q.c || p.a0 - q.a0),
      cross = lines.filter((l) => l.axis !== axis);
    // chains of segments on one line, joined across opening-sized gaps
    for (let i = 0; i < same.length; i++) {
      if (used.has(same[i])) continue;
      const chain = { ...same[i], src: same[i] };
      used.add(same[i]);
      for (;;) {
        const next = same.find(
          (l) =>
            !used.has(l) &&
            Math.abs(l.c - chain.c) <= Math.max(3, (l.thickness + chain.thickness) / 4) &&
            l.a0 > chain.a1 &&
            l.a0 - chain.a1 >= minGap &&
            l.a0 - chain.a1 <= maxGap,
        );
        if (!next) break;
        const g0 = chain.a1,
          g1 = next.a0,
          w = g1 - g0,
          half = (chain.thickness + next.thickness) / 4 + 1;
        // a door leaf: a line from one jamb, starting at the wall, about as long as the gap is wide, ending in nothing
        const leaf = cross.find((x) => {
          const len = x.a1 - x.a0,
            fromWall = Math.abs(x.a0 - chain.c) <= half + 3 || Math.abs(x.a1 - chain.c) <= half + 3;
          return (Math.abs(x.c - g0) <= half + 3 || Math.abs(x.c - g1) <= half + 3) && fromWall && len >= 0.6 * w && len <= 1.3 * w;
        });
        // another wall meeting the line inside the gap: a corner or a T, not an opening
        if (cross.some((x) => x !== leaf && x.c > g0 - 2 && x.c < g1 + 2 && x.a0 <= chain.c + x.thickness && x.a1 >= chain.c - x.thickness)) break;
        if (leaf) leaves.add(leaf);
        // a window: thin lines along the wall inside the gap (sampled on the centre line and either face, away from the jambs)
        const inner = [],
          steps = Math.max(6, Math.round(w / 3));
        for (let k = 1; k < steps; k++) {
          const a = g0 + ((g1 - g0) * k) / steps;
          for (const off of [-half, 0, half]) inner.push(at(axis, a, chain.c + off));
        }
        const lined = share(inner) >= 0.3;
        // a door: a quarter circle of the gap's width swung from either jamb, to either side of the wall
        let arc = 0;
        for (const [pivot, dirA] of [
          [g0, 1],
          [g1, -1],
        ])
          for (const side of [-1, 1]) {
            const pts = [];
            for (let k = 2; k <= 16; k++) {
              const t = ((k / 18) * Math.PI) / 2;
              pts.push(at(axis, pivot + dirA * w * Math.cos(t), chain.c + side * (half + w * Math.sin(t))));
            }
            arc = Math.max(arc, share(pts, 2));
          }
        const swing = arc >= 0.4 || !!leaf,
          kind = swing ? 'door' : lined ? 'window' : 'door';
        openings.push({ axis, c: chain.c, a0: g0, a1: g1, width: w, kind, swing, thickness: Math.max(chain.thickness, next.thickness) });
        chain.a1 = next.a1;
        chain.thickness = Math.max(chain.thickness, next.thickness);
        used.add(next);
      }
      out.push(chain);
    }
  }
  const segs = out
    .filter((l) => !leaves.has(l.src))
    .map((l) =>
      l.axis === 'h'
        ? { x0: l.a0, y0: l.c, x1: l.a1, y1: l.c, thickness: l.thickness, axis: 'h' }
        : { x0: l.c, y0: l.a0, x1: l.c, y1: l.a1, thickness: l.thickness, axis: 'v' },
    );
  return {
    segments: segs,
    openings: openings.map((o) => ({ ...o, mid: at(o.axis, (o.a0 + o.a1) / 2, o.c), ends: [at(o.axis, o.a0, o.c), at(o.axis, o.a1, o.c)] })),
  };
}
