// @ts-check
// Drawings of the whole house from the model: exterior elevations (the four sides) and building sections (a vertical cut through the house along a line). Both come out as a list of
// drawing items in feet (x across the sheet, z up) that app/houseSvg.js draws; nothing here draws. Plan x and y are feet, z is feet above the ground level's floor.
//
// An exterior elevation shows, for one side, the exterior wall pieces facing the viewer on every level (with their doors and windows), the roof faces and gable ends that face the viewer,
// and the foundation up to the ground. A section cuts walls, floors, the roof, the slab, the stem wall and the footings along the line and fills what the line passes through; walls
// beyond the cut are shown lighter. Stairs, plumbing and framing members are not drawn in a section yet.
import { wallPieces } from './foundation.js';
import { stairBoxes } from './stairs.js';
import { stackLevels } from './levels.js';
import { materialFor } from '../core/materials.js';
import { wallFootprint } from '../core/geometry.js';
import { casingById, openingType } from '../core/openingLibrary.js';
import { bayPlan, bayRoof } from '../core/openingShapes.js';
import { inchesToFeet } from '../core/scale.js';

export const FACES = {
  south: { label: 'Front (south)', fwd: { x: 0, y: 1 } },
  north: { label: 'Back (north)', fwd: { x: 0, y: -1 } },
  east: { label: 'Right (east)', fwd: { x: -1, y: 0 } },
  west: { label: 'Left (west)', fwd: { x: 1, y: 0 } },
};
const rightOf = (f) => ({ x: f.y, y: -f.x }); // screen right for a viewer looking along f, z up
const r3 = (x) => Math.round(x * 1000) / 1000;
const LUMBER_DEPTH = { '2x6': 5.5, '2x8': 7.25, '2x10': 9.25, '2x12': 11.25 };
const WALL = '#e6e1d6',
  ROOF = '#8a5a43',
  FOUND = '#b9b9b3';

// shared setup: levels, which walls and rooms belong to each
function context(view) {
  const levels = stackLevels(view.project.levels ?? []),
    first = levels[0]?.id,
    walls = Object.values(view.project.walls),
    openings = Object.values(view.project.openings);
  const perLevel = levels.map((lv) => ({
    lv,
    walls: walls.filter((w) => (levels.some((l) => l.id === w.level) ? w.level : first) === lv.id),
    rooms: view.rooms.filter((r) => (r.levelId ?? first) === lv.id),
  }));
  const elev = (id) => (levels.length > 1 && id ? (levels.find((l) => l.id === id)?.elevation ?? 0) : 0);
  return { levels, perLevel, openings, elev, arch: view.arch, materials: view.materials ?? null, fd: view.arch?.foundation ?? null };
}
const groundOf = (fd) => (fd?.footings?.length ? -inchesToFeet(fd.settings.aboveGrade) : 0);
const hexOf = (materials, kind, id, fallback) => materialFor(materials, kind, id)?.hex ?? fallback;

// the plane z = A x + B y + C through a face's 3D polygon
function planeOf(poly3) {
  const p = poly3[0];
  for (let i = 1; i < poly3.length - 1; i++) {
    const a = poly3[i],
      b = poly3[i + 1],
      ux = a.x - p.x,
      uy = a.y - p.y,
      uz = a.z - p.z,
      vx = b.x - p.x,
      vy = b.y - p.y,
      vz = b.z - p.z,
      nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    if (Math.abs(nz) > 1e-9) return { A: -nx / nz, B: -ny / nz, C: p.z + (nx * p.x + ny * p.y) / nz };
  }
  return { A: 0, B: 0, C: poly3[0].z };
}

export function exteriorElevation(view, face = 'south') {
  const F = FACES[face];
  if (!F) throw new Error(`Unknown side "${face}"`);
  const f = F.fwd,
    r = rightOf(f),
    sx = (p) => p.x * r.x + p.y * r.y,
    dep = (p) => p.x * f.x + p.y * f.y;
  const { levels, perLevel, openings, elev, arch, materials, fd } = context(view),
    items = [],
    groundZ = groundOf(fd),
    grade = arch.grade ?? null,
    facing = [];
  const gAt = (p) => (grade ? (grade(p.x, p.y) ?? groundZ) : groundZ);
  for (const { lv, walls, rooms } of perLevel) {
    for (const pc of wallPieces(walls, rooms)) {
      if (!pc.exterior || pc.outward.x * f.x + pc.outward.y * f.y > -0.2) continue;
      const w = view.project.walls[pc.id],
        mid = { x: (pc.a.x + pc.b.x) / 2, y: (pc.a.y + pc.b.y) / 2 },
        d = dep(mid),
        x0 = sx(pc.a),
        x1 = sx(pc.b);
      // a wall below the ground shows only above it; the rest is drawn dashed as below grade. With a survey the ground slopes along the wall.
      const wx0 = Math.min(x0, x1),
        wx1 = Math.max(x0, x1),
        top = lv.elevation + w.height + (lv.kind === 'basement' ? lv.floorThickness : 0),
        wallFill = hexOf(materials, 'wall', w.id, lv.kind === 'basement' ? FOUND : WALL);
      const ga = gAt(pc.a),
        gb = gAt(pc.b),
        gl = x0 <= x1 ? ga : gb,
        gr = x0 <= x1 ? gb : ga;
      facing.push({ a: pc.a, b: pc.b, d });
      if (lv.elevation >= Math.max(gl, gr) - 1e-6)
        items.push({ kind: 'wall', id: w.id, x0: wx0, x1: wx1, z0: lv.elevation, z1: top, fill: wallFill, depth: d, level: lv.name });
      else if (Math.abs(gl - gr) < 1e-6) {
        items.push({ kind: 'foundation-below', x0: wx0, x1: wx1, z0: lv.elevation, z1: Math.min(top, gl), depth: d });
        if (top > gl + 1e-6) items.push({ kind: 'wall', id: w.id, x0: wx0, x1: wx1, z0: gl, z1: top, fill: wallFill, depth: d, level: lv.name });
      } else {
        const bl = Math.max(lv.elevation, gl),
          br = Math.max(lv.elevation, gr);
        items.push({
          kind: 'foundation-below',
          pts: [
            { x: wx0, z: lv.elevation },
            { x: wx1, z: lv.elevation },
            { x: wx1, z: Math.min(top, br) },
            { x: wx0, z: Math.min(top, bl) },
          ],
          depth: d,
        });
        if (top > Math.min(bl, br) + 1e-6)
          items.push({
            kind: 'wall',
            id: w.id,
            pts: [
              { x: wx0, z: Math.min(top, bl) },
              { x: wx1, z: Math.min(top, br) },
              { x: wx1, z: top },
              { x: wx0, z: top },
            ],
            fill: wallFill,
            depth: d,
            level: lv.name,
          });
      }
      const L = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y),
        dir = { x: (w.end.x - w.start.x) / L, y: (w.end.y - w.start.y) / L };
      for (const op of openings) {
        if (op.wallId !== w.id) continue;
        const m = op.offset + op.width / 2;
        if (m < pc.u0 - 1e-6 || m > pc.u1 + 1e-6) continue;
        const pa = { x: w.start.x + dir.x * op.offset, y: w.start.y + dir.y * op.offset },
          pb = { x: w.start.x + dir.x * (op.offset + op.width), y: w.start.y + dir.y * (op.offset + op.width) };
        const gc = gAt({ x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 });
        if (lv.elevation + op.sill + op.height <= gc + 1e-6) continue;
        const cas = casingById(op.casingOut),
          ox0 = Math.min(sx(pa), sx(pb)),
          ox1 = Math.max(sx(pa), sx(pb)),
          oz0 = Math.max(gc, lv.elevation + op.sill),
          oz1 = lv.elevation + op.sill + op.height;
        if (cas) {
          // exterior casing: head, jambs and, for a window with a stool and apron, the sill
          const cw = inchesToFeet(cas.width),
            aprons = op.kind === 'window' && cas.sill,
            bottom = aprons ? oz0 - cw : oz0,
            head = oz1 + cw + (cas.head ? 0.12 : 0);
          items.push(
            { kind: 'casing', x0: ox0 - cw, x1: ox1 + cw, z0: oz1, z1: head, depth: d - 0.005 },
            { kind: 'casing', x0: ox0 - cw, x1: ox0, z0: bottom, z1: oz1, depth: d - 0.005 },
            { kind: 'casing', x0: ox1, x1: ox1 + cw, z0: bottom, z1: oz1, depth: d - 0.005 },
          );
          if (aprons) items.push({ kind: 'casing', x0: ox0 - cw, x1: ox1 + cw, z0: oz0 - cw, z1: oz0, depth: d - 0.005 });
        }
        const bayT = openingType(op.type),
          bay = bayT?.operation === 'bay' ? bayPlan(w, op) : null;
        if (bay) {
          // a bay stands out of the wall: the panels facing the viewer, a skirt under them and a roof over
          const z0b = lv.elevation + op.sill,
            z1b = z0b + op.height,
            c = bay.outline.reduce((m, q) => ({ x: m.x + q.x / bay.outline.length, y: m.y + q.y / bay.outline.length }), { x: 0, y: 0 }),
            seen = [];
          for (const pn of bay.panels) {
            const pm = { x: (pn.a.x + pn.b.x) / 2, y: (pn.a.y + pn.b.y) / 2 },
              l = Math.hypot(pn.b.x - pn.a.x, pn.b.y - pn.a.y) || 1;
            let nrm = { x: -(pn.b.y - pn.a.y) / l, y: (pn.b.x - pn.a.x) / l };
            if (nrm.x * (pm.x - c.x) + nrm.y * (pm.y - c.y) < 0) nrm = { x: -nrm.x, y: -nrm.y };
            if (nrm.x * f.x + nrm.y * f.y > -0.05) continue;
            const xa = sx(pn.a),
              xb = sx(pn.b);
            seen.push(xa, xb);
            items.push({ kind: 'bay-panel', x0: Math.min(xa, xb), x1: Math.max(xa, xb), z0: z0b, z1: z1b, depth: dep(pm) - 0.02 });
          }
          if (seen.length) items.push({ kind: 'bay-skirt', x0: Math.min(...seen), x1: Math.max(...seen), z0: z0b - 0.7, z1: z0b, depth: dep(c) - 0.03 });
          const rf = bayRoof(bay.layout, { pitch: bayT.bay?.pitch ?? 4 }),
            eaveZ = z1b + 0.06,
            hull = [];
          for (const fc of rf.faces)
            for (const q of fc.pts) {
              const pp = bay.at({ u: q.u, s: q.s });
              hull.push({ x: sx(pp), z: eaveZ + q.h });
            }
          const hx = hull.map((q) => q.x),
            x0r = Math.min(...hx),
            x1r = Math.max(...hx),
            tops = hull.filter((q) => q.z > eaveZ + rf.top - 2e-3).map((q) => q.x),
            tl = Math.min(...tops),
            tr = Math.max(...tops);
          items.push({
            kind: 'bay-roof',
            x0: x0r,
            x1: x1r,
            z0: eaveZ - 0.1,
            z1: eaveZ + rf.top,
            depth: dep(c) - 0.04,
            pts: [
              { x: x0r, z: eaveZ - 0.1 },
              { x: x1r, z: eaveZ - 0.1 },
              { x: x1r, z: eaveZ },
              { x: tr, z: eaveZ + rf.top },
              { x: tl, z: eaveZ + rf.top },
              { x: x0r, z: eaveZ },
            ],
          });
          continue;
        }
        items.push({
          kind: 'opening',
          id: op.id,
          openingKind: op.kind,
          type: op.type ?? null,
          x0: Math.min(sx(pa), sx(pb)),
          x1: Math.max(sx(pa), sx(pb)),
          z0: Math.max(gc, lv.elevation + op.sill),
          z1: lv.elevation + op.sill + op.height,
          depth: d - 0.01,
        });
      }
    }
  }
  for (const rp of arch.roofs ?? []) {
    if (!rp.faces?.length) continue;
    const e = elev(rp.roof.levelId),
      cen = rp.outline.reduce((a, p) => ({ x: a.x + p.x / rp.outline.length, y: a.y + p.y / rp.outline.length }), { x: 0, y: 0 });
    const to = (q) => ({ x: sx(q), z: r3(q.z + e) });
    for (const fc of rp.faces) {
      const pl = fc.plane ?? planeOf(fc.poly3),
        up = pl.A * f.x + pl.B * f.y;
      if (Math.abs(pl.A) + Math.abs(pl.B) < 1e-9) {
        // a flat roof: its edge
        const xs = fc.poly3.map(sx);
        items.push({
          kind: 'roof',
          pts: [
            { x: Math.min(...xs), z: fc.poly3[0].z + e },
            { x: Math.max(...xs), z: fc.poly3[0].z + e },
            { x: Math.max(...xs), z: fc.poly3[0].z + e - 0.4 },
            { x: Math.min(...xs), z: fc.poly3[0].z + e - 0.4 },
          ],
          fill: hexOf(materials, 'roof', rp.roof.id, ROOF),
          depth: Math.min(...fc.poly3.map(dep)) - 0.05,
        });
        continue;
      }
      if (up < 1e-6) continue;
      items.push({
        kind: 'roof',
        id: rp.roof.id,
        pts: fc.poly3.map(to),
        fill: hexOf(materials, 'roof', rp.roof.id, ROOF),
        depth: Math.min(...fc.poly3.map(dep)) - 0.05,
      });
    }
    for (const g of rp.gables ?? []) {
      const a = g.poly3[0],
        b = g.poly3[g.poly3.length - 1],
        m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      let n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
      if (n.x * (m.x - cen.x) + n.y * (m.y - cen.y) < 0) n = { x: -n.x, y: -n.y };
      if (n.x * f.x + n.y * f.y > -0.2) continue;
      items.push({ kind: 'gable', pts: g.poly3.map(to), fill: hexOf(materials, 'gable', rp.roof.id, WALL), depth: dep(m) });
    }
  }
  // dormers: front wall with its window, the gable above it, the cheeks and the two roof planes that face the viewer; drawn just after the roof face they stand on
  for (const dm of arch.dormers ?? []) {
    const g = dm.geometry;
    if (!g) continue;
    const e = elev(dm.levelId),
      rp = (arch.roofs ?? []).find((r) => r.roof.id === dm.roofId),
      face = rp?.faces.find((x) => x.edge === dm.faceEdge);
    const d0 = (face ? Math.min(...face.poly3.map(dep)) : dep(dm.geometry.front[0])) - 0.1,
      to = (q) => ({ x: sx(q), z: r3(q.z + e) }),
      wallFill = hexOf(materials, 'gable', dm.roofId, WALL),
      roofFill = hexOf(materials, 'roof', dm.roofId, ROOF);
    if (g.frontDir.x * f.x + g.frontDir.y * f.y < -0.3) {
      items.push({ kind: 'gable', pts: g.front.map(to), fill: wallFill, depth: d0 - 0.2 });
      if (g.gable) items.push({ kind: 'gable', pts: g.gable.map(to), fill: wallFill, depth: d0 - 0.2 });
      const b = g.front[0],
        w = g.window,
        pa = { x: b.x + g.right.x * w.u0, y: b.y + g.right.y * w.u0 },
        pb = { x: b.x + g.right.x * w.u1, y: b.y + g.right.y * w.u1 };
      items.push({
        kind: 'opening',
        id: `${dm.dormer.id}-win`,
        openingKind: 'window',
        type: w.type,
        x0: Math.min(sx(pa), sx(pb)),
        x1: Math.max(sx(pa), sx(pb)),
        z0: w.z0 + e,
        z1: w.z1 + e,
        depth: d0 - 0.21,
      });
    }
    g.cheeks.forEach((c, k) => {
      const out = k === 0 ? { x: -g.right.x, y: -g.right.y } : g.right;
      if (out.x * f.x + out.y * f.y < -0.3) items.push({ kind: 'gable', pts: c.map(to), fill: wallFill, depth: d0 - 0.1 });
    });
    for (const q of g.roofs) {
      const pl = planeOf(q);
      if (pl.A * f.x + pl.B * f.y > 1e-6) items.push({ kind: 'roof', pts: q.map(to), fill: roofFill, depth: d0 - 0.15 });
    }
  }
  // chimneys stand out of the roof face they pass through; skylights lie in the faces that face the viewer
  const faceDepth = (roofId, edge, fallback) => {
    const rp = (arch.roofs ?? []).find((r) => r.roof.id === roofId),
      fc = rp?.faces.find((x) => x.edge === edge);
    return (fc ? Math.min(...fc.poly3.map(dep)) : fallback) - 0.1;
  };
  for (const ch of arch.chimneys ?? []) {
    const g = ch.geometry;
    if (!g) continue;
    const e = elev(ch.levelId),
      xs2 = g.corners.map(sx),
      cx = g.cap.map(sx),
      d0 = faceDepth(ch.roofId, ch.faceEdge, dep(g.center)) - 0.2,
      z0 = g.passZ - ch.quantities.throughRoof + e;
    items.push(
      { kind: 'chimney', x0: Math.min(...xs2), x1: Math.max(...xs2), z0, z1: g.top + e, depth: d0 },
      { kind: 'chimney-cap', x0: Math.min(...cx), x1: Math.max(...cx), z0: g.top + e, z1: g.capTop + e, depth: d0 - 0.01 },
    );
  }
  for (const sk of arch.skylights ?? []) {
    const g = sk.geometry;
    if (!g) continue;
    const pl = planeOf(g.base),
      e = elev(sk.levelId);
    if (pl.A * f.x + pl.B * f.y > 1e-6)
      items.push({
        kind: 'skylight',
        pts: g.glass.map((q) => ({ x: sx(q), z: r3(q.z + e) })),
        fill: '#bfe0f0',
        depth: faceDepth(sk.roofId, sk.faceEdge, 0) - 0.12,
      });
  }
  // decks: the edge of the surface and its fascia, posts under it, and a railing seen as a screen of balusters
  for (const dp of arch.decks ?? []) {
    if (!dp.rect) continue;
    const d = dp.deck,
      e = elev(d.levelId) + d.top,
      cs = [
        { x: dp.rect.x0, y: dp.rect.y0 },
        { x: dp.rect.x1, y: dp.rect.y0 },
        { x: dp.rect.x1, y: dp.rect.y1 },
        { x: dp.rect.x0, y: dp.rect.y1 },
      ],
      xs = cs.map(sx),
      nearest = Math.min(...cs.map(dep)) - 0.02;
    const x0 = Math.min(...xs),
      x1 = Math.max(...xs),
      fascia = inchesToFeet(7.25 + d.boardThickness);
    for (const q of dp.posts) {
      const px = sx(q);
      items.push({ kind: 'deck-post', x0: px - 0.23, x1: px + 0.23, z0: e - d.groundDrop, z1: e - fascia, depth: dep(q) + 0.01 });
    }
    items.push({ kind: 'deck-fascia', x0, x1, z0: e - fascia, z1: e, depth: nearest });
    if (d.railing.on && dp.railLines.length) items.push({ kind: 'deck-rail', x0, x1, z0: e, z1: e + inchesToFeet(d.railing.height), depth: nearest - 0.01 });
  }
  if (fd?.footings?.length && fd.settings.type !== 'basement') {
    const s = fd.settings,
      refFloor = perLevel[0].lv.elevation;
    for (const pc of fd.footings) {
      if (!pc.exterior || pc.outward.x * f.x + pc.outward.y * f.y > -0.2) continue;
      const xa = sx(pc.a),
        xb = sx(pc.b),
        x0 = Math.min(xa, xb),
        x1 = Math.max(xa, xb),
        ga = gAt(pc.a),
        gb = gAt(pc.b),
        gl = xa <= xb ? ga : gb,
        gr = xa <= xb ? gb : ga;
      const bot = s.type === 'slab' ? pc.bottom : pc.bottom + inchesToFeet(s.footingDepth),
        d = dep({ x: (pc.a.x + pc.b.x) / 2, y: (pc.a.y + pc.b.y) / 2 }) + 0.02,
        top = refFloor;
      if (Math.abs(gl - gr) < 1e-6) {
        items.push({ kind: 'foundation', x0, x1, z0: Math.max(bot, gl), z1: top, depth: d });
        if (bot < gl) items.push({ kind: 'foundation-below', x0, x1, z0: bot, z1: gl, depth: d });
      } else {
        const hi = (z) => Math.max(bot, Math.min(top, z));
        items.push(
          {
            kind: 'foundation',
            pts: [
              { x: x0, z: hi(gl) },
              { x: x1, z: hi(gr) },
              { x: x1, z: top },
              { x: x0, z: top },
            ],
            depth: d,
          },
          {
            kind: 'foundation-below',
            pts: [
              { x: x0, z: bot },
              { x: x1, z: bot },
              { x: x1, z: hi(gr) },
              { x: x0, z: hi(gl) },
            ],
            depth: d,
          },
        );
      }
    }
  }
  // the ground along the nearest walls facing the viewer, when there is a survey and a pad
  let ground = null;
  if (grade && facing.length) {
    const samples = new Map();
    for (const w of facing)
      for (let i = 0; i <= 8; i++) {
        const q = { x: w.a.x + ((w.b.x - w.a.x) * i) / 8, y: w.a.y + ((w.b.y - w.a.y) * i) / 8 },
          x = sx(q),
          k = Math.round(x * 4),
          cur = samples.get(k);
        if (!cur || w.d < cur.d) samples.set(k, { x: r3(x), z: r3(gAt(q)), d: w.d });
      }
    ground = [...samples.values()].sort((p, q) => p.x - q.x).map(({ x, z }) => ({ x, z }));
    if (ground.length) ground = [{ x: ground[0].x - 4, z: ground[0].z }, ...ground, { x: ground.at(-1).x + 4, z: ground.at(-1).z }];
  }
  items.sort((a, b) => b.depth - a.depth);
  const xs = items.flatMap((i) => (i.pts ? i.pts.map((p) => p.x) : [i.x0, i.x1])),
    zs = items.flatMap((i) => (i.pts ? i.pts.map((p) => p.z) : [i.z0, i.z1]));
  if (!items.length) return { face, label: F.label, items, empty: true, groundZ, extent: null, levels: [], width: 0, height: 0 };
  const lowGround = ground ? Math.min(...ground.map((q) => q.z)) : groundZ;
  return {
    face,
    label: `${F.label} elevation`,
    items,
    groundZ: lowGround,
    ground,
    extent: { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs, lowGround), z1: Math.max(...zs) },
    levels: levels.map((l) => ({ name: l.name, z: l.elevation, height: l.height })),
    width: r3(Math.max(...xs) - Math.min(...xs)),
    height: r3(Math.max(...zs) - lowGround),
  };
}

// where a vertical cut line crosses a polygon: [s0, s1] pairs along the line (s is y for a line x = at, x for a line y = at)
function crossings(poly, axis, at) {
  const u = axis === 'y' ? 'y' : 'x',
    v = axis === 'y' ? 'x' : 'y',
    s = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length];
    if (a[u] <= at !== b[u] <= at) s.push(a[v] + ((at - a[u]) / (b[u] - a[u])) * (b[v] - a[v]));
  }
  s.sort((p, q) => p - q);
  const out = [];
  for (let i = 0; i + 1 < s.length; i += 2) if (s[i + 1] - s[i] > 1e-6) out.push([s[i], s[i + 1]]);
  return out;
}

export function buildingSection(view, { axis = 'y', at = 0, dir = 1, name = 'Section' } = {}) {
  if (!['x', 'y'].includes(axis)) throw new Error('A section runs along x or along y');
  const f = axis === 'y' ? { x: 0, y: dir >= 0 ? 1 : -1 } : { x: dir >= 0 ? 1 : -1, y: 0 },
    r = rightOf(f),
    sx = (p) => p.x * r.x + p.y * r.y,
    dep = (p) => p.x * f.x + p.y * f.y;
  const onLine = (s) => (axis === 'y' ? { x: s, y: at } : { x: at, y: s }),
    sAt = (s) => sx(onLine(s)),
    planeDepth = dep(onLine(0));
  const { levels, perLevel, openings, elev, arch, materials, fd } = context(view),
    items = [],
    groundZ = groundOf(fd);
  const cutRect = (s0, s1, z0, z1, what, id, extra = {}) => {
    if (z1 - z0 > 1e-6) items.push({ kind: 'cut', what, id, x0: Math.min(sAt(s0), sAt(s1)), x1: Math.max(sAt(s0), sAt(s1)), z0, z1, depth: -1e9, ...extra });
  };
  const cutWalls = [];
  for (const { lv, walls } of perLevel)
    for (const w of walls) {
      const L = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y),
        dir2 = { x: (w.end.x - w.start.x) / L, y: (w.end.y - w.start.y) / L },
        fill = hexOf(materials, 'wall', w.id, WALL);
      const ivs = crossings(wallFootprint(w), axis, at);
      if (ivs.length)
        for (const [s0, s1] of ivs) {
          const mid = onLine((s0 + s1) / 2),
            u = (mid.x - w.start.x) * dir2.x + (mid.y - w.start.y) * dir2.y,
            op = openings.find((o) => o.wallId === w.id && u >= o.offset - 1e-9 && u <= o.offset + o.width + 1e-9);
          const z0 = lv.elevation,
            z1 = lv.elevation + w.height;
          if (op) {
            cutRect(s0, s1, z0, z0 + op.sill, 'wall', w.id, { fill });
            cutRect(s0, s1, z0 + op.sill + op.height, z1, 'wall', w.id, { fill });
            items.push({
              kind: 'cut-opening',
              openingKind: op.kind,
              type: op.type ?? null,
              x0: Math.min(sAt(s0), sAt(s1)),
              x1: Math.max(sAt(s0), sAt(s1)),
              z0: z0 + op.sill,
              z1: z0 + op.sill + op.height,
              depth: -1e9,
            });
          } else cutRect(s0, s1, z0, z1, 'wall', w.id, { fill });
          cutWalls.push({ wall: w, lv, s0, s1, u });
        }
      else if (Math.min(dep(w.start), dep(w.end)) > planeDepth + 0.01) {
        // wholly beyond the cut: shown lighter
        const x0 = sx(w.start),
          x1 = sx(w.end);
        items.push({
          kind: 'beyond',
          id: w.id,
          x0: Math.min(x0, x1),
          x1: Math.max(x0, x1),
          z0: lv.elevation,
          z1: lv.elevation + w.height,
          depth: dep({ x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 }),
        });
      }
    }
  // rooms below the ground are hollows in the earth
  for (const { lv, rooms } of perLevel)
    if (lv.elevation < groundZ - 1e-6)
      for (const room of rooms)
        for (const [s0, s1] of crossings(room.footprint ?? room.polygon, axis, at))
          items.push({
            kind: 'void',
            x0: Math.min(sAt(s0), sAt(s1)),
            x1: Math.max(sAt(s0), sAt(s1)),
            z0: lv.elevation,
            z1: Math.min(lv.elevation + lv.height, groundZ + 40),
            depth: 1e9,
          });
  // floors between levels, and the slab on the ground level
  perLevel.forEach(({ lv, rooms }, i) => {
    if (i === 0) {
      if (fd?.settings && fd.settings.type !== 'crawl')
        for (const room of rooms)
          for (const [s0, s1] of crossings(room.footprint ?? room.polygon, axis, at))
            cutRect(s0, s1, lv.elevation - inchesToFeet(fd.settings.slabThickness), lv.elevation, 'slab', 'slab', { fill: FOUND });
      return;
    }
    const lower = perLevel[i - 1].lv,
      z0 = lv.elevation - lower.floorThickness; // the floor structure sits under this level's floor
    for (const room of rooms)
      for (const [s0, s1] of crossings(room.footprint ?? room.polygon, axis, at)) cutRect(s0, s1, z0, lv.elevation, 'floor', lv.id, { fill: '#c9b48a' });
  });
  // footings and stem under the walls the cut passes through on the ground level, each as deep as its own piece of footing goes
  if (fd?.footings?.length && perLevel[0]) {
    const s = fd.settings,
      base0 = perLevel[0].lv.elevation,
      fdIn = inchesToFeet(s.footingDepth);
    for (const c of cutWalls.filter((q) => q.lv.id === perLevel[0].lv.id)) {
      const pc = fd.footings.find((p) => p.id === c.wall.id && c.u >= p.u0 - 1e-6 && c.u <= p.u1 + 1e-6);
      if (!pc) continue;
      const mid = (c.s0 + c.s1) / 2,
        half = (c.s1 - c.s0) / 2,
        th = c.wall.thickness ?? 0.375,
        k = (v) => (half * 2 * inchesToFeet(v)) / th / 2;
      if (s.type === 'basement') cutRect(mid - k(s.footingWidth), mid + k(s.footingWidth), pc.bottom, pc.bottom + fdIn, 'footing', c.wall.id, { fill: FOUND });
      else if (s.type === 'slab')
        cutRect(mid - k(s.footingWidth), mid + k(s.footingWidth), pc.bottom, base0 - inchesToFeet(s.slabThickness), 'footing', c.wall.id, { fill: FOUND });
      else {
        cutRect(mid - k(s.stemThickness), mid + k(s.stemThickness), pc.bottom + fdIn, base0, 'stem', c.wall.id, { fill: FOUND });
        cutRect(mid - k(s.footingWidth), mid + k(s.footingWidth), pc.bottom, pc.bottom + fdIn, 'footing', c.wall.id, { fill: FOUND });
      }
    }
  }
  // stairs the line passes through: every tread, riser and landing box the line crosses, so the steps show as a stepped cut
  for (const sp of arch.stairs ?? []) {
    const s = sp.stair,
      c = Math.cos((s.rotation * Math.PI) / 180),
      sn = Math.sin((s.rotation * Math.PI) / 180),
      e = elev(s.levelId);
    const to = (x, y) => ({ x: s.x + inchesToFeet(x * c - y * sn), y: s.y + inchesToFeet(x * sn + y * c) });
    for (const b of stairBoxes(s))
      for (const [s0, s1] of crossings([to(b.x0, b.y0), to(b.x1, b.y0), to(b.x1, b.y1), to(b.x0, b.y1)], axis, at))
        cutRect(s0, s1, e + inchesToFeet(b.z0), e + inchesToFeet(b.z1), 'stair', s.id, { fill: '#c9a070' });
  }
  // decks the line passes through: the surface and framing as one block
  for (const dp of arch.decks ?? []) {
    if (!dp.rect) continue;
    const d = dp.deck,
      e = elev(d.levelId) + d.top,
      poly = [
        { x: dp.rect.x0, y: dp.rect.y0 },
        { x: dp.rect.x1, y: dp.rect.y0 },
        { x: dp.rect.x1, y: dp.rect.y1 },
        { x: dp.rect.x0, y: dp.rect.y1 },
      ];
    for (const [s0, s1] of crossings(poly, axis, at))
      cutRect(s0, s1, e - inchesToFeet(LUMBER_DEPTH[d.joistSize] + d.boardThickness), e, 'deck', d.id, { fill: '#c9a070' });
  }
  // the roof cut by the line: each face's strip, a rafter and sheathing deep
  for (const rp of arch.roofs ?? []) {
    const e = elev(rp.roof.levelId),
      th = 0.6;
    for (const fc of rp.faces ?? []) {
      const pl = fc.plane ?? planeOf(fc.poly3);
      let ivs = crossings(fc.poly2, axis, at);
      if (!ivs.length) ivs = crossings(fc.poly2, axis, at - 1e-4); // nudged, so a cut exactly along a ridge or a hip still meets both faces
      if (!ivs.length) ivs = crossings(fc.poly2, axis, at + 1e-4);
      for (const [s0, s1] of ivs) {
        const z = (s) => {
          const p = onLine(s);
          return pl.A * p.x + pl.B * p.y + pl.C + e;
        };
        items.push({
          kind: 'cut',
          what: 'roof',
          id: rp.roof.id,
          pts: [
            { x: sAt(s0), z: r3(z(s0)) },
            { x: sAt(s1), z: r3(z(s1)) },
            { x: sAt(s1), z: r3(z(s1) - th) },
            { x: sAt(s0), z: r3(z(s0) - th) },
          ],
          fill: hexOf(materials, 'roof', rp.roof.id, ROOF),
          depth: -1e9,
        });
      }
    }
  }
  items.sort((a, b) => b.depth - a.depth);
  const xs = items.flatMap((i) => (i.pts ? i.pts.map((p) => p.x) : [i.x0, i.x1])),
    zs = items.flatMap((i) => (i.pts ? i.pts.map((p) => p.z) : [i.z0, i.z1]));
  // the ground along the cut line from the survey, when there is one
  let ground = null;
  const grade = arch.grade ?? null;
  if (grade && xs.length) {
    const k = axis === 'y' ? r.x : r.y,
      c0 = axis === 'y' ? r.y * at : r.x * at,
      x0 = Math.min(...xs) - 3,
      x1 = Math.max(...xs) + 3;
    ground = [];
    for (let i = 0; i <= 24; i++) {
      const x = x0 + ((x1 - x0) * i) / 24,
        s = (x - c0) / k,
        z = grade(...(axis === 'y' ? [s, at] : [at, s]));
      ground.push({ x: r3(x), z: r3(z ?? groundZ) });
    }
  }
  const lowGround = ground ? Math.min(...ground.map((q) => q.z)) : groundZ;
  if (!items.some((i) => i.kind === 'cut')) return { name, axis, at, dir, items, empty: true, groundZ, extent: null, levels: [], width: 0, height: 0 };
  return {
    name,
    axis,
    at,
    dir,
    label: name,
    items,
    groundZ: lowGround,
    ground,
    extent: { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs, lowGround), z1: Math.max(...zs) },
    levels: levels.map((l) => ({ name: l.name, z: l.elevation, height: l.height })),
    width: r3(Math.max(...xs) - Math.min(...xs)),
    height: r3(Math.max(...zs) - lowGround),
  };
}

// two sections to start from when none are set: across the middle each way
export function defaultSections(view) {
  const pts = Object.values(view.project.walls).flatMap((w) => [w.start, w.end]);
  if (!pts.length) return [];
  const mx = (Math.min(...pts.map((p) => p.x)) + Math.max(...pts.map((p) => p.x))) / 2,
    my = (Math.min(...pts.map((p) => p.y)) + Math.max(...pts.map((p) => p.y))) / 2;
  return [
    { id: 'auto-a', name: 'Section A-A', axis: 'y', at: r3(my), dir: 1 },
    { id: 'auto-b', name: 'Section B-B', axis: 'x', at: r3(mx), dir: -1 },
  ];
}
