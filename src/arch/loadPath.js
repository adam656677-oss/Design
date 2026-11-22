// @ts-check
// Load tracing to the foundation: follows bearing walls and posts (point loads) from the top level down. A wall bears if it is an outside
// wall, if it is marked bearing, or if it carries a bearing wall or post from the level above; so the load path builds itself as it goes
// down. On each level it finds, for each bearing wall, the lengths with no wall under them on the level below (they need a beam or a wall),
// the lengths that sit over a door or window below (the header there carries the wall above), and for each post whether a post or a wall
// is under it, and whether it lands on a header. On the lowest level, bearing walls and posts need a footing: an outside wall has one
// when the foundation is on, an inside bearing wall needs the interior footings, and a post needs a pad unless a footing is under it.
// THIS TRACES WHERE LOADS GO, IT DOES NOT SIZE ANYTHING: the beams, headers, posts and footings it points to need sizing by the span
// tables or an engineer. A wall counts as under another when it runs within 3 degrees of parallel and its line is within half their
// thicknesses plus 3 in. Plan feet. Pure.
import { exteriorSides } from './wallTypes.js';

const r2 = (x) => Math.round(x * 100) / 100;
const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
export const GAP_MIN = 0.5; // ft: shorter unsupported lengths are ignored
const PARALLEL = Math.sin((3 * Math.PI) / 180);

export function normalizePost(raw = {}) {
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Post').slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    x: num(raw.x, 0, -1e5, 1e5),
    y: num(raw.y, 0, -1e5, 1e5),
    size: String(raw.size ?? '4x4').slice(0, 20),
    load: num(raw.load, 0, 0, 1e6), // lb, 0 when not known
  };
}
export const planPost = (input) => ({ post: normalizePost(input), problems: [], notes: [], ok: true });

const axis = (w) => {
  const dx = w.end.x - w.start.x,
    dy = w.end.y - w.start.y,
    L = Math.hypot(dx, dy);
  return { L, ux: dx / (L || 1), uy: dy / (L || 1) };
};
// along-wall position of a point and its distance off the wall's line
const local = (w, p) => {
  const { ux, uy } = axis(w),
    rx = p.x - w.start.x,
    ry = p.y - w.start.y;
  return { t: rx * ux + ry * uy, off: Math.abs(-rx * uy + ry * ux) };
};
const union = (iv) => {
  const s = [...iv].sort((a, b) => a[0] - b[0]),
    out = [];
  for (const [a, b] of s) {
    if (out.length && a <= out[out.length - 1][1] + 1e-6) out[out.length - 1][1] = Math.max(out[out.length - 1][1], b);
    else out.push([a, b]);
  }
  return out;
};
const gaps = (cover, L) => {
  const out = [];
  let at = 0;
  for (const [a, b] of union(cover)) {
    if (a > at + GAP_MIN) out.push([at, a]);
    at = Math.max(at, b);
  }
  if (L > at + GAP_MIN) out.push([at, L]);
  return out;
};
export const describeWall = (w, levelName) => {
  const { L } = axis(w);
  return `the ${r2(L)} ft wall at ${r2((w.start.x + w.end.x) / 2)}, ${r2((w.start.y + w.end.y) / 2)}${levelName ? ` on ${levelName}` : ''}`;
};

/**
 * @param {{ walls: any[], openings?: any[], rooms?: any[], stack: {id:string,name?:string}[], bearing?: Record<string, boolean>,
 *   posts?: {post: ReturnType<typeof normalizePost>}[], foundation?: any }} input
 */
export function traceLoads({ walls, openings = [], rooms = [], stack, bearing = {}, posts = [], foundation = null }) {
  const problems = [],
    notes = [],
    rows = [],
    gapsOut = [],
    headers = [];
  if (!stack.length || !walls.length) return { rows, gaps: gapsOut, headers, bearing: {}, problems, notes };
  const lv = (w) => w.level ?? stack[0].id,
    nameOf = (id) => stack.find((l) => l.id === id)?.name ?? 'a level',
    byLevel = new Map(stack.map((l) => [l.id, walls.filter((w) => lv(w) === l.id && axis(w).L > 1e-6)])),
    outside = exteriorSides(walls, rooms);
  const bears = new Map(stack.map((l) => [l.id, new Set()]));
  for (const w of walls) if (outside.get(w.id) || bearing[w.id]) bears.get(lv(w))?.add(w.id);
  const P = posts.map((p) => p.post),
    postLevel = (p) => p.levelId || stack[0].id;

  // top down: each bearing wall and post finds what is under it, and what is under it becomes bearing
  for (let i = stack.length - 1; i >= 1; i--) {
    const here = stack[i].id,
      below = stack[i - 1].id,
      under = byLevel.get(below) ?? [];
    for (const w of byLevel.get(here) ?? []) {
      if (!bears.get(here).has(w.id)) continue;
      const { L, ux, uy } = axis(w),
        cover = [];
      for (const b of under) {
        const ab = axis(b);
        if (Math.abs(ux * ab.uy - uy * ab.ux) > PARALLEL) continue;
        const s0 = local(w, b.start),
          s1 = local(w, b.end);
        if (Math.max(s0.off, s1.off) > ((w.thickness ?? 0.4) + (b.thickness ?? 0.4)) / 2 + 0.25) continue;
        const a = Math.max(0, Math.min(s0.t, s1.t)),
          c = Math.min(L, Math.max(s0.t, s1.t));
        if (c - a < 0.1) continue;
        cover.push([a, c]);
        bears.get(below).add(b.id);
        // openings in the wall below that this wall sits over: their headers carry it
        for (const o of openings.filter((x) => x.wallId === b.id)) {
          const bL = axis(b).L,
            dir = s1.t >= s0.t ? 1 : -1,
            o0 = s0.t + dir * o.offset,
            o1 = s0.t + dir * (o.offset + o.width),
            lo = Math.max(a, Math.min(o0, o1)),
            hi = Math.min(c, Math.max(o0, o1));
          if (hi - lo > 0.1 && o.offset + o.width <= bL + 1e-6)
            headers.push({ openingId: o.id, wallId: b.id, levelId: below, width: r2(o.width), carries: `${describeWall(w, nameOf(here))}` });
        }
      }
      const gs = gaps(cover, L);
      for (const [a, b] of gs) {
        gapsOut.push({
          levelId: here,
          wallId: w.id,
          a: { x: w.start.x + ux * a, y: w.start.y + uy * a },
          b: { x: w.start.x + ux * b, y: w.start.y + uy * b },
          length: r2(b - a),
        });
        problems.push(`${r2(b - a)} ft of ${describeWall(w, nameOf(here))} has no wall under it on ${nameOf(below)}: it needs a beam or a wall below`);
      }
      rows.push({
        kind: 'wall',
        id: w.id,
        levelId: here,
        name: describeWall(w, nameOf(here)),
        on: gs.length ? (cover.length ? 'walls below, with gaps' : 'nothing') : 'walls below',
        gaps: gs.length,
      });
    }
    for (const p of P.filter((x) => postLevel(x) === here)) {
      const postUnder = P.find((q) => postLevel(q) === below && Math.hypot(q.x - p.x, q.y - p.y) <= 0.5);
      let on = postUnder ? `${postUnder.name} below` : null;
      if (!on)
        for (const b of under) {
          const s = local(b, p),
            { L } = axis(b);
          if (s.t < -0.25 || s.t > L + 0.25 || s.off > (b.thickness ?? 0.4) / 2 + 0.25) continue;
          bears.get(below).add(b.id);
          on = 'a wall below';
          const o = openings.find((x) => x.wallId === b.id && s.t >= x.offset - 1e-6 && s.t <= x.offset + x.width + 1e-6);
          if (o) {
            on = 'a header below';
            headers.push({ openingId: o.id, wallId: b.id, levelId: below, width: r2(o.width), carries: `${p.name} on ${nameOf(here)}` });
            problems.push(
              `${p.name} on ${nameOf(here)} lands on the header of a ${r2(o.width)} ft opening on ${nameOf(below)}: size the header for the point load, or move the post`,
            );
          }
          break;
        }
      if (!on) problems.push(`${p.name} on ${nameOf(here)} has nothing under it on ${nameOf(below)}: add a post or a wall under it`);
      rows.push({ kind: 'post', id: p.id, levelId: here, name: p.name, on: on ?? 'nothing', gaps: 0 });
    }
  }
  // the lowest level: footings
  const ground = stack[0].id,
    footed = new Set((foundation?.footings ?? []).map((f) => f.id));
  for (const w of byLevel.get(ground) ?? []) {
    if (!bears.get(ground).has(w.id)) continue;
    const ext = !!outside.get(w.id);
    let on;
    if (!foundation) on = 'the foundation (not set up)';
    else if (footed.has(w.id)) on = 'a footing';
    else {
      on = 'nothing';
      problems.push(
        `${describeWall(w, nameOf(ground))} carries load but has no footing under it${ext ? '' : ': turn on footings under inside walls, or put a thickened slab or footing under it'}`,
      );
    }
    rows.push({ kind: 'wall', id: w.id, levelId: ground, name: describeWall(w, nameOf(ground)), on, gaps: 0 });
  }
  for (const p of P.filter((x) => postLevel(x) === ground)) {
    const onFooting = (foundation?.footings ?? []).some((f) => {
      const dx = f.b.x - f.a.x,
        dy = f.b.y - f.a.y,
        L2 = dx * dx + dy * dy,
        t = L2 ? Math.max(0, Math.min(1, ((p.x - f.a.x) * dx + (p.y - f.a.y) * dy) / L2)) : 0;
      return Math.hypot(p.x - f.a.x - t * dx, p.y - f.a.y - t * dy) <= 0.75;
    });
    if (!onFooting) notes.push(`${p.name} on ${nameOf(ground)}: put a pad footing under it, sized for its load${p.load ? ` (${p.load} lb)` : ''}`);
    rows.push({ kind: 'post', id: p.id, levelId: ground, name: p.name, on: onFooting ? 'a footing' : 'a pad footing (to add)', gaps: 0 });
  }
  if (!foundation && rows.some((r) => r.levelId === ground)) notes.push('Turn the foundation on to check the footings under the bearing walls');
  for (const h of headers.filter((x, i, a) => a.findIndex((y) => y.openingId === x.openingId) === i))
    notes.push(`The header over the ${h.width} ft opening on ${nameOf(h.levelId)} carries ${h.carries}: size it for that load`);
  return {
    rows,
    gaps: gapsOut,
    headers,
    bearing: Object.fromEntries([...bears].map(([k, s]) => [k, [...s]])),
    problems,
    notes,
  };
}
