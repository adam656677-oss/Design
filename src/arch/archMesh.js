// @ts-check
// 3D meshes for stairs, roofs, floor framing and terrain, in the same node shape the project export and the viewport use: { name, mesh: { positions, indices }, color, extras }.
// Inches, plan x and y, z up (the viewport turns that into its own axes). Pure; no three.js here.
import { stairBoxes } from './stairs.js';
import { LUMBER } from './joists.js';
import { feetToInches, inchesToFeet } from '../core/scale.js';
import { levelOf, stackLevels } from './levels.js';
import { STUD_SIZES } from './wallFraming.js';
import { buildSlabMesh } from '../export/slabMesh.js';
import { FINISHES } from '../furniture/furniture.js';
import { PLAY_FINISHES, SURFACES } from '../playground/playground.js';

const box = (x0, y0, z0, x1, y1, z1) => ({
  positions: [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1],
  indices: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
});
function merge(meshes) {
  const positions = [],
    indices = [];
  for (const m of meshes) {
    const base = positions.length / 3;
    positions.push(...m.positions);
    for (const i of m.indices) indices.push(i + base);
  }
  return { positions, indices };
}
const fan = (pts) => {
  const indices = [];
  for (let i = 1; i < pts.length - 1; i++) indices.push(0, i, i + 1);
  return { positions: pts.flatMap((p) => [p.x, p.y, p.z]), indices };
};
// a wall under a roof line that may bend (a gable beside a valley): vertical strips from the flat base up to each stretch of the line
const gableWall = (g, toIn) => {
  if (!g.top || g.top.length < 2) return fan(g.poly3.map(toIn));
  const top = g.top.map(toIn),
    base = toIn({ x: 0, y: 0, z: g.base ?? 0 }).z,
    parts = [];
  for (let i = 0; i + 1 < top.length; i++) {
    const a = top[i],
      b = top[i + 1];
    parts.push({ positions: [a.x, a.y, base, b.x, b.y, base, b.x, b.y, b.z, a.x, a.y, a.z], indices: [0, 1, 2, 0, 2, 3] });
  }
  return merge(parts);
};
// a box whose plan outline is four points (inches), standing between two heights
const prism = (q, z0, z1) => ({
  positions: [...q.flatMap((p) => [p.x, p.y, z0]), ...q.flatMap((p) => [p.x, p.y, z1])],
  indices: box(0, 0, 0, 1, 1, 1).indices,
});
const twoSided = (poly3) => {
  const a = fan(poly3),
    b = fan([...poly3].reverse());
  return merge([a, b]);
};
const slab = (poly3, thickness) => {
  // a roof face with a little thickness, so it shows from below too
  const top = fan(poly3),
    bottom = fan(poly3.map((p) => ({ ...p, z: p.z - thickness })));
  return merge([top, { positions: bottom.positions, indices: [...bottom.indices].reverse() }]);
};

export function buildArchNodes(arch, { ceilingHeightFt = 8, levels = [], explode = 0 } = {}) {
  const nodes = [],
    IN = feetToInches(1);
  if (!arch) return nodes;
  const lvl = (id) => (levels.length > 1 && id ? levelOf(levels, id) : null),
    elev = (id) => lvl(id)?.elevation ?? 0; // feet

  for (const p of arch.roofs ?? []) {
    if (!p.faces?.length) continue;
    const up = elev(p.roof.levelId),
      toIn = (q) => ({ x: q.x * IN, y: q.y * IN, z: (q.z + up) * IN });
    nodes.push({
      name: `Roof ${p.roof.name}`,
      mesh: merge(p.faces.map((f) => slab(f.poly3.map(toIn), 2))),
      color: [0.55, 0.3, 0.2, 1],
      extras: { kind: 'roof', id: p.roof.id },
    });
    const gables = p.gables.filter((g) => g.poly3.length >= 3);
    if (gables.length)
      nodes.push({
        name: `Gable ends ${p.roof.name}`,
        mesh: merge(gables.map((g) => gableWall(g, toIn))),
        color: [0.9, 0.88, 0.8, 1],
        extras: { kind: 'gable', id: p.roof.id },
      });
  }

  // railings: posts, balusters and a top rail that follows the slope of a stair
  for (const rp of arch.railings ?? []) {
    if (!rp.runs?.length) continue;
    const rl = rp.railing,
      up = elev(rl.levelId) * IN,
      [cr, cg, cb] = FINISHES[rl.finish] ?? [0.95, 0.95, 0.93];
    const vbox = (x, y, z0, z1, wi) =>
      prism(
        [
          { x: x * IN - wi / 2, y: y * IN - wi / 2 },
          { x: x * IN + wi / 2, y: y * IN - wi / 2 },
          { x: x * IN + wi / 2, y: y * IN + wi / 2 },
          { x: x * IN - wi / 2, y: y * IN + wi / 2 },
        ],
        z0 * IN + up,
        z1 * IN + up,
      );
    const slanted = (a, b, wi, hi) => {
      const dx = (b.x - a.x) * IN,
        dy = (b.y - a.y) * IN,
        L = Math.hypot(dx, dy) || 1,
        nx = (-dy / L) * (wi / 2),
        ny = (dx / L) * (wi / 2),
        z = (q, o) => q.z * IN + up + o,
        P = (q, s, zo) => [q.x * IN + nx * s, q.y * IN + ny * s, z(q, zo)];
      const v = [P(a, -1, -hi), P(b, -1, -hi), P(b, 1, -hi), P(a, 1, -hi), P(a, -1, 0), P(b, -1, 0), P(b, 1, 0), P(a, 1, 0)];
      return { positions: v.flat(), indices: box(0, 0, 0, 1, 1, 1).indices };
    };
    const parts = [
      ...rp.posts.map((q) => vbox(q.x, q.y, q.z0, q.z1, 3.5)),
      ...rp.balusters.map((q) => vbox(q.x, q.y, q.z0, q.z1, 1.25)),
      ...rp.runs.map((run) => slanted(run.a, run.b, 2.5, 1.5)),
      ...rp.runs.map((run) => slanted({ ...run.a, z: run.a.zb + 0.25 }, { ...run.b, z: run.b.zb + 0.25 }, 2, 1.5)),
    ];
    nodes.push({ name: `${rl.name}`, mesh: merge(parts), color: [cr, cg, cb, 1], extras: { kind: 'railing', id: rl.id } });
  }

  // the edge of a roof: fascia boards, soffit panels, gutters and downspouts
  for (const p of arch.roofs ?? []) {
    const tr = p.trim;
    if (!tr) continue;
    const up = elev(p.roof.levelId),
      Z = (z) => (z + up) * IN,
      nm = p.roof.name;
    const along = (a, b, out, from, to, h0, h1) => {
      const f = (q, o) => ({ x: (q.x + out.x * o) * IN, y: (q.y + out.y * o) * IN });
      return prism([f(a, from), f(b, from), f(b, to), f(a, to)], Z(h0), Z(h1));
    };
    if (tr.fascia.length)
      nodes.push({
        name: `Fascia ${nm}`,
        mesh: merge(tr.fascia.map((f) => along(f.a, f.b, f.outward, 0, inchesToFeet(1.5), f.bottom, f.top))),
        color: [0.95, 0.95, 0.93, 1],
        extras: { kind: 'fascia', id: p.roof.id },
      });
    if (tr.soffit.length)
      nodes.push({
        name: `Soffit ${nm}`,
        mesh: merge(
          tr.soffit.map((s) =>
            slab(
              s.poly.map((q) => ({ x: q.x * IN, y: q.y * IN, z: Z(q.z) })),
              0.375,
            ),
          ),
        ),
        color: [0.93, 0.92, 0.88, 1],
        extras: { kind: 'soffit', id: p.roof.id },
      });
    if (tr.gutters.length)
      nodes.push({
        name: `Gutters ${nm}`,
        mesh: merge(tr.gutters.map((g) => along(g.a, g.b, g.outward, -g.width / 2, g.width / 2, g.bottom, g.top))),
        color: [0.8, 0.82, 0.84, 1],
        extras: { kind: 'gutter', id: p.roof.id },
      });
    if (tr.downspouts.length)
      nodes.push({
        name: `Downspouts ${nm}`,
        mesh: merge(
          tr.downspouts.map((d) =>
            prism(
              [
                { x: d.x * IN - 1.5, y: d.y * IN - 1 },
                { x: d.x * IN + 1.5, y: d.y * IN - 1 },
                { x: d.x * IN + 1.5, y: d.y * IN + 1 },
                { x: d.x * IN - 1.5, y: d.y * IN + 1 },
              ],
              Z(d.bottom),
              Z(d.top),
            ),
          ),
        ),
        color: [0.8, 0.82, 0.84, 1],
        extras: { kind: 'downspout', id: p.roof.id },
      });
  }

  for (const dm of arch.dormers ?? []) {
    const g = dm.geometry;
    if (!g) continue;
    const up = elev(dm.levelId),
      toIn = (q) => ({ x: q.x * IN, y: q.y * IN, z: (q.z + up) * IN }),
      tw = (poly) => twoSided(poly.map(toIn));
    nodes.push({
      name: `Dormer ${dm.dormer.name} walls`,
      mesh: merge([tw(g.front), ...(g.gable ? [tw(g.gable)] : []), ...g.cheeks.map(tw)]),
      color: [0.9, 0.88, 0.8, 1],
      extras: { kind: 'dormer-wall', id: dm.dormer.id },
    });
    nodes.push({
      name: `Dormer ${dm.dormer.name} roof`,
      mesh: merge(g.roofs.map((q) => slab(q.map(toIn), 2))),
      color: [0.55, 0.3, 0.2, 1],
      extras: { kind: 'dormer-roof', id: dm.dormer.id },
    });
    const b = g.front[0],
      R = g.right,
      D = g.frontDir,
      w = g.window,
      at = (u, z) => ({ x: b.x + R.x * u + D.x * 0.03, y: b.y + R.y * u + D.y * 0.03, z: z + up });
    const gp = [at(w.u0, w.z0), at(w.u1, w.z0), at(w.u1, w.z1), at(w.u0, w.z1)].map((q) => ({ x: q.x * IN, y: q.y * IN, z: q.z * IN }));
    nodes.push({
      name: `Dormer ${dm.dormer.name} glass`,
      mesh: twoSided(gp),
      color: [0.66, 0.82, 0.92, 0.4],
      extras: { kind: 'dormer-glass', id: dm.dormer.id },
    });
  }

  for (const ch of arch.chimneys ?? []) {
    const g = ch.geometry;
    if (!g) continue;
    const up = elev(ch.levelId),
      P2 = (q) => ({ x: q.x * IN, y: q.y * IN }),
      quad = (arr) => arr.map(P2);
    nodes.push({
      name: `Chimney ${ch.chimney.name}`,
      mesh: merge([
        prism(quad(g.corners), (g.base + up) * IN, (g.top + up) * IN),
        prism(quad(g.cap), (g.top + up) * IN, (g.capTop + up) * IN),
        prism(quad(g.flue), (g.capTop + up) * IN, (g.flueTop + up) * IN),
      ]),
      color: [0.6, 0.3, 0.25, 1],
      extras: { kind: 'chimney', id: ch.chimney.id },
    });
  }
  for (const sk of arch.skylights ?? []) {
    const g = sk.geometry;
    if (!g) continue;
    const up = elev(sk.levelId),
      toIn = (q) => ({ x: q.x * IN, y: q.y * IN, z: (q.z + up) * IN });
    nodes.push({
      name: `Skylight ${sk.skylight.name} glass`,
      mesh: twoSided(g.glass.map(toIn)),
      color: [0.66, 0.82, 0.92, 0.45],
      extras: { kind: 'skylight', id: sk.skylight.id },
    });
    nodes.push({
      name: `Skylight ${sk.skylight.name} curb`,
      mesh: merge(
        g.base.map((b, i) => {
          const n2 = (i + 1) % 4;
          return twoSided([toIn(b), toIn(g.base[n2]), toIn(g.glass[n2]), toIn(g.glass[i])]);
        }),
      ),
      color: [0.85, 0.85, 0.82, 1],
      extras: { kind: 'skylight-curb', id: sk.skylight.id },
    });
  }

  for (const sp of arch.stairs ?? []) {
    const s = sp.stair,
      c = Math.cos((s.rotation * Math.PI) / 180),
      n = Math.sin((s.rotation * Math.PI) / 180),
      ox = s.x * IN,
      oy = s.y * IN,
      oz = elev(s.levelId) * IN;
    const to = (x, y) => ({ x: ox + x * c - y * n, y: oy + x * n + y * c });
    const parts = { tread: [], riser: [], landing: [] };
    for (const b of stairBoxes(s)) {
      // a box in local inches, rotated about the vertical axis: its four plan corners are carried over and the box rebuilt as a prism
      const q = [to(b.x0, b.y0), to(b.x1, b.y0), to(b.x1, b.y1), to(b.x0, b.y1)];
      const pos = [...q.flatMap((p) => [p.x, p.y, b.z0 + oz]), ...q.flatMap((p) => [p.x, p.y, b.z1 + oz])];
      parts[b.kind]?.push({ positions: pos, indices: box(0, 0, 0, 1, 1, 1).indices });
    }
    if (parts.tread.length || parts.landing.length)
      nodes.push({
        name: `Stair ${s.name} treads`,
        mesh: merge([...parts.tread, ...parts.landing]),
        color: [0.72, 0.55, 0.35, 1],
        extras: { kind: 'stair', id: s.id },
      });
    if (parts.riser.length)
      nodes.push({ name: `Stair ${s.name} risers`, mesh: merge(parts.riser), color: [0.85, 0.8, 0.7, 1], extras: { kind: 'stair-risers', id: s.id } });
  }

  for (const fp of arch.floors ?? []) {
    if (!fp.pieces?.length) continue;
    const L = LUMBER[fp.floor.size],
      depth = L.d,
      top = (fp.floor.mode === 'ceiling' ? feetToInches(lvl(fp.floor.levelId)?.height ?? ceilingHeightFt) : 0) + elev(fp.floor.levelId) * IN,
      meshes = [];
    for (const piece of fp.pieces) {
      const a = piece.from,
        b = piece.to,
        x0 = Math.min(a.x, b.x) * IN,
        x1 = Math.max(a.x, b.x) * IN,
        y0 = Math.min(a.y, b.y) * IN,
        y1 = Math.max(a.y, b.y) * IN,
        t = L.t / 2;
      const alongX = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
      meshes.push(box(alongX ? x0 : x0 - t, alongX ? y0 - t : y0, top - depth, alongX ? x1 : x1 + t, alongX ? y1 + t : y1, top));
    }
    nodes.push({ name: `Framing ${fp.floor.name}`, mesh: merge(meshes), color: [0.82, 0.68, 0.45, 1], extras: { kind: 'framing', id: fp.floor.id } });
  }

  // wall framing: every stud and plate, each as a box on its wall; lifted to the wall's level
  for (const wf of arch.wallFraming?.walls ?? []) {
    const w = wf.wall,
      L = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
    if (!L || !wf.pieces.length) continue;
    const d = { x: (w.end.x - w.start.x) / L, y: (w.end.y - w.start.y) / L },
      nn = { x: -d.y, y: d.x },
      up = elev(w.level) * IN,
      depth = (STUD_SIZES[wf.size]?.d ?? 3.5) / 2,
      meshes = [];
    for (const p of wf.pieces) {
      const at = (u, v) => ({ x: w.start.x * IN + d.x * u + nn.x * v, y: w.start.y * IN + d.y * u + nn.y * v });
      meshes.push(prism([at(p.u0, -depth), at(p.u1, -depth), at(p.u1, depth), at(p.u0, depth)], p.z0 + up, p.z1 + up));
    }
    nodes.push({ name: `Wall framing ${w.id}`, mesh: merge(meshes), color: [0.84, 0.7, 0.46, 1], extras: { kind: 'wallFraming', id: w.id } });
  }

  // decks and porches: decking, joists, beam, posts and railing as boxes, lifted to the level
  for (const dp of arch.decks ?? []) {
    if (!dp.rect || !dp.pieces?.length) continue;
    const d = dp.deck,
      jd = LUMBER[d.joistSize].d,
      bd = LUMBER[d.beamSize].d,
      jt = LUMBER[d.joistSize].t,
      surface = (elev(d.levelId) + d.top) * IN,
      deckTop = surface,
      joistTop = surface - d.boardThickness,
      beamTop = joistTop - jd,
      beamBottom = beamTop - bd;
    const r = dp.rect,
      wood = [],
      rail = [],
      bx = (x0, y0, z0, x1, y1, z1) => box(Math.min(x0, x1), Math.min(y0, y1), z0, Math.max(x0, x1), Math.max(y0, y1), z1);
    const member = (a, b, t2, z0, z1) =>
      bx(
        Math.min(a.x, b.x) * IN - (a.x === b.x ? t2 / 2 : 0),
        Math.min(a.y, b.y) * IN - (a.y === b.y ? t2 / 2 : 0),
        z0,
        Math.max(a.x, b.x) * IN + (a.x === b.x ? t2 / 2 : 0),
        Math.max(a.y, b.y) * IN + (a.y === b.y ? t2 / 2 : 0),
        z1,
      );
    for (const p of dp.pieces)
      wood.push(p.kind === 'beam' ? member(p.from, p.to, jt * 2, beamBottom, beamTop) : member(p.from, p.to, jt, joistTop - jd, joistTop));
    const ph = Math.max(0, d.groundDrop * IN - d.boardThickness - jd - bd);
    for (const q of dp.posts) wood.push(bx(q.x * IN - 2.75, q.y * IN - 2.75, beamBottom - ph, q.x * IN + 2.75, q.y * IN + 2.75, beamBottom));
    nodes.push({ name: `${d.name} framing`, mesh: merge(wood), color: [0.62, 0.45, 0.28, 1], extras: { kind: 'deck-framing', id: d.id } });
    nodes.push({
      name: `${d.name} decking`,
      mesh: bx(r.x0 * IN, r.y0 * IN, joistTop, r.x1 * IN, r.y1 * IN, deckTop),
      color: [0.72, 0.56, 0.38, 1],
      extras: { kind: 'deck', id: d.id },
    });
    for (const l of dp.railLines) {
      const len = l.length * IN,
        dx = (l.b.x - l.a.x) / l.length,
        dy = (l.b.y - l.a.y) / l.length,
        at = (s, w) => ({ x: l.a.x * IN + dx * s + -dy * w, y: l.a.y * IN + dy * s + dx * w }),
        h = d.railing.height,
        baseZ = deckTop;
      const post = (s) => {
        const c = at(s, 0);
        rail.push(bx(c.x - 1.75, c.y - 1.75, baseZ, c.x + 1.75, c.y + 1.75, baseZ + h));
      };
      const n = Math.max(1, Math.ceil(l.length / d.railing.postSpacing));
      for (let k = 0; k <= n; k++) post((len * k) / n);
      const a = at(0, 0),
        b = at(len, 0);
      rail.push(bx(a.x - 1, a.y - 1, baseZ + h, b.x + 1, b.y + 1, baseZ + h + 1.5), bx(a.x - 0.75, a.y - 0.75, baseZ + 3, b.x + 0.75, b.y + 0.75, baseZ + 4.5));
      const step = d.railing.balusterGap + 1.5;
      for (let s = step; s < len - 1; s += step) {
        const c = at(s, 0);
        rail.push(bx(c.x - 0.75, c.y - 0.75, baseZ + 4.5, c.x + 0.75, c.y + 0.75, baseZ + h));
      }
    }
    if (dp.stairs) {
      // treads and closed risers stepping down from the deck surface, and the landing pad on the ground
      const s = dp.stairs,
        r2_ = s.rect,
        st = [],
        horiz = s.side === 'south' || s.side === 'north',
        dirv = s.direction,
        groundZ = deckTop - feetToInches(d.groundDrop),
        tr = s.treadDepth,
        bx2 = (x0, y0, z0, x1, y1, z1) => box(Math.min(x0, x1), Math.min(y0, y1), z0, Math.max(x0, x1), Math.max(y0, y1), z1);
      const x0s = (horiz ? r2_.x0 : Math.min(r2_.x0, r2_.x1)) * IN,
        x1s = (horiz ? r2_.x1 : Math.max(r2_.x0, r2_.x1)) * IN,
        y0s = Math.min(r2_.y0, r2_.y1) * IN,
        y1s = Math.max(r2_.y0, r2_.y1) * IN;
      const edge = { south: r2_.y1, north: r2_.y0, west: r2_.x1, east: r2_.x0 }[s.side] * IN; // the deck edge, where the flight starts
      for (let k = 1; k <= s.treads; k++) {
        const near = edge + (dirv.x + dirv.y) * (k - 1) * tr,
          far = near + (dirv.x + dirv.y) * tr,
          top = deckTop - k * s.riser,
          a = Math.min(near, far),
          b = Math.max(near, far);
        st.push(horiz ? bx2(x0s, a, top - 1, x1s, b, top) : bx2(a, y0s, top - 1, b, y1s, top));
        st.push(
          horiz
            ? bx2(x0s, Math.min(near, near) - 0.5, top + s.riser - 0.5, x1s, near + 0.5, top)
            : bx2(near - 0.5, y0s, top + s.riser - 0.5, near + 0.5, y1s, top),
        );
      }
      const lr = s.landing;
      st.push(bx2(lr.x0 * IN, lr.y0 * IN, groundZ - 4, lr.x1 * IN, lr.y1 * IN, groundZ));
      nodes.push({ name: `${d.name} stairs`, mesh: merge(st), color: [0.72, 0.56, 0.38, 1], extras: { kind: 'deck-stairs', id: d.id } });
    }
    if (dp.columns?.length) {
      // porch columns and the header beam along each run
      const col = [],
        top = (d.columns.top + elev(d.levelId)) * IN;
      for (const c of dp.columns) {
        const h2 = c.size / 2;
        col.push(bx(c.x * IN - h2, c.y * IN - h2, deckTop, c.x * IN + h2, c.y * IN + h2, top));
      }
      for (const hd of dp.headers) {
        const a = hd.a,
          b = hd.b,
          L2 = Math.hypot(b.x - a.x, b.y - a.y) * IN,
          ux = ((b.x - a.x) * IN) / L2,
          uy = ((b.y - a.y) * IN) / L2,
          w2 = d.columns.size / 2,
          nx = -uy * w2,
          ny = ux * w2,
          inward = { x: hd.side === 'west' ? w2 : hd.side === 'east' ? -w2 : 0, y: hd.side === 'south' ? w2 : hd.side === 'north' ? -w2 : 0 };
        const P = (q, s) => ({ x: q.x * IN + inward.x + nx * s, y: q.y * IN + inward.y + ny * s });
        col.push(prism([P(a, -1), P(b, -1), P(b, 1), P(a, 1)], top - 9, top));
      }
      nodes.push({ name: `${d.name} columns`, mesh: merge(col), color: [0.95, 0.94, 0.9, 1], extras: { kind: 'deck-columns', id: d.id } });
    }
    if (rail.length) nodes.push({ name: `${d.name} railing`, mesh: merge(rail), color: [0.92, 0.9, 0.85, 1], extras: { kind: 'deck-railing', id: d.id } });
  }

  // furniture: every part a box in the piece's frame, turned about the piece's corner and lifted to its level; explode pushes the parts apart from the middle of the piece.
  // Each piece's meshes hang under one node whose origin is the middle of its footprint on the floor, turned like the piece, so a viewer such as Twinmotion can swap
  // in a model of its own at the right place and angle (its "replace" keeps the replaced object's origin and rotation).
  const furnNames = new Map();
  for (const fp of arch.furniture ?? []) {
    const pc = fp.piece,
      up = elev(pc.levelId) * IN,
      c = Math.cos((pc.rotation * Math.PI) / 180),
      s = Math.sin((pc.rotation * Math.PI) / 180),
      ox = pc.x * IN,
      oy = pc.y * IN,
      mid = { x: fp.bounds.w / 2, y: fp.bounds.d / 2, z: fp.bounds.h / 2 };
    const groups = new Map();
    if (pc.model3d) {
      // the maker's model, stretched to the piece's size (inches), turned about its corner and lifted to its level
      const m = pc.model3d,
        sx = fp.bounds.w / m.w,
        sy = fp.bounds.d / m.d,
        sz = fp.bounds.h / m.h,
        P = [];
      for (let i = 0; i < m.positions.length; i += 3) {
        const lx = m.positions[i] * sx,
          ly = m.positions[i + 1] * sy;
        P.push(ox + lx * c - ly * s, oy + lx * s + ly * c, up + m.positions[i + 2] * sz);
      }
      groups.set(pc.finish, [{ positions: P, indices: m.indices }]);
    }
    for (const q of fp.parts) {
      const cx = q.x + q.w / 2 - mid.x,
        cy = q.y + q.d / 2 - mid.y,
        cz = q.z + q.h / 2 - mid.z,
        dx = cx * explode,
        dy = cy * explode,
        dz = cz * explode * 0.6;
      const loc = [
        [q.x, q.y],
        [q.x + q.w, q.y],
        [q.x + q.w, q.y + q.d],
        [q.x, q.y + q.d],
      ].map(([lx, ly]) => ({ x: ox + (lx + dx) * c - (ly + dy) * s, y: oy + (lx + dx) * s + (ly + dy) * c }));
      const list = groups.get(q.finish) ?? [];
      list.push(prism(loc, up + q.z + dz, up + q.z + dz + q.h));
      groups.set(q.finish, list);
    }
    const nth = (furnNames.get(pc.name) ?? 0) + 1;
    furnNames.set(pc.name, nth);
    const bw = fp.bounds.w,
      bd = fp.bounds.d,
      parent = {
        key: `furniture:${pc.id}`,
        name: `${pc.name} ${nth}`,
        pivot: { x: ox + (bw / 2) * c - (bd / 2) * s, y: oy + (bw / 2) * s + (bd / 2) * c, z: up },
        yaw: pc.rotation,
        extras: { kind: 'furniture', id: pc.id, template: pc.template, widthIn: bw, depthIn: bd, heightIn: fp.bounds.h },
      };
    for (const [finish, list] of groups) {
      const [r, g, b] = FINISHES[finish] ?? [0.7, 0.55, 0.38];
      nodes.push({ name: `${pc.name} ${nth} (${finish})`, mesh: merge(list), color: [r, g, b, 1], extras: { kind: 'furniture', id: pc.id }, parent });
    }
  }

  // playground equipment: boxes in the piece's frame like furniture, one node per piece and colour under a parent at the middle of its footprint;
  // protective surfacing as a thin slab at the ground
  const playNames = new Map();
  for (const pp of arch.play ?? []) {
    const pc = pp.piece,
      up = elev(pc.levelId) * IN,
      c = Math.cos((pc.rotation * Math.PI) / 180),
      s = Math.sin((pc.rotation * Math.PI) / 180),
      ox = pc.x * IN,
      oy = pc.y * IN,
      groups = new Map();
    if (pc.model3d) {
      // the maker's model, stretched to the piece's size, turned about its corner and lifted to its level (inches)
      const m = pc.model3d,
        sx = (pc.w / m.w) * IN,
        sy = (pc.d / m.d) * IN,
        sz = (pc.height / m.h) * IN,
        P = [];
      for (let i = 0; i < m.positions.length; i += 3) {
        const lx = m.positions[i] * sx,
          ly = m.positions[i + 1] * sy;
        P.push(ox + lx * c - ly * s, oy + lx * s + ly * c, up + m.positions[i + 2] * sz);
      }
      groups.set('model', [{ positions: P, indices: m.indices }]);
    }
    for (const q of pp.parts) {
      const loc = [
        [q.x, q.y],
        [q.x + q.w, q.y],
        [q.x + q.w, q.y + q.d],
        [q.x, q.y + q.d],
      ].map(([lx, ly]) => ({ x: ox + lx * c - ly * s, y: oy + lx * s + ly * c }));
      const list = groups.get(q.finish) ?? [];
      list.push(prism(loc, up + q.z, up + q.z + q.h));
      groups.set(q.finish, list);
    }
    const nth = (playNames.get(pc.name) ?? 0) + 1;
    playNames.set(pc.name, nth);
    const bw = pc.w * IN,
      bd = pc.d * IN,
      parent = {
        key: `play:${pc.id}`,
        name: `${pc.name} ${nth}`,
        pivot: { x: ox + (bw / 2) * c - (bd / 2) * s, y: oy + (bw / 2) * s + (bd / 2) * c, z: up },
        yaw: pc.rotation,
        extras: { kind: 'play', id: pc.id, template: pc.template, model: pc.model, maker: pc.maker },
      };
    for (const [finish, list] of groups) {
      const [r, g, b] = PLAY_FINISHES[finish] ?? [0.2, 0.42, 0.25];
      nodes.push({ name: `${pc.name} ${nth} (${finish})`, mesh: merge(list), color: [r, g, b, 1], extras: { kind: 'play', id: pc.id }, parent });
    }
  }
  for (const sp of arch.surfacing ?? []) {
    const sf = sp.surfacing,
      up = elev(sf.levelId) * IN,
      loose = SURFACES[sf.material].loose;
    const col = {
      sand: [0.86, 0.78, 0.58],
      peaGravel: [0.7, 0.68, 0.62],
      woodMulch: [0.48, 0.33, 0.2],
      woodChips: [0.58, 0.42, 0.26],
      rubberMulch: [0.25, 0.25, 0.27],
    }[sf.material] ?? [0.2, 0.45, 0.6];
    nodes.push({
      name: `${sf.name} (${sf.material})`,
      mesh: prism(
        sf.points.map((q) => ({ x: q.x * IN, y: q.y * IN })),
        up - (loose ? 0 : 0),
        up + 1,
      ),
      color: [...col, 1],
      extras: { kind: 'surfacing', id: sf.id },
    });
  }

  // hardscape: areas as a slab just above the ground, stepping stones as pads, edging and curbs as strips along their run
  const HARD_COL = {
    concrete: [0.74, 0.73, 0.7],
    asphalt: [0.2, 0.2, 0.22],
    pavers: [0.62, 0.52, 0.45],
    brick: [0.6, 0.3, 0.22],
    flagstone: [0.55, 0.53, 0.47],
    gravel: [0.68, 0.66, 0.6],
    dg: [0.78, 0.66, 0.48],
  };
  const strip = (a, b, w) => {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      L = Math.hypot(dx, dy) || 1,
      nx = (-dy / L) * (w / 2),
      ny = (dx / L) * (w / 2);
    return [
      { x: a.x + nx, y: a.y + ny },
      { x: b.x + nx, y: b.y + ny },
      { x: b.x - nx, y: b.y - ny },
      { x: a.x - nx, y: a.y - ny },
    ];
  };
  for (const hp of arch.hardscape ?? []) {
    const h = hp.hardscape,
      up = elev(h.levelId) * IN,
      P = h.points.map((q) => ({ x: q.x * IN, y: q.y * IN })),
      parts = [];
    // an area follows the finished ground when there is one (each corner at its own height), else it lies flat on its level
    const fg = arch.finishGrade;
    if (hp.form === 'area' && fg && h.points.every((q) => fg(q.x, q.y) !== null))
      parts.push(
        slab(
          h.points.map((q) => ({ x: q.x * IN, y: q.y * IN, z: fg(q.x, q.y) * IN + 1 })),
          4,
        ),
      );
    else if (hp.form === 'area') parts.push(prism(P, up, up + 1));
    else if (h.type === 'stones')
      for (const q of hp.stones ?? []) {
        const c = { x: q.x * IN, y: q.y * IN },
          r = h.stone / 2;
        parts.push(
          prism(
            [
              { x: c.x - r, y: c.y - r },
              { x: c.x + r, y: c.y - r },
              { x: c.x + r, y: c.y + r },
              { x: c.x - r, y: c.y + r },
            ],
            up,
            up + 1,
          ),
        );
      }
    else for (let i = 0; i + 1 < P.length; i++) parts.push(prism(strip(P[i], P[i + 1], h.type === 'curb' ? h.curbW : 1), up, up + (h.type === 'curb' ? 6 : 1)));
    if (!parts.length) continue;
    nodes.push({
      name: `${h.name} (${h.material})`,
      mesh: merge(parts),
      color: [...(h.type === 'curb' ? HARD_COL.concrete : h.type === 'edging' ? [0.3, 0.3, 0.3] : (HARD_COL[h.material] ?? HARD_COL.concrete)), 1],
      extras: { kind: 'hardscape', id: h.id, type: h.type },
    });
  }

  // outdoor structures: every box part turned into place, a pyramid roof for a gazebo and a sloped slab for a shed roof
  const ST_COL = {
    post: [0.55, 0.42, 0.3],
    beam: [0.55, 0.42, 0.3],
    rafter: [0.6, 0.47, 0.34],
    floor: [0.62, 0.55, 0.45],
    wall: [0.78, 0.74, 0.66],
    door: [0.45, 0.35, 0.26],
    counter: [0.6, 0.58, 0.55],
    top: [0.35, 0.34, 0.33],
    grill: [0.7, 0.71, 0.73],
    front: [0.5, 0.48, 0.45],
    roof: [0.32, 0.3, 0.3],
  };
  for (const sp of arch.structures ?? []) {
    const s = sp.structure,
      up = elev(s.levelId) * IN,
      c = Math.cos((s.rotation * Math.PI) / 180),
      sn = Math.sin((s.rotation * Math.PI) / 180),
      T = (lx, ly) => ({ x: (s.x + lx * c - ly * sn) * IN, y: (s.y + lx * sn + ly * c) * IN });
    const byKind = new Map();
    const push = (k, m) => (byKind.has(k) ? byKind.get(k).push(m) : byKind.set(k, [m]));
    for (const q of sp.parts) {
      if (q.pyramid) {
        const { sides, radius, z0, z1 } = q.pyramid,
          apex = { ...T(0, 0), z: up + z1 * IN },
          ring = Array.from({ length: sides }, (_, i) => {
            const a = (i * 2 * Math.PI) / sides + Math.PI / sides;
            return { ...T(radius * Math.cos(a), radius * Math.sin(a)), z: up + z0 * IN };
          });
        for (let i = 0; i < sides; i++) push('roof', fan([apex, ring[i], ring[(i + 1) % sides]]));
        continue;
      }
      if (q.slope) {
        const { x0, x1, y0, y1, zLow, zHigh } = q.slope,
          a = { ...T(x0, y0), z: up + zLow * IN },
          b = { ...T(x1, y0), z: up + zLow * IN },
          cc = { ...T(x1, y1), z: up + zHigh * IN },
          d = { ...T(x0, y1), z: up + zHigh * IN };
        push('roof', fan([a, b, cc, d]));
        push('roof', fan([d, cc, b, a]));
        continue;
      }
      push(q.kind, prism([T(q.x0, q.y0), T(q.x1, q.y0), T(q.x1, q.y1), T(q.x0, q.y1)], up + q.z0 * IN, up + q.z1 * IN));
    }
    for (const [k, ms] of byKind)
      nodes.push({
        name: `${s.name} ${k}`,
        mesh: merge(ms),
        color: [...(ST_COL[k] ?? ST_COL.post), 1],
        extras: { kind: `structure-${k}`, id: s.id, type: s.type },
      });
  }

  // landscape lights: a slim post or a small box at the ground, tagged so a renderer such as Twinmotion can put a light there
  for (const lp of arch.lights ?? []) {
    const l = lp.light,
      up = elev(l.levelId) * IN,
      x = l.x * IN,
      y = l.y * IN,
      tall = l.type === 'path' ? 20 : l.type === 'transformer' ? 14 : 6,
      r = l.type === 'transformer' ? 5 : 1.5;
    nodes.push({
      name: `${l.name} (${l.type}${l.watts ? `, ${l.watts} W` : ''})`,
      mesh: prism(
        [
          { x: x - r, y: y - r },
          { x: x + r, y: y - r },
          { x: x + r, y: y + r },
          { x: x - r, y: y + r },
        ],
        up,
        up + tall,
      ),
      color: l.type === 'transformer' ? [0.25, 0.27, 0.25, 1] : [0.15, 0.15, 0.15, 1],
      extras: {
        kind: l.type === 'transformer' ? 'lighting-transformer' : 'landscape-light',
        id: l.id,
        type: l.type,
        watts: l.watts,
        lightAt: { x: l.x, y: l.y, height: tall / IN },
      },
    });
  }

  // water: the water body from its depth up to just below the ground, in translucent blue, and the coping as a band round it
  for (const wp of arch.water ?? []) {
    const w = wp.water,
      up = elev(w.levelId) * IN,
      P = w.points.map((q) => ({ x: q.x * IN, y: q.y * IN }));
    nodes.push({
      name: `${w.name} (${w.kind}, water)`,
      mesh: prism(P, up - wp.avgDepth * IN, up - 4),
      color: [0.25, 0.55, 0.8, 0.75],
      extras: { kind: 'water', id: w.id, gallons: wp.gallons },
    });
    if (w.coping > 0) {
      // the outside is to the right of a counter-clockwise outline and to the left of a clockwise one
      const turn = Math.sign(P.reduce((a, q, i) => a + q.x * P[(i + 1) % P.length].y - P[(i + 1) % P.length].x * q.y, 0)) || 1;
      const parts = [];
      for (let i = 0; i < P.length; i++) {
        const a = P[i],
          b = P[(i + 1) % P.length],
          dx = b.x - a.x,
          dy = b.y - a.y,
          L = Math.hypot(dx, dy) || 1,
          ox = ((turn * dy) / L) * w.coping,
          oy = ((-turn * dx) / L) * w.coping;
        parts.push(prism([a, b, { x: b.x + ox, y: b.y + oy }, { x: a.x + ox, y: a.y + oy }], up, up + 2));
      }
      nodes.push({ name: `${w.name} coping`, mesh: merge(parts), color: [0.82, 0.8, 0.75, 1], extras: { kind: 'coping', id: w.id } });
    }
  }

  // fences and landscape walls: posts from the ground to the top, each bay a thin panel between its bottom and top lines (racked or stepped);
  // a gate is a panel too, a little narrower; a wall is one thick band
  const skew = (a, b, w, za0, za1, zb0, zb1) => {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      L = Math.hypot(dx, dy) || 1,
      nx = (-dy / L) * (w / 2),
      ny = (dx / L) * (w / 2);
    const v = [
      [a.x + nx, a.y + ny, za0],
      [b.x + nx, b.y + ny, zb0],
      [b.x - nx, b.y - ny, zb0],
      [a.x - nx, a.y - ny, za0],
      [a.x + nx, a.y + ny, za1],
      [b.x + nx, b.y + ny, zb1],
      [b.x - nx, b.y - ny, zb1],
      [a.x - nx, a.y - ny, za1],
    ];
    return {
      positions: v.flat(),
      indices: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
    };
  };
  for (const fp of arch.fences ?? []) {
    const f = fp.fence,
      base = (levels.length ? (stackLevels(levels)[0]?.elevation ?? 0) : 0) * IN,
      Z = (g) => base + g * IN,
      W = (p) => ({ x: p.x * IN, y: p.y * IN }),
      parts = [];
    for (const b of fp.bays) {
      const a = W(fp.posts[b.a]),
        c = W(fp.posts[b.b]),
        g0 = fp.posts[b.a].ground,
        g1 = fp.posts[b.b].ground;
      if (fp.wall) parts.push(skew(a, c, 12, Z(g0) - 6, Z(b.topA), Z(g1) - 6, Z(b.topB)));
      else {
        const lift = b.gate ? 2 : f.style === 'splitRail' ? 0 : 0;
        parts.push(skew(a, c, b.gate ? 1.5 : f.style === 'chainLink' ? 0.3 : 1, Z(b.bottomA) + lift, Z(b.topA), Z(b.bottomB) + lift, Z(b.topB)));
      }
    }
    if (!fp.wall)
      for (const p of fp.posts) {
        const q = W(p);
        parts.push(
          prism(
            [
              { x: q.x - 1.75, y: q.y - 1.75 },
              { x: q.x + 1.75, y: q.y - 1.75 },
              { x: q.x + 1.75, y: q.y + 1.75 },
              { x: q.x - 1.75, y: q.y + 1.75 },
            ],
            Z(p.ground),
            Z(p.ground) + (f.height + 0.25) * IN,
          ),
        );
      }
    if (!parts.length) continue;
    const col = {
      privacy: [0.6, 0.45, 0.3],
      picket: [0.93, 0.93, 0.9],
      splitRail: [0.5, 0.38, 0.26],
      chainLink: [0.6, 0.62, 0.64],
      vinyl: [0.95, 0.95, 0.93],
      metal: [0.12, 0.12, 0.13],
      wall: [0.68, 0.64, 0.58],
      stoneWall: [0.58, 0.55, 0.5],
    }[f.style] ?? [0.6, 0.45, 0.3];
    nodes.push({ name: `${f.name} (${f.style})`, mesh: merge(parts), color: [...col, 1], extras: { kind: fp.wall ? 'landscape-wall' : 'fence', id: f.id } });
  }

  // beds and lawns: a thin layer at the ground in mulch brown or lawn green
  for (const bp of arch.beds ?? []) {
    const b = bp.bed,
      up = elev(b.levelId) * IN;
    nodes.push({
      name: `${b.name} (${b.kind === 'lawn' ? 'lawn' : b.cover})`,
      mesh: prism(
        b.points.map((q) => ({ x: q.x * IN, y: q.y * IN })),
        up,
        up + 0.5,
      ),
      color: [...(b.kind === 'lawn' ? [0.36, 0.56, 0.27] : b.cover === 'stone' ? [0.7, 0.68, 0.62] : [0.4, 0.27, 0.17]), 1],
      extras: { kind: 'bed', id: b.id },
    });
  }

  // plants: a trunk and a crown (an eight-sided stack narrowing to the top) at their planted size; low plants are just a mound
  const ring = (cx, cy, r) => Array.from({ length: 8 }, (_, i) => ({ x: cx + r * Math.cos((i * Math.PI) / 4), y: cy + r * Math.sin((i * Math.PI) / 4) }));
  for (const pp of arch.plants ?? []) {
    const p = pp.plant,
      up = elev(p.levelId) * IN,
      x = p.x * IN,
      y = p.y * IN,
      h = pp.now.height * IN,
      r = (pp.now.spread / 2) * IN,
      tall = ['tree', 'evergreen', 'ornamental'].includes(pp.species.type),
      parts = [];
    if (p.model3d) {
      // a model of the plant, stretched to its spread and height now, centred on it
      const m = p.model3d,
        P = [];
      for (let i = 0; i < m.positions.length; i += 3)
        P.push(x + (m.positions[i] / m.w - 0.5) * 2 * r, y + (m.positions[i + 1] / m.d - 0.5) * 2 * r, up + (m.positions[i + 2] / m.h) * h);
      nodes.push({
        name: `${p.name} (${pp.species.botanical})`,
        mesh: { positions: P, indices: m.indices },
        color: [0.28, 0.5, 0.24, 1],
        extras: { kind: 'plant', id: p.id, species: p.species },
      });
      continue;
    }
    if (tall) parts.push(prism(ring(x, y, Math.max(1.5, r * 0.06)), up, up + h * 0.4));
    const z0 = tall ? up + h * (pp.species.type === 'evergreen' ? 0.15 : 0.35) : up,
      layers = 4;
    for (let k = 0; k < layers; k++) {
      const f = pp.species.type === 'evergreen' ? 1 - k / layers : Math.sin(((k + 0.5) / layers) * Math.PI);
      parts.push(prism(ring(x, y, Math.max(1, r * f)), z0 + ((up + h - z0) * k) / layers, z0 + ((up + h - z0) * (k + 1)) / layers));
    }
    const green = { evergreen: [0.13, 0.33, 0.2], grass: [0.62, 0.62, 0.38], groundcover: [0.3, 0.5, 0.25] }[pp.species.type] ?? [0.28, 0.5, 0.24];
    nodes.push({
      name: `${p.name} (${pp.species.botanical})`,
      mesh: merge(parts),
      color: [...green, 1],
      extras: { kind: 'plant', id: p.id, species: p.species },
    });
  }

  // retaining walls: a stem that follows the ground on the low side up to the retained ground, on a footing below the frost line
  for (const rp of arch.retainingWalls ?? []) {
    if (!rp.outline || !rp.quantities) continue;
    const q = rp.quantities,
      base = (levels.length ? (stackLevels(levels)[0]?.elevation ?? 0) : 0) * IN,
      hi = rp.hi,
      T = (p, k) => ({ x: (p.x + hi.x * k) * IN, y: (p.y + hi.y * k) * IN });
    const stemIn = q.stemThickness,
      toeIn = q.toe,
      footIn = q.footingWidth,
      parts = [],
      foot = [];
    for (let i = 0; i + 1 < rp.samples.length; i++) {
      const s0 = rp.samples[i],
        s1 = rp.samples[i + 1],
        low0 = s0.low ?? 0,
        low1 = s1.low ?? 0,
        top0 = low0 + s0.h,
        top1 = low1 + s1.h,
        zb0 = low0 - inchesToFeet(q.embed),
        zb1 = low1 - inchesToFeet(q.embed);
      const a0 = T(s0, 0),
        b0 = T(s1, 0),
        a1 = T(s0, inchesToFeet(stemIn)),
        b1 = T(s1, inchesToFeet(stemIn)),
        ft = q.footingThickness;
      const zs = [
        [zb0 * IN + base + ft, top0 * IN + base],
        [zb1 * IN + base + ft, top1 * IN + base],
      ];
      parts.push({
        positions: [
          a0.x,
          a0.y,
          zs[0][0],
          b0.x,
          b0.y,
          zs[1][0],
          b1.x,
          b1.y,
          zs[1][0],
          a1.x,
          a1.y,
          zs[0][0],
          a0.x,
          a0.y,
          zs[0][1],
          b0.x,
          b0.y,
          zs[1][1],
          b1.x,
          b1.y,
          zs[1][1],
          a1.x,
          a1.y,
          zs[0][1],
        ],
        indices: box(0, 0, 0, 1, 1, 1).indices,
      });
      const f0 = T(s0, -inchesToFeet(toeIn)),
        f1 = T(s1, -inchesToFeet(toeIn)),
        g0 = T(s0, inchesToFeet(footIn - toeIn)),
        g1 = T(s1, inchesToFeet(footIn - toeIn));
      foot.push({
        positions: [
          f0.x,
          f0.y,
          zs[0][0] - ft,
          f1.x,
          f1.y,
          zs[1][0] - ft,
          g1.x,
          g1.y,
          zs[1][0] - ft,
          g0.x,
          g0.y,
          zs[0][0] - ft,
          f0.x,
          f0.y,
          zs[0][0],
          f1.x,
          f1.y,
          zs[1][0],
          g1.x,
          g1.y,
          zs[1][0],
          g0.x,
          g0.y,
          zs[0][0],
        ],
        indices: box(0, 0, 0, 1, 1, 1).indices,
      });
    }
    nodes.push({ name: `${rp.wall.name} wall`, mesh: merge(parts), color: [0.62, 0.62, 0.64, 1], extras: { kind: 'retaining-wall', id: rp.wall.id } });
    nodes.push({ name: `${rp.wall.name} footing`, mesh: merge(foot), color: [0.5, 0.5, 0.52, 1], extras: { kind: 'retaining-footing', id: rp.wall.id } });
  }

  // foundation: footings and stem wall strips along the walls (a little longer each end so the corners close), and the slab
  const fd = arch.foundation;
  if (fd?.footings?.length) {
    const s = fd.settings,
      base = (stackLevels(levels)[0]?.elevation ?? 0) * IN,
      strip = (f, width, z0, z1) => {
        const L = Math.hypot(f.b.x - f.a.x, f.b.y - f.a.y) * IN,
          d = { x: ((f.b.x - f.a.x) * IN) / L, y: ((f.b.y - f.a.y) * IN) / L },
          n2 = { x: -d.y, y: d.x },
          h = width / 2;
        const a = { x: f.a.x * IN - d.x * h, y: f.a.y * IN - d.y * h },
          b = { x: f.b.x * IN + d.x * h, y: f.b.y * IN + d.y * h };
        return prism(
          [
            { x: a.x - n2.x * h, y: a.y - n2.y * h },
            { x: b.x - n2.x * h, y: b.y - n2.y * h },
            { x: b.x + n2.x * h, y: b.y + n2.y * h },
            { x: a.x + n2.x * h, y: a.y + n2.y * h },
          ],
          z0 + base,
          z1 + base,
        );
      };
    // every piece of footing at its own depth: with a survey the footings step down the slope
    const rel = (ft) => ft * IN - base,
      fdIn = s.footingDepth;
    if (s.type === 'basement')
      nodes.push({
        name: 'Footings',
        mesh: merge(fd.footings.map((f) => strip(f, s.footingWidth, rel(f.bottom), rel(f.bottom) + fdIn))),
        color: [0.58, 0.58, 0.56, 1],
        extras: { kind: 'footing', id: 'foundation' },
      }); // the basement walls are the level's own walls
    else if (s.type === 'slab')
      nodes.push({
        name: 'Slab edge',
        mesh: merge(fd.footings.map((f) => strip(f, s.footingWidth, rel(f.bottom), -s.slabThickness))),
        color: [0.62, 0.62, 0.6, 1],
        extras: { kind: 'footing', id: 'foundation' },
      });
    else {
      nodes.push({
        name: 'Footings',
        mesh: merge(fd.footings.map((f) => strip(f, s.footingWidth, rel(f.bottom), rel(f.bottom) + fdIn))),
        color: [0.58, 0.58, 0.56, 1],
        extras: { kind: 'footing', id: 'foundation' },
      });
      nodes.push({
        name: 'Stem wall',
        mesh: merge(fd.footings.map((f) => strip(f, s.stemThickness, rel(f.bottom) + fdIn, 0))),
        color: [0.68, 0.68, 0.66, 1],
        extras: { kind: 'stem', id: 'foundation' },
      });
    }
    const slabs = (fd.slabs ?? [])
      .filter((o) => o?.length >= 3)
      .map((o) => {
        const m = buildSlabMesh({ outline: o, holes: [], topElevation: 0, bottomElevation: -inchesToFeet(s.slabThickness) });
        return { positions: m.positions.map((v) => v * IN), indices: m.indices };
      });
    if (slabs.length)
      nodes.push({
        name: 'Slab',
        mesh: { positions: merge(slabs).positions.map((v, i) => (i % 3 === 2 ? v + base : v)), indices: merge(slabs).indices },
        color: [0.72, 0.72, 0.7, 1],
        extras: { kind: 'slab', id: 'foundation' },
      });
  }

  const t = arch.site?.terrain;
  if (t?.triangles?.length) {
    const positions = [],
      indices = [];
    const off = t.site?.pad?.elevation ?? 0; // the building pad is the main floor, so the ground is measured from it
    t.triangles.forEach((tri, k) => {
      for (const v of tri) positions.push(v.x * IN, v.y * IN, (v.z - off) * IN);
      indices.push(k * 3, k * 3 + 1, k * 3 + 2);
    });
    // the triangles come counter-clockwise in plan; make sure they face up
    for (let k = 0; k < indices.length; k += 3) {
      const [a, b, c] = [indices[k], indices[k + 1], indices[k + 2]],
        cross =
          (positions[b * 3] - positions[a * 3]) * (positions[c * 3 + 1] - positions[a * 3 + 1]) -
          (positions[c * 3] - positions[a * 3]) * (positions[b * 3 + 1] - positions[a * 3 + 1]);
      if (cross < 0) {
        indices[k + 1] = c;
        indices[k + 2] = b;
      }
    }
    nodes.push({ name: 'Terrain', mesh: { positions, indices }, color: [0.45, 0.55, 0.3, 1], extras: { kind: 'terrain', id: 'site' } });
  }
  return nodes;
}
