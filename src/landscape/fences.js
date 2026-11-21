// @ts-check
// Fences, gates and freestanding landscape walls along a plan run. With a survey and a building pad the fence reads the ground at every
// post: a racked fence keeps its top parallel to the ground, a stepped fence keeps each panel level and steps at the posts (leaving a gap
// under the low end). Gates sit in the run at a distance from its start.
// POST SPACING, POST DEPTH, BOARD AND PICKET SIZES, BLOCK SIZES, CONCRETE AND THE HEIGHT AND GAP GUIDES ARE STARTING VALUES TO CONFIRM
// with the supplier and the local code: many places need a permit for a fence over 6 ft or a wall over 3 to 4 ft, and limit front-yard heights.
// Plan feet; heights in feet; sizes in inches. Pure.

// spacing: post spacing (ft); infill: what fills a bay
export const FENCE_STYLES = {
  privacy: { label: 'Wood privacy', spacing: 8, height: 6, infill: 'boards', board: 5.5, gap: 0 },
  picket: { label: 'Wood picket', spacing: 8, height: 4, infill: 'boards', board: 3.5, gap: 2.5 },
  splitRail: { label: 'Split rail', spacing: 10, height: 3.5, infill: 'rails', board: 0, gap: 0 },
  chainLink: { label: 'Chain link', spacing: 10, height: 4, infill: 'fabric', board: 0, gap: 0 },
  vinyl: { label: 'Vinyl panel', spacing: 8, height: 6, infill: 'panels', board: 0, gap: 0 },
  metal: { label: 'Ornamental metal', spacing: 8, height: 4, infill: 'panels', board: 0, gap: 0 },
  wall: { label: 'Landscape wall (block)', spacing: 0, height: 3, infill: 'block', board: 0, gap: 0 },
  stoneWall: { label: 'Landscape wall (stone)', spacing: 0, height: 2.5, infill: 'stone', board: 0, gap: 0 },
};
// segmental wall block, face 16 x 6 in, 12 in deep (a starting value: makers differ); dry-laid stone, tons per face sq ft at 12 in thick
export const BLOCK = { w: 16, h: 6, d: 12 };
export const STONE_TONS_PER_SQFT = 0.075;

const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const pt = (p) => ({ x: num(p?.x, 0, -1e5, 1e5), y: num(p?.y, 0, -1e5, 1e5) });
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;

export const isWall = (style) => style === 'wall' || style === 'stoneWall';

export function normalizeFence(raw = {}) {
  const style = FENCE_STYLES[raw.style] ? raw.style : 'privacy',
    S = FENCE_STYLES[style];
  const pts = Array.isArray(raw.points) ? raw.points.map(pt) : [];
  const gates = (Array.isArray(raw.gates) ? raw.gates : []).slice(0, 20).map((g) => ({
    at: num(g?.at, 0, 0, 1e5), // ft from the start of the run to the gate's near side
    width: num(g?.width, 4, 2, 24),
    double: !!g?.double,
  }));
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? S.label).slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    style,
    height: num(raw.height, S.height, 1, 12),
    spacing: num(raw.spacing, S.spacing || 8, 4, 12),
    follow: raw.follow === 'step' ? 'step' : 'rack',
    gates: isWall(style) ? [] : gates,
    price: num(raw.price, 0, 0, 1e5), // per ft of run
    gatePrice: num(raw.gatePrice, 0, 0, 1e5),
    points: pts.length >= 2 ? pts : [pt({ x: 0, y: 0 }), pt({ x: 24, y: 0 })],
  };
}

/** a point and the direction at a distance along an open run */
export function along(P, s) {
  let acc = 0;
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[i],
      b = P[i + 1],
      l = Math.hypot(b.x - a.x, b.y - a.y);
    if (s <= acc + l + 1e-9 || i === P.length - 2) {
      const t = l ? Math.max(0, Math.min(1, (s - acc) / l)) : 0;
      return { x: r3(a.x + (b.x - a.x) * t), y: r3(a.y + (b.y - a.y) * t), seg: i };
    }
    acc += l;
  }
  return { x: P[0].x, y: P[0].y, seg: 0 };
}

/**
 * Lay out the run: posts at the ends, the corners, each side of a gate, and between at no more than the post spacing.
 * @param {any} input
 * @param {{ grade?: ((x: number, y: number) => number | null) | null }} [opts]
 */
export function planFence(input, { grade = null } = {}) {
  const f = normalizeFence(input),
    S = FENCE_STYLES[f.style],
    wall = isWall(f.style),
    P = f.points,
    problems = [],
    notes = [],
    rows = [];
  const segLen = P.slice(1).map((q, i) => Math.hypot(q.x - P[i].x, q.y - P[i].y)),
    L = segLen.reduce((a, b) => a + b, 0);
  // break points along the run: corners and gate sides
  const corners = [0];
  for (const l of segLen) corners.push(corners.at(-1) + l);
  const gates = f.gates
    .map((g) => ({ ...g, a: Math.min(g.at, L), b: Math.min(g.at + g.width, L) }))
    .filter((g) => g.b - g.a > 0.5)
    .sort((x, y) => x.a - y.a);
  for (let i = 1; i < gates.length; i++) if (gates[i].a < gates[i - 1].b) problems.push(`Gates ${i} and ${i + 1} overlap`);
  for (const g of gates)
    if (corners.some((c) => c > g.a + 1e-6 && c < g.b - 1e-6)) problems.push(`The gate at ${r2(g.a)} ft goes round a corner; move it onto a straight part`);
  const breaks = [...new Set([...corners, ...gates.flatMap((g) => [g.a, g.b])].map(r3))].sort((a, b) => a - b);
  // posts: every break, then fill each fence stretch (not a gate opening) at no more than the spacing
  const stations = [];
  for (let i = 0; i < breaks.length; i++) {
    stations.push(breaks[i]);
    if (i + 1 < breaks.length && !wall) {
      const a = breaks[i],
        b = breaks[i + 1],
        isGate = gates.some((g) => Math.abs(g.a - a) < 1e-6 && Math.abs(g.b - b) < 1e-6);
      if (!isGate) {
        const n = Math.ceil((b - a) / f.spacing - 1e-9);
        for (let k = 1; k < n; k++) stations.push(r3(a + ((b - a) * k) / n));
      }
    }
  }
  stations.sort((a, b) => a - b);
  const ground = (q) => {
    const z = grade ? grade(q.x, q.y) : null;
    return z === null || z === undefined ? 0 : z;
  };
  const posts = stations.map((s) => {
    const q = along(P, s);
    return { s, x: q.x, y: q.y, ground: r3(ground(q)) };
  });
  // bays between posts, with their tops: racked follows the ground, stepped keeps the panel level above the higher post
  const bays = [];
  let maxGap = 0;
  for (let i = 0; i + 1 < posts.length; i++) {
    const a = posts[i],
      b = posts[i + 1],
      gate = gates.find((g) => a.s >= g.a - 1e-6 && b.s <= g.b + 1e-6) ?? null;
    let bottomA = a.ground,
      bottomB = b.ground;
    if (f.follow === 'step' && !wall) {
      const hi = Math.max(a.ground, b.ground);
      bottomA = hi;
      bottomB = hi;
      maxGap = Math.max(maxGap, Math.abs(a.ground - b.ground));
    }
    bays.push({
      a: i,
      b: i + 1,
      length: r2(b.s - a.s),
      gate: !!gate,
      bottomA: r3(bottomA),
      bottomB: r3(bottomB),
      topA: r3(bottomA + f.height),
      topB: r3(bottomB + f.height),
    });
  }
  const fenceLen = L - gates.reduce((a, g) => a + (g.b - g.a), 0);
  const out = { fence: f, length: r2(L), fenceLength: r2(fenceLen), posts, bays, gates, rows, problems, notes, cost: 0, wall };
  const grades = posts.map((p) => p.ground),
    rise = grades.length ? Math.max(...grades) - Math.min(...grades) : 0;
  out.rise = r2(rise);
  if (wall) {
    const courses = Math.ceil(Math.round(((f.height * 12) / BLOCK.h) * 1e6) / 1e6),
      face = L * f.height;
    if (f.style === 'wall') {
      rows.push({
        item: `Wall block ${BLOCK.w} x ${BLOCK.h} in face`,
        qty: Math.ceil(Math.round(((L * 12) / BLOCK.w) * courses * 1.05 * 1e6) / 1e6),
        unit: 'each',
      });
      rows.push({ item: 'Cap block', qty: r2(L), unit: 'ft' });
      rows.push({ item: 'Gravel levelling pad, 6 in x 24 in', qty: r2((L * 0.5 * 2) / 27), unit: 'cu yd' });
      out.courses = courses;
    } else rows.push({ item: 'Wall stone', qty: r2(face * STONE_TONS_PER_SQFT), unit: 'tons' });
    rows.push({ item: 'Wall face', qty: r2(face), unit: 'sq ft' });
    if (f.height > 3) notes.push(`${f.name} is ${f.height} ft high; walls over about 3 ft usually need a permit and a design (a starting value to confirm)`);
    if (rise > 0.5) notes.push(`${f.name}: the ground falls ${r2(rise)} ft along the wall; step the base so it stays level and buried`);
  } else {
    const nPosts = posts.length,
      depth = Math.max(2, f.height / 3 + 0.5); // ft: a third of the height plus 6 in, at least 2 ft (starting value)
    rows.push({ item: `Posts, ${r2(f.height + depth)} ft long`, qty: nPosts, unit: 'each' });
    // concrete for a 10 in hole round a 3.5 in post
    const perPost = Math.PI * (5 / 12) ** 2 * depth - (3.5 / 12) ** 2 * depth;
    rows.push({ item: 'Post concrete', qty: r2((nPosts * perPost) / 27), unit: 'cu yd' });
    const railsPer = S.infill === 'rails' ? (f.height > 3.5 ? 3 : 2) : f.height > 5 ? 3 : 2;
    const fenceBays = bays.filter((b) => !b.gate);
    if (S.infill === 'boards' || S.infill === 'rails')
      rows.push({ item: 'Rails', qty: r2(fenceBays.reduce((a, b) => a + b.length, 0) * railsPer), unit: 'ft' });
    if (S.infill === 'boards')
      rows.push({
        item: `Boards ${S.board} in wide, ${f.height} ft`,
        qty: Math.ceil(Math.round(((fenceLen * 12) / (S.board + S.gap)) * 1.05 * 1e6) / 1e6),
        unit: 'each',
      });
    if (S.infill === 'fabric') {
      rows.push({ item: `Chain-link fabric, ${f.height} ft`, qty: r2(fenceLen), unit: 'ft' });
      rows.push({ item: 'Top rail', qty: r2(fenceLen), unit: 'ft' });
    }
    if (S.infill === 'panels') rows.push({ item: `${S.label} panels`, qty: fenceBays.length, unit: 'each' });
    if (gates.length) rows.push({ item: 'Gates', qty: gates.length, unit: 'each' });
    if (f.height > 6) notes.push(`${f.name} is ${f.height} ft high; fences over 6 ft usually need a permit (a starting value to confirm)`);
    for (const g of gates) if (g.width < 3) notes.push(`${f.name}: the gate at ${r2(g.a)} ft is ${g.width} ft wide; a mower or wheelbarrow needs about 3 ft`);
    if (f.follow === 'step' && maxGap * 12 > 4)
      notes.push(`${f.name} steps up to ${Math.round(maxGap * 12)} in between posts; the gap under the low end of a panel can let pets through`);
    if (f.follow === 'rack' && ['vinyl', 'metal'].includes(f.style)) {
      for (const b of bays) {
        const slope = b.length ? Math.abs(b.bottomB - b.bottomA) / b.length : 0;
        if (slope > 0.25) {
          notes.push(`${f.name}: a bay slopes ${Math.round(slope * 100)} %; ready-made panels rack only so far, so check the maker's limit or step the fence`);
          break;
        }
      }
    }
    out.postDepth = r2(depth);
  }
  out.cost = r2(fenceLen * f.price + gates.length * f.gatePrice);
  if (out.cost) rows.push({ item: 'Cost', qty: out.cost, unit: '$' });
  // the elevation along the run: the ground and the top at each post, for a profile drawing
  out.profile = posts.map((p, i) => ({ s: p.s, ground: p.ground, top: r3(i ? bays[i - 1].topB : (bays[0]?.topA ?? p.ground + f.height)) }));
  out.ok = problems.length === 0;
  return out;
}

/** an SVG elevation of the run: the ground line, the posts and the top, with a vertical exaggeration if the run is long and flat */
export function fenceProfileSvg(fp, { width = 420, height = 140 } = {}) {
  const pr = fp.profile;
  if (!pr.length) return '';
  const L = fp.length || 1,
    zs = [...pr.map((p) => p.ground), ...fp.bays.flatMap((b) => [b.topA, b.topB])],
    z0 = Math.min(...zs),
    z1 = Math.max(...zs),
    kx = (width - 20) / L,
    kz = Math.min(kx * 4, (height - 20) / Math.max(1, z1 - z0)),
    X = (s) => (10 + s * kx).toFixed(1),
    Z = (z) => (height - 10 - (z - z0) * kz).toFixed(1);
  const groundLine = pr.map((p, i) => `${i ? 'L' : 'M'}${X(p.s)} ${Z(p.ground)}`).join(' ');
  const posts = fp.wall
    ? ''
    : pr
        .map(
          (p, i) =>
            `<line class="fp-post" x1="${X(p.s)}" y1="${Z(p.ground)}" x2="${X(p.s)}" y2="${Z(Math.max(i ? fp.bays[i - 1].topB : -Infinity, fp.bays[i]?.topA ?? -Infinity))}"/>`,
        )
        .join('');
  const tops = fp.bays
    .map((b) => {
      const a = pr[b.a],
        c = pr[b.b];
      return b.gate
        ? `<path class="fp-gate" d="M${X(a.s)} ${Z(b.bottomA)} L${X(c.s)} ${Z(b.topB)} M${X(a.s)} ${Z(b.topA)} L${X(c.s)} ${Z(b.bottomB)}"/>`
        : `<polygon class="fp-bay" points="${X(a.s)},${Z(b.bottomA)} ${X(c.s)},${Z(b.bottomB)} ${X(c.s)},${Z(b.topB)} ${X(a.s)},${Z(b.topA)}"/>`;
    })
    .join('');
  return `<svg class="fence-profile" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${tops}${posts}<path class="fp-ground" d="${groundLine}"/></svg>`;
}
