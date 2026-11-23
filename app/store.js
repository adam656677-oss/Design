// Application state for the Design app. No DOM here: the UI only calls these methods and renders `view`.
// Document = project (walls and openings, feet) + placements (cabinets per wall, inches).
// Every edit runs on a copy and is validated before it replaces the document, so a refused change leaves nothing half done.
import { createProject, migrate, newId } from '../src/core/project.js';
import { detectRooms } from '../src/core/rooms.js';
import { wallLength, openingFits, openingProblem, wallFootprint } from '../src/core/geometry.js';
import { OPENING_PRESETS } from '../src/core/openings.js';
import { openingType, typeDefaults, setCustomOpeningTypes, normalizeOpeningType, casingById } from '../src/core/openingLibrary.js';
import { createRunsForRoom } from '../src/cabinets/link.js';
import { planIsland, islandClearances } from '../src/cabinets/island.js';
import { findProduct, configureProduct } from '../src/catalog/catalog.js';
import { crossRunObstacles, blockedBy, freeStart, freeEnd, gapItems, cornerEndOf } from '../src/cabinets/crossrun.js';
import { firstFit } from './dragMove.js';
import {
  productBottom,
  createRun,
  placeCabinet,
  removeCabinet,
  moveCabinet,
  resizeCabinet,
  reshapeCabinet,
  mountCabinet,
  setApplianceSize,
  packLeft,
  analyzeGaps,
  quote,
} from '../src/cabinets/run.js';
import { planConflicts, describeConflict } from '../src/cabinets/planConflicts.js';
import { cabinetSchedule, openingSchedule } from '../src/cabinets/schedule.js';
import { exportProjectGlb } from '../src/export/projectExport.js';
import { buildRoomSurfaces, normalizeSurfaces } from '../src/cabinets/surfaces.js';
import { buildRoomTrim, normalizeTrim } from '../src/cabinets/roomTrim.js';
import { normalizeLocation, normalizeArch, buildArch, ARCH_KINDS } from '../src/arch/arch.js';
import { normalizeIrrigation } from '../src/landscape/irrigation.js';
import { normalizeLumberSettings } from '../src/arch/lumberList.js';
import { normalizeCosts } from '../src/arch/costReport.js';
import { normalizeEnergy } from '../src/arch/energy.js';
import { normalizeSite } from '../src/arch/terrain.js';
import { normalizeMaterials, materialById } from '../src/core/materials.js';
import { normalizeWallFraming } from '../src/arch/wallFraming.js';
import { normalizeSizeTables } from '../src/arch/sizeTables.js';
import { normalizeSheetSetup } from '../src/arch/annotations.js';
import { roomKey, propsFor, roomCentre, normalizeRoomProps } from '../src/arch/roomProps.js';
import { normalizeWallType, wallTypeById, typeThicknessFt, exteriorSides, allWallTypes } from '../src/arch/wallTypes.js';
import { normalizeFoundation } from '../src/arch/foundation.js';
import { stackLevels, nextElevation, basementElevation, splitElevation, normalizeLevel, DEFAULT_LEVEL_HEIGHT } from '../src/arch/levels.js';
import { buildArchNodes } from '../src/arch/archMesh.js';
import { installProblems } from '../src/cabinets/installChecks.js';
import { doorSwingProblems, aisleProblems } from '../src/cabinets/doorChecks.js';
import { kitchenWorkProblems } from '../src/cabinets/workTriangle.js';
import { applianceProblems } from '../src/cabinets/applianceCheck.js';
import { buildProjectCutList, normalizeShop, isShopItem, normalizeDesign, shopInput } from '../src/cabinets/shopCutList.js';
import { buildManufacturing } from '../src/cabinets/manufacturing.js';
import { normalizeQuote } from '../src/cabinets/quoteLines.js';
import { normalizeReference, placeReference, calibrateReference, REFERENCE_LIMITS } from '../src/core/references.js';
import { formatLength } from '../src/core/units.js';
import { feetToInches, inchesToFeet } from '../src/core/scale.js';
import { groupCentre, transformItem, transformPoint, itemPoints, arrangeMoves } from '../src/core/transform.js';
import { autoDimensions, AUTO_NAME } from '../src/arch/autoDims.js';
import { arcPoints } from '../src/core/arcWalls.js';
import { normalizeRevisions, normalizeLayerSets } from '../src/arch/annotations.js';
// the outline an object covers on the plan: a furniture piece's footprint (it is placed by its corner), else its own points
// the work triangle and the counter beside the sink and range (src/cabinets/workTriangle.js), one kitchen per level
function kitchenChecks(doc, runs) {
  const first = doc.project.levels[0]?.id,
    levelOfRun = (r) => (r.island ? r.levelId : doc.project.walls[r.wallId]?.level) ?? first,
    pieces = Object.values(doc.arch?.furniture ?? {}).map((f) => {
      const fp = ARCH_KINDS.furniture.plan(f).footprint ?? [];
      return {
        template: f.template,
        level: f.levelId || first,
        footprint: fp,
        x: fp.reduce((a, q) => a + q.x, 0) / (fp.length || 1),
        y: fp.reduce((a, q) => a + q.y, 0) / (fp.length || 1),
      };
    });
  return [...new Set(runs.map(levelOfRun))].flatMap((lv) => {
    const mine = pieces.filter((p) => p.level === lv && p.footprint.length),
      ranges = mine.filter((p) => p.template === 'range'),
      fridges = mine.filter((p) => p.template === 'refrigerator');
    // only a kitchen is checked: a level with a range or a refrigerator (so a bathroom vanity is not judged as a kitchen sink)
    if (!ranges.length && !fridges.length) return [];
    return kitchenWorkProblems(
      runs.filter((r) => levelOfRun(r) === lv),
      { ranges, fridges, underCounter: mine.filter((p) => p.template === 'dishwasher') },
    ).problems;
  });
}
const footprintOf = (kind, obj) => (kind === 'furniture' ? (ARCH_KINDS.furniture.plan(obj).footprint ?? itemPoints(obj)) : itemPoints(obj));
// after a mirror or turn, a piece placed by its corner is shifted so the middle of its footprint lands where the transform puts it
function settle(kind, before, after, t) {
  if (kind !== 'furniture' || (!t.mirror && !t.rotate)) return after;
  const want = transformPoint(groupCentre(footprintOf(kind, before)), t),
    got = groupCentre(footprintOf(kind, after));
  return { ...after, x: after.x + want.x - got.x, y: after.y + want.y - got.y };
}

export const DOCUMENT_FORMAT = 'designapp-document';
export const DOCUMENT_VERSION = 1;
const WALL_THICKNESS = 0.375,
  WALL_HEIGHT = 8,
  EPS = 1e-6;
// dormers stand on a roof: when the roof goes, they go
const dropOrphanDormers = (d) => {
  for (const kind of ['dormers', 'chimneys', 'skylights'])
    for (const [id, x] of Object.entries(d.arch[kind] ?? {})) if (!d.arch.roofs[x.roofId]) delete d.arch[kind][id];
};
// kept measurements stay on an item: when the wall, door, window or furniture piece goes, they go
const dropOrphanMeasures = (d) => {
  const has = { wall: (id) => d.project.walls[id], opening: (id) => d.project.openings[id], furniture: (id) => d.arch.furniture?.[id] };
  for (const [id, an] of Object.entries(d.arch.annotations ?? {}))
    if (an.kind === 'measure' && !has[an.target?.type]?.(an.target.id)) delete d.arch.annotations[id];
};
const levelHeight = (d, id) => d.project.levels.find((l) => l.id === id)?.height ?? WALL_HEIGHT;
const sameLevelWalls = (d, w) => Object.values(d.project.walls).filter((n) => (n.level ?? d.project.levels[0].id) === (w.level ?? d.project.levels[0].id));
const samePoint = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < EPS;

// an island's cabinets are saved under this key in doc.placements, as a wall's are under the wall id
export const islandKey = (id) => `isl_${id}`;
const pointIn = (q, P) => {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++)
    if (P[i].y > q.y !== P[j].y > q.y && q.x < ((P[j].x - P[i].x) * (q.y - P[i].y)) / (P[j].y - P[i].y) + P[i].x) c = !c;
  return c;
};
// what bounds the floor round an island: the walls of its level, the floor cabinets of the other runs, and the other islands' counters
function islandObstacles(doc, runs, ip) {
  const first = doc.project.levels[0]?.id,
    lv = ip.island.levelId || first,
    walls = Object.values(doc.project.walls).filter((w) => (w.level ?? first) === lv && wallLength(w) > 1e-6),
    out = walls.map((w) => wallFootprint(w));
  for (const r of runs) {
    if (r.island?.id === ip.island.id || (r.levelId ?? first) !== lv) continue;
    const { origin, dir } = r.link,
      n = { x: -dir.y, y: dir.x },
      at = (u, v) => ({ x: origin.x + inchesToFeet(dir.x * u + n.x * v), y: origin.y + inchesToFeet(dir.y * u + n.y * v) });
    if (r.island) {
      const o = planIsland(r.island);
      out.push(o.counter);
      continue;
    }
    for (const it of r.items.filter((i) => i.bottom === 0 || i.type === 'tall'))
      out.push([at(it.u, 0), at(it.u + it.width, 0), at(it.u + it.width, it.depth + 1.5), at(it.u, it.depth + 1.5)]); // to the counter edge
  }
  return out;
}

// Runs follow the room walls; saved cabinets are attached by wall id. Throws if a change would leave a cabinet
// outside its wall, inside a door or window, or on a wall that no longer bounds a room.
export function deriveView(doc, catalog) {
  // each level has its own walls, rooms and cabinets; wall and run ids are unique across levels, so saved cabinets still find their wall
  const allWalls = Object.values(doc.project.walls),
    allOpenings = Object.values(doc.project.openings);
  const levelList = doc.project.levels?.length ? doc.project.levels : [{ id: undefined }],
    firstLevel = levelList[0].id;
  const levelOfWall = (w) => (levelList.some((l) => l.id === w.level) ? w.level : firstLevel);
  const seen = new Map(),
    runs = [],
    rooms = [];
  for (const lv of levelList) {
    const walls = allWalls.filter((w) => levelOfWall(w) === lv.id),
      ids = new Set(walls.map((w) => w.id)),
      openings = allOpenings.filter((o) => ids.has(o.wallId));
    for (const room of detectRooms(walls)) {
      const roomIndex = rooms.length;
      rooms.push({ ...room, levelId: lv.id, key: roomKey(room), props: propsFor(doc.arch?.rooms, room, lv.id) ?? null });
      for (const r of createRunsForRoom(room, walls, openings, { createRun })) {
        const n = seen.get(r.wallId) ?? 0;
        seen.set(r.wallId, n + 1);
        const saved = n ? null : doc.placements[r.wallId];
        runs.push({ ...r, id: `run-${r.wallId}${n ? `-${n + 1}` : ''}`, roomIndex, levelId: lv.id, items: saved?.items ?? [], nextId: saved?.nextId ?? 1 });
      }
    }
  }
  // islands and peninsulas: a free-standing run each, with its cabinets saved under its own key (src/cabinets/island.js)
  const islandPlans = Object.values(doc.arch?.islands ?? {}).map((x) => planIsland(x));
  for (const ip of islandPlans) {
    const isl = ip.island,
      key = islandKey(isl.id),
      lvId = levelList.some((l) => l.id === isl.levelId) ? isl.levelId : firstLevel,
      roomIndex = rooms.findIndex((r) => r.levelId === lvId && pointIn({ x: isl.x, y: isl.y }, r.polygon)),
      saved = doc.placements[key];
    seen.set(key, 1);
    runs.push({
      ...createRun(`run-${key}`, key, isl.lengthIn),
      link: ip.link,
      openings: [],
      island: isl,
      roomIndex,
      levelId: lvId,
      items: saved?.items ?? [],
      nextId: saved?.nextId ?? 1,
    });
  }
  for (const [wallId, p] of Object.entries(doc.placements))
    if (p.items.length && !seen.has(wallId)) throw new Error(`Cabinets on wall ${wallId} would no longer face a room`);
  for (const run of runs)
    for (const it of run.items) {
      if (it.u < -EPS || it.u + it.width > run.lengthIn + EPS) throw new Error(`${it.sku} (${it.id}) does not fit the ${run.lengthIn.toFixed(1)}" wall`);
      for (const op of run.openings) {
        const hit = it.u < op.u + op.width - EPS && op.u < it.u + it.width - EPS && it.bottom < op.top - EPS && op.bottom < it.top - EPS;
        if (hit) throw new Error(`${it.sku} (${it.id}) collides with opening ${op.id}`);
      }
    }
  const conflicts = planConflicts(runs);
  const warnings = [...conflicts.map(describeConflict), ...runs.flatMap((r) => r.items.flatMap((i) => (i.warnings ?? []).map((w) => `${i.id}: ${w}`)))];
  // a blind corner standing flush in an inside corner must have its blind side toward that corner (R at the start of a wall, L at the end)
  for (const r of runs)
    for (const it of r.items) {
      const hand = it.corner?.kind === 'blind' && it.snapshot?.options?.hand,
        end = hand ? cornerEndOf(r, it) : null;
      if (end && (end === 'start' ? r.link.startKind : r.link.endKind) === 'inside' && hand !== (end === 'start' ? 'R' : 'L'))
        warnings.push(`${it.code ?? it.sku}: blind side faces away from the corner (use ${end === 'start' ? 'R' : 'L'} here)`);
    }
  warnings.push(
    ...doorSwingProblems(runs),
    ...aisleProblems(runs.filter((r) => !r.island)), // islands have their own clearance checks, all round
    ...islandPlans.flatMap((ip) => islandClearances(ip, islandObstacles(doc, runs, ip)).problems),
    ...applianceProblems(runs),
    ...kitchenChecks(doc, runs),
    ...installProblems(runs, { ceilings: new Map(runs.map((r) => [r.id, feetToInches(doc.project.walls[r.wallId]?.height ?? WALL_HEIGHT)])) }),
  );
  // nothing may stand taller than its wall
  runs.forEach((r, n) => {
    const ceiling = feetToInches(doc.project.walls[r.wallId]?.height ?? WALL_HEIGHT);
    for (const it of r.items)
      if (it.top > ceiling + 1e-6)
        warnings.push(
          `${it.code ?? it.sku} (wall ${n + 1}): ${(it.top - ceiling).toFixed(1)} in too tall, its top is at ${it.top} in and the wall is ${ceiling} in high`,
        );
  });
  // countertops and backsplash, when switched on; their problems are checks like any other
  const surfaces = doc.surfaces?.on ? buildRoomSurfaces(runs, doc.surfaces) : null;
  if (surfaces) warnings.push(...surfaces.problems.map((p) => `Countertop: ${p}`));
  // toe kick, end panels and crown, when switched on; the crown has to fit under each wall's ceiling
  const trim = doc.trim?.on
    ? buildRoomTrim(runs, doc.trim, { ceilings: new Map(runs.map((r) => [r.id, feetToInches(doc.project.walls[r.wallId]?.height ?? WALL_HEIGHT)])) })
    : null;
  if (trim) warnings.push(...trim.problems.map((p) => `Trim: ${p}`));
  // walls traced over a photo stay flagged until their length is typed in from a measurement
  const unverified = Object.values(doc.project.walls)
    .filter((w) => w.verified === false)
    .map((w) => ({ wallId: w.id, lengthFt: wallLength(w) }));
  for (const u of unverified)
    warnings.push(
      `A wall ${formatLength(u.lengthFt, 'imperial')} long was traced from a photo and has not been measured: measure it and type its length to confirm`,
    );
  const unverifiedOpenings = Object.values(doc.project.openings)
    .filter((o) => o.verified === false)
    .map((o) => ({ openingId: o.id, kind: o.kind, widthFt: o.width }));
  for (const u of unverifiedOpenings)
    warnings.push(
      `A ${u.kind} ${formatLength(u.widthFt, 'imperial')} wide was placed over a photo and has not been measured: measure it and type its size to confirm`,
    );
  // stairs, roofs, framing and the site; their problems are checks like any other
  const arch = buildArch(doc.arch ?? normalizeArch(), doc.project.levels, { walls: doc.project.walls, openings: doc.project.openings, rooms });
  warnings.push(...arch.problems);
  const schedule = cabinetSchedule(runs);
  // cabinets made in the shop get a cut list; the marks tie its lines back to the item list
  let cutList = null;
  if (runs.some((r) => r.items.some(isShopItem))) {
    const marks = new Map(schedule.rows.flatMap((row) => row.locations.split(' ').map((l) => [l.split(':')[1], row.mark])));
    cutList = buildProjectCutList(runs, doc.shop, { marks });
    warnings.push(...cutList.problems.map((p) => `Cut list: ${p}`));
  }
  const q = quote(runs);
  return {
    project: doc.project,
    rooms,
    runs,
    conflicts,
    warnings,
    quote: q,
    surfaces,
    trim,
    cutList,
    unverified,
    unverifiedOpenings,
    references: doc.references ?? [],
    quoteSettings: doc.quote ?? normalizeQuote(),
    arch,
    materials: doc.materials ?? normalizeMaterials(),
    schedule,
    openings: openingSchedule(doc.project.openings),
    gaps: Object.fromEntries(runs.map((r) => [r.id, analyzeGaps({ ...r, items: [...r.items, ...gapItems(r, runs)] })])),
  };
}

// Dimensions and leaders drawn to a wall corner follow it: each end within 1 ft of a corner that a wall edit moved shifts by the same amount
// (1 ft so an end placed on the outside face of the wall, half a wall thickness off the corner, still counts).
const wallCorners = (d) =>
  Object.values(d.project.walls).flatMap((w) => [
    [w.id, 'start', { ...w.start }],
    [w.id, 'end', { ...w.end }],
  ]);
function carryAnnotations(d, before) {
  const moves = [];
  for (const [id, key, p] of before) {
    const w = d.project.walls[id];
    if (w && Math.hypot(w[key].x - p.x, w[key].y - p.y) > 1e-9) moves.push({ from: p, dx: w[key].x - p.x, dy: w[key].y - p.y });
  }
  if (!moves.length) return;
  for (const an of Object.values(d.arch?.annotations ?? {}))
    for (const k of an.kind === 'measure' ? [] : ['a', 'b']) {
      const q = an[k];
      if (!q) continue;
      let best = null;
      for (const m of moves) {
        const dist = Math.hypot(q.x - m.from.x, q.y - m.from.y);
        if (dist <= 1 && (!best || dist < best.dist)) best = { ...m, dist };
      }
      if (best) an[k] = { x: q.x + best.dx, y: q.y + best.dy };
    }
}

export function createApp({ catalog, name = 'Untitled' } = {}) {
  if (!catalog) throw new Error('createApp needs a catalog');
  let doc = {
    project: createProject(name),
    placements: {},
    surfaces: normalizeSurfaces(),
    trim: normalizeTrim(),
    shop: normalizeShop(),
    references: [],
    quote: normalizeQuote(),
    arch: normalizeArch(),
    materials: normalizeMaterials(),
    openingLibrary: [],
  };
  // photo data URLs live here, not in the document, so the many snapshots of the undo history do not each copy megabytes
  const images = new Map();
  const derive = (d) => {
    setCustomOpeningTypes(d.openingLibrary);
    const v = deriveView(d, catalog);
    return { ...v, references: v.references.map((r) => ({ ...r, dataUrl: images.get(r.id) })) };
  };
  let view = derive(doc);
  // One linear timeline of snapshots; snapshot 0 is the starting state, every later one carries the label of the edit that made it.
  let timeline = [{ doc, view, label: 'Start' }],
    cursor = 0;
  const listeners = new Set();
  let activeId = null; // the level being drawn on: part of the view, not of the document, so it is not in the undo history
  const levelIn = (d) => (d.project.levels.some((l) => l.id === activeId) ? activeId : d.project.levels[0].id);
  const emit = () => listeners.forEach((f) => f(view));
  const show = (i) => {
    cursor = i;
    ({ doc, view } = timeline[i]);
    emit();
  };

  function commit(label, mutator) {
    const draft = structuredClone(doc);
    mutator(draft);
    const next = derive(draft);
    timeline = [...timeline.slice(0, cursor + 1), { doc: draft, view: next, label }];
    show(cursor + 1);
  }
  const runOf = (d, id) => {
    const r = deriveView(d, catalog).runs.find((x) => x.id === id);
    if (!r) throw new Error(`No run ${id}`);
    return r;
  };
  const context = (d, runId) => {
    const v = deriveView(d, catalog),
      run = v.runs.find((r) => r.id === runId);
    if (!run) throw new Error(`No run ${runId}`);
    return { run, runs: v.runs, obstacles: crossRunObstacles(run, v.runs) };
  };
  const probeOf = (sku, selection) => {
    const prod = findProduct(catalog, sku);
    if (!prod) throw new Error(`unknown sku ${sku}`);
    const bottom = productBottom(prod);
    return { width: selection.width, depth: selection.depth, bottom, top: bottom + selection.height };
  };
  const store = (d, run) => {
    d.placements[run.wallId] = { items: run.items, nextId: run.nextId };
  };

  return {
    get view() {
      return view;
    },
    get canUndo() {
      return cursor > 0;
    },
    get canRedo() {
      return cursor < timeline.length - 1;
    },
    get surfaceSettings() {
      return doc.surfaces;
    },
    get trimSettings() {
      return doc.trim;
    },
    get references() {
      return view.references;
    },
    get shopSettings() {
      return doc.shop;
    },
    get quoteSettings() {
      return doc.quote;
    },
    get history() {
      return { labels: timeline.slice(1).map((t) => t.label), position: cursor };
    },
    get catalog() {
      return catalog;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    // Rectangular room, walls drawn counter-clockwise from the origin so the room is on each wall's left.
    newRoom(width, depth, origin = { x: 0, y: 0 }) {
      if (!(width > 0 && depth > 0)) throw new Error('Room width and depth must be positive');
      commit('New room', (d) => {
        const { x, y } = origin;
        const pts = [
          { x, y },
          { x: x + width, y },
          { x: x + width, y: y + depth },
          { x, y: y + depth },
        ];
        pts.forEach((start, i) => {
          const id = newId('wall');
          d.project.walls[id] = { id, level: levelIn(d), start, end: pts[(i + 1) % 4], thickness: WALL_THICKNESS, height: levelHeight(d, levelIn(d)) };
        });
      });
    },

    // Draw walls from a chain of segments ({ start, end } in feet) as one history step.
    // type: a wall type id the new walls take (their thickness comes from its layers), as when a wall type is picked before drawing
    addWalls(segments, { fromPhoto = false, type: typeId = null } = {}) {
      commit('Draw walls', (d) => {
        if (!segments?.length) throw new Error('Nothing to draw');
        const wtype = typeId ? wallTypeById(d.arch.wallTypes, typeId) : null;
        if (typeId && !wtype) throw new Error(`No wall type "${typeId}"`);
        const existing = Object.values(d.project.walls).filter((w) => (w.level ?? d.project.levels[0].id) === levelIn(d));
        const same = (a, b) => (samePoint(a.start, b.start) && samePoint(a.end, b.end)) || (samePoint(a.start, b.end) && samePoint(a.end, b.start));
        const added = [];
        for (const seg of segments) {
          if (Math.hypot(seg.end.x - seg.start.x, seg.end.y - seg.start.y) < EPS) throw new Error('A wall cannot have zero length');
          if ([...existing, ...added].some((w) => same(w, seg))) throw new Error('A wall already exists between those points');
          const id = newId('wall');
          const wall = {
            id,
            level: levelIn(d),
            start: { ...seg.start },
            end: { ...seg.end },
            thickness: seg.thickness > 0 ? seg.thickness : WALL_THICKNESS,
            height: seg.height > 0 ? seg.height : levelHeight(d, levelIn(d)),
            ...(fromPhoto ? { source: 'photo', verified: false } : {}),
            ...(wtype ? { type: wtype.id, thickness: typeThicknessFt(wtype) } : {}),
          };
          added.push(wall);
          d.project.walls[id] = wall;
        }
      });
    },

    // A curved wall from a to b bulging `bulge` ft (+ to the left of a-to-b, plan +y up), built as a chain of short straight walls along
    // the arc (src/core/arcWalls.js) that keep the curve's settings, so it can be reshaped as one. Returns the curve's id.
    addCurvedWall(a, b, bulge, { type: typeId = null, thickness = null, height = null } = {}) {
      const pts = arcPoints(a, b, bulge),
        cid = newId('curve');
      commit('Draw curved wall', (d) => {
        const wtype = typeId ? wallTypeById(d.arch.wallTypes, typeId) : null;
        if (typeId && !wtype) throw new Error(`No wall type "${typeId}"`);
        const lv = levelIn(d);
        for (let i = 0; i + 1 < pts.length; i++) {
          const id = newId('wall');
          d.project.walls[id] = {
            id,
            level: lv,
            start: { ...pts[i] },
            end: { ...pts[i + 1] },
            thickness: wtype ? typeThicknessFt(wtype) : thickness > 0 ? thickness : WALL_THICKNESS,
            height: height > 0 ? height : levelHeight(d, lv),
            ...(wtype ? { type: wtype.id } : {}),
            curve: { id: cid, a: { ...a }, b: { ...b }, bulge, index: i, of: pts.length - 1 },
          };
        }
      });
      return cid;
    },
    // Reshape a curved wall: a new bulge (0 makes it straight); its type, thickness and height are kept. Refused with a door or window on it.
    setCurveBulge(curveId, bulge) {
      commit('Reshape curved wall', (d) => {
        const chain = Object.values(d.project.walls).filter((w) => w.curve?.id === curveId);
        if (!chain.length) throw new Error('That curved wall is not there any more');
        if (Object.values(d.project.openings).some((o) => chain.some((w) => w.id === o.wallId)))
          throw new Error('Move the doors and windows off the curved wall before reshaping it');
        const first = chain[0],
          { a, b } = first.curve,
          pts = arcPoints(a, b, bulge);
        for (const w of chain) delete d.project.walls[w.id];
        for (let i = 0; i + 1 < pts.length; i++) {
          const id = newId('wall');
          d.project.walls[id] = {
            ...structuredClone(first),
            id,
            start: { ...pts[i] },
            end: { ...pts[i + 1] },
            curve: pts.length > 2 ? { id: curveId, a, b, bulge, index: i, of: pts.length - 1 } : undefined,
          };
          if (!d.project.walls[id].curve) delete d.project.walls[id].curve;
        }
      });
    },

    // Change a wall's length by moving its far end. square (default): a wall that meets it at a right angle slides along with the end
    // and the wall joined at that wall's other end follows, so rectangles stay rectangles. square: false only drags the shared corner.
    resizeWall(id, length, { square = true } = {}) {
      commit('Wall length', (d) => {
        const w = d.project.walls[id];
        if (!w) throw new Error(`No wall ${id}`);
        if (!(length > 0)) throw new Error('Wall length must be positive');
        const cornersBefore = wallCorners(d);
        const walls = sameLevelWalls(d, w),
          old = wallLength(w),
          oldEnd = { ...w.end };
        const dir = { x: (w.end.x - w.start.x) / old, y: (w.end.y - w.start.y) / old };
        const end = { x: w.start.x + dir.x * length, y: w.start.y + dir.y * length };
        const delta = { x: end.x - oldEnd.x, y: end.y - oldEnd.y };
        const shift = (p) => ({ x: p.x + delta.x, y: p.y + delta.y });
        for (const n of walls) {
          if (n.id === id) continue;
          const atStart = samePoint(n.start, oldEnd),
            atEnd = samePoint(n.end, oldEnd);
          if (!atStart && !atEnd) continue;
          const nl = wallLength(n),
            perpendicular = nl > EPS && Math.abs((dir.x * (n.end.x - n.start.x)) / nl + (dir.y * (n.end.y - n.start.y)) / nl) < 1e-6;
          if (!square || !perpendicular) {
            if (atStart) n.start = { ...end };
            if (atEnd) n.end = { ...end };
            continue;
          }
          const farKey = atStart ? 'end' : 'start',
            oldFar = { ...n[farKey] };
          n.start = shift(n.start);
          n.end = shift(n.end);
          for (const m of walls) {
            if (m.id === id || m.id === n.id) continue;
            if (samePoint(m.start, oldFar)) m.start = { ...n[farKey] };
            if (samePoint(m.end, oldFar)) m.end = { ...n[farKey] };
          }
        }
        w.end = end;
        carryAnnotations(d, cornersBefore);
        if (w.verified === false) w.verified = true; // a length typed in from a measurement confirms a photo-traced wall
        for (const o of walls) {
          if (wallLength(o) < EPS) throw new Error('A wall would shrink to zero length');
          for (const op of Object.values(d.project.openings))
            if (op.wallId === o.id && !openingFits(o, op)) throw new Error(`Opening ${op.id} no longer fits wall ${o.id}`);
        }
      });
    },

    // Slide a wall sideways by `distance` feet (positive = toward the room it bounds, negative = away); walls joined to its ends follow.
    // { along: 'left' } measures the distance along the wall's own left-hand normal instead (what dragging its Move handle gives).
    moveWall(id, distance, { along = 'room' } = {}) {
      commit('Move wall', (d) => {
        const w = d.project.walls[id];
        if (!w) throw new Error(`No wall ${id}`);
        if (!Number.isFinite(distance)) throw new Error('Distance must be a number');
        const L = wallLength(w);
        let n = { x: -(w.end.y - w.start.y) / L, y: (w.end.x - w.start.x) / L };
        const room = along === 'room' ? detectRooms(sameLevelWalls(d, w)).find((r) => r.walls.includes(id)) : null;
        if (room) {
          const c = { x: room.polygon.reduce((a, p) => a + p.x, 0) / room.polygon.length, y: room.polygon.reduce((a, p) => a + p.y, 0) / room.polygon.length };
          const mid = { x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 };
          if ((c.x - mid.x) * n.x + (c.y - mid.y) * n.y < 0) n = { x: -n.x, y: -n.y };
        }
        const cornersBefore = wallCorners(d);
        const oldStart = { ...w.start },
          oldEnd = { ...w.end };
        const newStart = { x: oldStart.x + n.x * distance, y: oldStart.y + n.y * distance },
          newEnd = { x: oldEnd.x + n.x * distance, y: oldEnd.y + n.y * distance };
        for (const o of sameLevelWalls(d, w)) {
          if (o.id === id) continue;
          if (samePoint(o.start, oldStart)) o.start = { ...newStart };
          if (samePoint(o.end, oldStart)) o.end = { ...newStart };
          if (samePoint(o.start, oldEnd)) o.start = { ...newEnd };
          if (samePoint(o.end, oldEnd)) o.end = { ...newEnd };
        }
        w.start = newStart;
        w.end = newEnd;
        carryAnnotations(d, cornersBefore);
        for (const o of Object.values(d.project.walls)) {
          if (wallLength(o) < EPS) throw new Error('A wall would shrink to zero length');
          for (const op of Object.values(d.project.openings))
            if (op.wallId === o.id && !openingFits(o, op)) throw new Error(`Opening ${op.id} no longer fits wall ${o.id}`);
        }
      });
    },

    // Drag one end of a wall to a new point (feet): its length and angle change, and every wall on the same level that met it at that corner
    // moves its end with it, so the room stays closed (what dragging a wall's end handle does). Refused when a wall would vanish or an opening
    // would no longer fit.
    // keepSquare (the default): stretching a wall along its line slides the walls square to it, so a rectangle stays one; false: the
    // joined walls' ends just follow the point (the status bar's Square switch)
    moveWallEnd(id, which, to, { keepSquare = true } = {}) {
      commit('Move wall end', (d) => {
        const w = d.project.walls[id];
        if (!w) throw new Error(`No wall ${id}`);
        if (which !== 'start' && which !== 'end') throw new Error('Say which end: start or end');
        if (!Number.isFinite(to?.x) || !Number.isFinite(to?.y)) throw new Error('The new point needs x and y');
        const cornersBefore = wallCorners(d),
          old = { ...w[which] },
          p = { x: to.x, y: to.y },
          fixed = which === 'start' ? w.end : w.start,
          L0 = wallLength(w),
          dir = { x: (old.x - fixed.x) / L0, y: (old.y - fixed.y) / L0 },
          delta = { x: p.x - old.x, y: p.y - old.y },
          inLine = Math.abs(delta.x * dir.y - delta.y * dir.x) < 1e-9;
        const walls = sameLevelWalls(d, w);
        for (const o of walls) {
          if (o.id === id) continue;
          const atStart = samePoint(o.start, old),
            atEnd = samePoint(o.end, old);
          if (!atStart && !atEnd) continue;
          const ol = wallLength(o),
            perpendicular = ol > EPS && Math.abs((dir.x * (o.end.x - o.start.x)) / ol + (dir.y * (o.end.y - o.start.y)) / ol) < 1e-6;
          // stretching a wall along its own line: a wall square to it at that corner slides along (with the wall at its far end), so a
          // rectangle stays a rectangle; any other drag swings the joined wall's end to the new point
          if (keepSquare && inLine && perpendicular) {
            const farKey = atStart ? 'end' : 'start',
              oldFar = { ...o[farKey] };
            o.start = { x: o.start.x + delta.x, y: o.start.y + delta.y };
            o.end = { x: o.end.x + delta.x, y: o.end.y + delta.y };
            for (const m of walls) {
              if (m.id === id || m.id === o.id) continue;
              if (samePoint(m.start, oldFar)) m.start = { ...o[farKey] };
              if (samePoint(m.end, oldFar)) m.end = { ...o[farKey] };
            }
          } else {
            if (atStart) o.start = { ...p };
            if (atEnd) o.end = { ...p };
          }
        }
        w[which] = { ...p };
        carryAnnotations(d, cornersBefore);
        if (w.verified === false) w.verified = true;
        for (const o of sameLevelWalls(d, w)) {
          if (wallLength(o) < EPS) throw new Error('A wall would shrink to zero length');
          for (const op of Object.values(d.project.openings))
            if (op.wallId === o.id && !openingFits(o, op)) throw new Error(`A ${op.kind} would no longer fit its wall: move it first`);
        }
      });
    },

    // Split a wall in two at a point along it (feet from its start), as a break: both halves keep its type, height and level, and each
    // door or window goes with the half it stands in. Refused where an opening straddles the point or a half would be under 1 in.
    splitWall(id, at) {
      let created = null;
      commit('Split wall', (d) => {
        const w = d.project.walls[id];
        if (!w) throw new Error(`No wall ${id}`);
        const L = wallLength(w);
        if (!(at > inchesToFeet(1) && at < L - inchesToFeet(1))) throw new Error('Split a wall somewhere along it, not at its end');
        const ops = Object.values(d.project.openings).filter((o) => o.wallId === id);
        if (ops.some((o) => o.offset < at && o.offset + o.width > at)) throw new Error('A door or window is in the way: split the wall beside it');
        const mid = { x: w.start.x + ((w.end.x - w.start.x) * at) / L, y: w.start.y + ((w.end.y - w.start.y) * at) / L };
        const nid = newId('wall');
        d.project.walls[nid] = { ...structuredClone(w), id: nid, start: { ...mid }, end: { ...w.end } };
        w.end = { ...mid };
        for (const o of ops) if (o.offset >= at) Object.assign(o, { wallId: nid, offset: o.offset - at });
        created = nid;
      });
      return created;
    },

    // Copy, mirror or repeat a group: walls (with their doors and windows), furniture and any other drawn objects ({ kind, id }).
    // mirror 'x' flips left to right and 'y' top to bottom about the group's centre; each of `count` copies moves a further dx, dy.
    // inPlace mirrors (or moves) the group itself instead of copying it. Cabinets placed along walls are not copied. Returns the new ids.
    copyGroup({ walls = [], furniture = [], arch = [] } = {}, { dx = 0, dy = 0, mirror = null, rotate = 0, count = 1, inPlace = false } = {}) {
      const items = [...furniture.map((id) => ({ kind: 'furniture', id })), ...arch];
      const made = { walls: [], furniture: [], arch: [] };
      if (!walls.length && !items.length) throw new Error('Select something to copy first');
      const n = inPlace ? 1 : Math.max(1, Math.min(100, Math.round(Number(count) || 1)));
      commit(inPlace ? (mirror ? 'Mirror' : 'Move') : n > 1 ? `Copy ${n} times` : mirror ? 'Mirror copy' : 'Copy', (d) => {
        const ws = walls.map((id) => d.project.walls[id] ?? null),
          its = items.map((x) => ({ ...x, obj: d.arch[x.kind]?.[x.id] ?? null }));
        if (ws.some((w) => !w) || its.some((x) => !x.obj)) throw new Error('Some of the copied things are not there any more');
        const about = groupCentre([...ws.flatMap((w) => [w.start, w.end]), ...its.flatMap((x) => footprintOf(x.kind, x.obj))]);
        for (let k = 1; k <= n; k++) {
          const t = { dx: dx * k, dy: dy * k, mirror, rotate, about };
          for (const w of ws) {
            const next = transformItem(w, t);
            if (inPlace) {
              d.project.walls[w.id] = next;
              continue;
            }
            const wid = newId('wall');
            d.project.walls[wid] = { ...next, id: wid };
            made.walls.push(wid);
            for (const op of Object.values(d.project.openings).filter((o) => o.wallId === w.id)) {
              const oid = newId(op.kind ?? 'opening');
              d.project.openings[oid] = { ...structuredClone(op), id: oid, wallId: wid };
            }
          }
          for (const x of its) {
            const next = settle(x.kind, x.obj, transformItem(x.obj, t), t);
            if (inPlace) {
              d.arch[x.kind][x.id] = ARCH_KINDS[x.kind].normalize({ ...next, id: x.id });
              continue;
            }
            const nid = newId(x.kind.slice(0, -1));
            d.arch[x.kind][nid] = ARCH_KINDS[x.kind].normalize({ ...next, id: nid });
            if (x.kind === 'furniture') made.furniture.push(nid);
            else made.arch.push({ kind: x.kind, id: nid });
          }
        }
      });
      return made;
    },

    // Line up or spread out the selected objects (not walls), each moved as a whole: how is 'left', 'right', 'top', 'bottom', 'centerX',
    // 'centerY', 'distributeX' or 'distributeY' (see arrangeMoves in src/core/transform.js)
    arrangeGroup({ furniture = [], arch = [] } = {}, how) {
      const items = [...furniture.map((id) => ({ kind: 'furniture', id })), ...arch];
      if (items.length < (String(how).startsWith('distribute') ? 3 : 2))
        throw new Error(String(how).startsWith('distribute') ? 'Select three or more objects to spread out' : 'Select two or more objects to line up');
      commit(String(how).startsWith('distribute') ? 'Distribute' : 'Align', (d) => {
        const objs = items.map((x) => d.arch[x.kind]?.[x.id]);
        if (objs.some((o) => !o)) throw new Error('Some of the selected things are not there any more');
        const boxes = items.map((x, i) => {
          const pts = footprintOf(x.kind, objs[i]),
            xs = pts.map((p) => p.x),
            ys = pts.map((p) => p.y);
          return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
        });
        arrangeMoves(boxes, how).forEach((m, i) => {
          const x = items[i];
          d.arch[x.kind][x.id] = ARCH_KINDS[x.kind].normalize({ ...transformItem(objs[i], m), id: x.id });
        });
      });
    },
    // Dimension strings for the active level, worked out from its walls, doors, windows and rooms (src/arch/autoDims.js); running it
    // again replaces the ones it made before and leaves the ones drawn by hand. Returns how many it made.
    autoDimension(opts = {}) {
      let made = 0;
      commit('Automatic dimensions', (d) => {
        const lv = levelIn(d),
          ground = d.project.levels[0].id,
          walls = Object.values(d.project.walls).filter((w) => (w.level ?? ground) === lv),
          ids = new Set(walls.map((w) => w.id)),
          rooms = (view.rooms ?? []).filter((r) => (r.levelId ?? ground) === lv);
        for (const [id, a] of Object.entries(d.arch.annotations ?? {})) if (a.name === AUTO_NAME && (a.levelId || ground) === lv) delete d.arch.annotations[id];
        const dims = autoDimensions({ walls, openings: Object.values(d.project.openings).filter((o) => ids.has(o.wallId)), rooms, levelId: lv }, opts);
        for (const a of dims) {
          const id = newId('annotation');
          d.arch.annotations[id] = ARCH_KINDS.annotations.normalize({ ...a, id });
        }
        made = dims.length;
      });
      return made;
    },
    // Delete walls (one or several, as one step): their doors, windows and the cabinets placed along them go with them.
    removeWalls(ids) {
      const list = [].concat(ids);
      if (!list.length) return;
      commit(list.length > 1 ? `Delete ${list.length} walls` : 'Delete wall', (d) => {
        for (const id of list) {
          if (!d.project.walls[id]) throw new Error(`No wall ${id}`);
          delete d.project.walls[id];
          delete d.placements[id];
          for (const op of Object.values(d.project.openings)) if (op.wallId === id) delete d.project.openings[op.id];
        }
        dropOrphanMeasures(d);
      });
    },

    // Wall height (feet), for one wall or several
    setWallHeight(ids, height) {
      if (!(height > 0.5 && height < 60)) throw new Error('Wall height must be between 6 in and 60 ft');
      commit('Wall height', (d) => {
        for (const id of [].concat(ids)) {
          const w = d.project.walls[id];
          if (!w) throw new Error(`No wall ${id}`);
          w.height = height;
          for (const op of Object.values(d.project.openings))
            if (op.wallId === id && !openingFits(w, op)) throw new Error(`A ${op.kind} would no longer fit under the top of the wall`);
        }
      });
    },

    // type: an id from the door and window library (src/core/openingLibrary.js); it gives the size to start from and how the opening is drawn
    addOpening(wallId, kind, offset, width, height, sill, type) {
      commit(`Add ${kind}`, (d) => {
        const wall = d.project.walls[wallId];
        if (!wall) throw new Error(`No wall ${wallId}`);
        const lib = type ? typeDefaults(type) : null;
        if (type && (!lib || openingType(type).kind !== kind)) throw new Error(`"${type}" is not a ${kind} type`);
        const p = lib ?? OPENING_PRESETS[kind];
        if (!p) throw new Error(`Unknown opening kind "${kind}"`);
        const op = {
          id: newId('op'),
          wallId,
          kind,
          offset,
          ...(lib ? { type: lib.type } : {}),
          width: width ?? p.width,
          height: height ?? p.height,
          sill: sill ?? p.sill,
          ...(wall.verified === false ? { source: 'photo', verified: false } : {}),
        };
        if (!(op.width > 0 && op.height > 0)) throw new Error('Opening size must be positive');
        const why = openingProblem(wall, op);
        if (why) throw new Error(why);
        d.project.openings[op.id] = op;
      });
    },
    // Slide a door or window along its wall to a new offset (feet from the wall's start). It may not leave the wall, overlap another opening or run into a cabinet.
    moveOpening(id, offset) {
      commit('Move opening', (d) => {
        const op = d.project.openings[id];
        if (!op) throw new Error(`No opening ${id}`);
        const wall = d.project.walls[op.wallId],
          next = { ...op, offset };
        if (!Number.isFinite(offset)) throw new Error('The position must be a number');
        if (!openingFits(wall, next)) throw new Error('The opening would run off the wall');
        for (const o of Object.values(d.project.openings))
          if (o.id !== id && o.wallId === op.wallId && offset < o.offset + o.width - EPS && o.offset < offset + op.width - EPS)
            throw new Error(`The ${op.kind} would overlap another opening`);
        d.project.openings[id] = next;
      });
    },
    // A door or window put on a photo-traced wall stays flagged until it is measured: type its real size, or confirm it as it is.
    resizeOpening(id, { width, height, sill } = {}) {
      commit('Resize opening', (d) => {
        const op = d.project.openings[id];
        if (!op) throw new Error(`No opening ${id}`);
        const next = { ...op, width: width ?? op.width, height: height ?? op.height, sill: sill ?? op.sill };
        if (![next.width, next.height].every((n) => Number.isFinite(n) && n > 0) || !Number.isFinite(next.sill) || next.sill < 0)
          throw new Error('The size must be positive numbers');
        if (!openingFits(d.project.walls[op.wallId], next)) throw new Error('The opening would not fit the wall');
        for (const o of Object.values(d.project.openings))
          if (o.id !== id && o.wallId === op.wallId && next.offset < o.offset + o.width - EPS && o.offset < next.offset + next.width - EPS)
            throw new Error(`The ${op.kind} would overlap another opening`);
        if (next.verified === false) next.verified = true;
        d.project.openings[id] = next;
      });
    },
    // Change a door or window to another library type (it takes the type's size) or set how it is drawn: hinge ('start' or 'end' of the wall), swing ('left' or 'right' of the wall's direction), mark.
    updateOpening(id, change = {}) {
      commit('Change opening', (d) => {
        const op = d.project.openings[id];
        if (!op) throw new Error(`No opening ${id}`);
        const next = { ...op };
        if (change.type !== undefined) {
          const t = openingType(change.type);
          if (!t || t.kind !== op.kind) throw new Error(`"${change.type}" is not a ${op.kind} type`);
          Object.assign(next, { type: t.id, width: t.width, height: t.height, sill: t.sill });
          if (next.verified === false) next.verified = true;
        }
        if (change.hinge !== undefined) {
          if (!['start', 'end'].includes(change.hinge)) throw new Error('The hinge is at the start or the end of the wall');
          next.hinge = change.hinge;
        }
        if (change.swing !== undefined) {
          if (!['left', 'right'].includes(change.swing)) throw new Error('A door swings to the left or the right of the wall');
          next.swing = change.swing;
        }
        if (change.mark !== undefined) next.mark = String(change.mark).slice(0, 8);
        if (change.outside !== undefined) {
          if (!['left', 'right'].includes(change.outside)) throw new Error('A bay projects to the left or the right of the wall direction');
          next.outside = change.outside;
        }
        for (const k of ['casing', 'casingOut'])
          if (change[k] !== undefined) {
            if (change[k] && change[k] !== 'none' && !casingById(change[k])) throw new Error(`Unknown casing "${change[k]}"`);
            if (!change[k] || change[k] === 'none') delete next[k];
            else next[k] = change[k];
          }
        const wall = d.project.walls[op.wallId];
        if (!openingFits(wall, next)) throw new Error('The opening would not fit the wall');
        for (const o of Object.values(d.project.openings))
          if (o.id !== id && o.wallId === op.wallId && next.offset < o.offset + o.width - EPS && o.offset < next.offset + next.width - EPS)
            throw new Error(`The ${op.kind} would overlap another opening`);
        d.project.openings[id] = next;
      });
    },
    confirmOpening(id) {
      commit('Confirm opening measurement', (d) => {
        const o = d.project.openings[id];
        if (!o) throw new Error(`No opening ${id}`);
        if (o.verified === false) o.verified = true;
      });
    },
    removeOpening(id) {
      commit('Delete opening', (d) => {
        if (!d.project.openings[id]) throw new Error(`No opening ${id}`);
        delete d.project.openings[id];
        dropOrphanMeasures(d);
      });
    },

    // Without u the cabinet goes at the next free spot along the wall, stepping past cabinets that stand on a neighbouring wall.
    place(runId, sku, selection, u) {
      commit(`Place ${sku}`, (d) => {
        const { run, obstacles } = context(d, runId);
        let at = u;
        if (at === undefined) {
          at = firstFit(run, probeOf(sku, selection), obstacles);
          if (at === null) {
            // no room: the usual errors (too wide, overlaps) come from placeCabinet; otherwise a corner cabinet on the next wall is in the way
            const fallback = placeCabinet(run, catalog, sku, selection, { openings: run.openings });
            const it = fallback.items.find((i) => i.id === `${run.id}-${run.nextId}`),
              hit = blockedBy(obstacles, it);
            throw new Error(hit ? `${sku} does not fit: ${hit.sku} on the next wall is in the way` : `${sku} does not fit on this wall`);
          }
        }
        store(d, placeCabinet(run, catalog, sku, selection, { u: at, openings: run.openings }));
      });
    },

    // Flush against one end of the wall ('start' or 'end'), pulled back from any cabinet on a neighbouring wall that is in the way.
    placeFlush(runId, sku, selection, end = 'start') {
      commit(`Place ${sku}`, (d) => {
        const { run, obstacles } = context(d, runId),
          probe = probeOf(sku, selection);
        const at = end === 'end' ? freeEnd(obstacles, probe, run.lengthIn - selection.width) : freeStart(obstacles, probe, 0);
        store(d, placeCabinet(run, catalog, sku, selection, { u: at, openings: run.openings }));
      });
    },

    // Several cabinets and appliance pieces as one step (the kitchen layout). A cabinet that does not fit where it is asked for is left out and named in the
    // list this returns; the others still go in. cabinets: [{ runId, sku, selection, u }]; pieces: furniture props.
    placeMany(label, cabinets, pieces = []) {
      const skipped = [];
      commit(label, (d) => {
        for (const c of cabinets) {
          try {
            const { run, obstacles } = context(d, c.runId);
            const hit = blockedBy(obstacles, { ...probeOf(c.sku, c.selection), u: c.u });
            if (hit) throw new Error(`${hit.sku} on the next wall is in the way`);
            store(d, placeCabinet(run, catalog, c.sku, c.selection, { u: c.u, openings: run.openings }));
          } catch (e) {
            skipped.push(`${c.sku} (${c.selection.width} in): ${e.message}`);
          }
        }
        for (const p of pieces) {
          const id = newId('furniture');
          d.arch.furniture[id] = ARCH_KINDS.furniture.normalize({ levelId: levelIn(d), ...p, id });
        }
        if (cabinets.length && skipped.length === cabinets.length && !pieces.length) throw new Error(`Nothing fitted: ${skipped[0]}`);
      });
      return skipped;
    },

    // A corner cabinet goes into an inside corner of this wall (either end, or the one named). Refused where there is no inside
    // corner, or something already stands in that corner.
    placeCorner(runId, sku, selection, end) {
      commit(`Place ${sku}`, (d) => {
        const prod = findProduct(catalog, sku);
        if (!prod?.corner) throw new Error(`${sku} is not a corner cabinet`);
        const { run, obstacles } = context(d, runId),
          reasons = [];
        for (const e of end ? [end] : ['start', 'end']) {
          if ((e === 'start' ? run.link.startKind : run.link.endKind) !== 'inside') {
            reasons.push({ none: true, text: `There is no inside corner at the ${e} of this wall` });
            continue;
          }
          // standing in the room facing the wall, the start of a run is on your right: a blind side facing the corner is R at the start, L at the end
          let sel = selection;
          if (prod.corner.kind === 'blind' && prod.options?.hand) {
            const need = e === 'start' ? 'R' : 'L';
            if (sel.options?.hand === undefined) sel = { ...sel, options: { ...sel.options, hand: need } };
            else if (sel.options.hand !== need) {
              reasons.push({ text: `${sku}: the blind side must face the corner (use ${need} at the ${e} of a wall)` });
              continue;
            }
          }
          const u = e === 'start' ? 0 : run.lengthIn - sel.width;
          const hit = blockedBy(obstacles, { ...probeOf(sku, sel), u });
          if (hit) {
            reasons.push({ text: `${hit.sku} already stands in that corner` });
            continue;
          }
          try {
            return store(d, placeCabinet(run, catalog, sku, sel, { u, openings: run.openings }));
          } catch (err) {
            reasons.push({ text: err.message });
          }
        }
        if (reasons.every((r) => r.none)) throw new Error(end ? reasons[0].text : 'This wall has no inside corner for a corner cabinet');
        throw new Error(reasons.find((r) => !r.none).text);
      });
    },

    // Fill every gap of 3/4 in to 3 in along the wall with a filler from the catalog, matching the neighbouring cabinet.
    addFillers(runId, { maxFiller = 3, minFiller = 0.75 } = {}) {
      const result = { placed: 0, skipped: [] };
      commit('Add fillers', (d) => {
        const v = deriveView(d, catalog);
        let run = v.runs.find((r) => r.id === runId);
        if (!run) throw new Error(`No run ${runId}`);
        const gaps = analyzeGaps({ ...run, items: [...run.items, ...gapItems(run, v.runs)] }, { maxFiller, minFiller }).filter((g) => g.status === 'filler');
        const fillers = catalog.products.filter((p) => p.type === 'filler' && p.status === 'active');
        for (const g of gaps) {
          const floor = g.layer === 'floor',
            same = run.items.filter((i) => (i.bottom === 0) === floor);
          const nb = same.find((i) => Math.abs(i.u + i.width - g.u) < 1e-6) ?? same.find((i) => Math.abs(i.u - (g.u + g.width)) < 1e-6);
          if (!nb) {
            result.skipped.push(`No cabinet beside the ${g.width.toFixed(2)}" ${g.layer} gap at ${g.u.toFixed(1)}"`);
            continue;
          }
          const width = Math.floor(g.width * 16 + 1e-9) / 16;
          let done = false;
          for (const f of fillers) {
            const sel = {
              width,
              height: nb.top - nb.bottom,
              depth: nb.depth,
              options: Object.fromEntries(
                Object.entries(f.options ?? {}).map(([k, vals]) => [k, vals.includes(nb.snapshot.options[k]) ? nb.snapshot.options[k] : vals[0]]),
              ),
            };
            if (!configureProduct(catalog, f.sku, sel).valid) continue;
            try {
              run = placeCabinet(run, catalog, f.sku, sel, { u: g.u, mount: floor ? 'floor' : 'wall', mountHeight: nb.bottom, openings: run.openings });
              result.placed++;
              done = true;
              break;
            } catch (err) {
              result.skipped.push(err.message);
            }
          }
          if (!done) result.skipped.push(`No filler in the catalog fits the ${g.width.toFixed(2)}" gap at ${g.u.toFixed(1)}"`);
        }
        if (!result.placed) throw new Error(result.skipped[0] ?? `No gaps between ${minFiller}" and ${maxFiller}" need fillers`);
        store(d, run);
      });
      return result;
    },

    remove(runId, itemId) {
      commit('Delete cabinet', (d) => store(d, removeCabinet(runOf(d, runId), itemId)));
    },
    move(runId, itemId, u) {
      commit('Move cabinet', (d) => {
        const run = runOf(d, runId);
        store(d, moveCabinet(run, itemId, u, run.openings));
      });
    },
    // Carry a cabinet to the same or another wall at position u (inches); returns its id there (it changes when the wall does).
    moveTo(fromRunId, itemId, toRunId, u) {
      let placedId = itemId;
      commit('Move cabinet', (d) => {
        const src = runOf(d, fromRunId),
          item = src.items.find((i) => i.id === itemId);
        if (!item) throw new Error(`No cabinet ${itemId}`);
        if (fromRunId === toRunId) {
          store(d, moveCabinet(src, itemId, u, src.openings));
          return;
        }
        const dst = runOf(d, toRunId);
        const selection = { width: item.width, height: item.top - item.bottom, depth: item.depth, options: item.snapshot.options };
        placedId = `${dst.id}-${dst.nextId}`;
        const placed = placeCabinet(dst, catalog, item.sku, selection, {
          u,
          mountHeight: item.bottom,
          mount: item.bottom > 0 ? 'wall' : 'floor',
          openings: dst.openings,
        });
        if (item.design) placed.items = placed.items.map((i) => (i.id === placedId ? { ...i, design: item.design } : i)); // the designer's choices travel with the cabinet
        store(d, removeCabinet(src, itemId));
        store(d, placed);
      });
      return placedId;
    },
    // The designer: set the front layout and construction of a shop-built cabinet (see effectiveDesign), or pass null to go back to its catalog options.
    // A design the cabinet cannot be built with is refused.
    setDesign(runId, itemId, design) {
      commit(design ? 'Design cabinet' : 'Reset cabinet design', (d) => {
        const run = runOf(d, runId),
          item = run.items.find((i) => i.id === itemId);
        if (!item) throw new Error(`No cabinet ${itemId}`);
        if (!isShopItem(item)) throw new Error('Only shop-built cabinets can be designed');
        const start = findProduct(catalog, item.sku)?.design; // going back means the product's own starting design, if it has one
        const next = design
          ? { ...item, design: normalizeDesign(design, { type: item.type }) }
          : start
            ? { ...item, design: structuredClone(start) }
            : (({ design: _drop, ...rest }) => rest)(item);
        buildManufacturing(shopInput(next, d.shop));
        store(d, { ...run, items: run.items.map((i) => (i.id === itemId ? next : i)) });
      });
    },
    // The size of the appliance for an oven or microwave cabinet's cut-out ({ width, height } inches, or null)
    setAppliance(runId, itemId, size) {
      commit(size ? 'Appliance size' : 'Clear appliance size', (d) => {
        const run = runOf(d, runId);
        store(d, setApplianceSize(run, itemId, size));
      });
    },
    // Hang a wall cabinet at another height (inches from the floor to its bottom edge)
    setMount(runId, itemId, bottom) {
      commit('Mount height', (d) => {
        const run = runOf(d, runId);
        store(d, mountCabinet(run, itemId, bottom, run.openings));
      });
    },
    // Change a cabinet's width, height and/or depth in one step (sizes the catalog offers).
    reshape(runId, itemId, dims) {
      commit('Resize cabinet', (d) => {
        const run = runOf(d, runId);
        store(d, reshapeCabinet(run, catalog, itemId, dims, run.openings));
      });
    },
    resize(runId, itemId, width) {
      commit('Resize cabinet', (d) => {
        const run = runOf(d, runId);
        store(d, resizeCabinet(run, catalog, itemId, width, run.openings));
      });
    },
    pack(runId) {
      commit('Pack left', (d) => store(d, packLeft(runOf(d, runId))));
    },

    // Countertop and backsplash settings (see SURFACE_DEFAULTS): partial changes are merged, nested backsplash included.
    setSurfaces(change) {
      const merged = normalizeSurfaces({ ...doc.surfaces, ...change, backsplash: { ...doc.surfaces.backsplash, ...(change.backsplash ?? {}) } });
      const only = Object.keys(change).length === 1 && 'on' in change;
      commit(only ? (merged.on ? 'Countertops on' : 'Countertops off') : 'Countertop settings', (d) => {
        d.surfaces = merged;
      });
    },

    // Toe kick, end panel and crown settings (see TRIM_SETTINGS): partial changes are merged, nested parts included.
    // Stairs, roofs, floor framing: add one, change it, remove it. A change is checked as a whole (the engines report problems as checks, they do not throw).
    addArch(kind, props = {}) {
      if (!ARCH_KINDS[kind]) throw new Error(`Unknown kind "${kind}"`);
      const id = newId(kind.slice(0, -1));
      commit(`Add ${ARCH_KINDS[kind].label.toLowerCase()}`, (d) => {
        d.arch[kind][id] = ARCH_KINDS[kind].normalize({ levelId: levelIn(d), ...props, id });
      });
      return id;
    },
    updateArch(kind, id, change) {
      commit(`Change ${ARCH_KINDS[kind]?.label.toLowerCase() ?? kind}`, (d) => {
        const cur = d.arch[kind]?.[id];
        if (!cur) throw new Error(`No ${kind.slice(0, -1)} ${id}`);
        d.arch[kind][id] = ARCH_KINDS[kind].normalize({ ...cur, ...change, id });
      });
    },
    removeArch(kind, id) {
      commit(`Delete ${ARCH_KINDS[kind]?.label.toLowerCase() ?? kind}`, (d) => {
        if (!d.arch[kind]?.[id]) throw new Error(`No ${kind.slice(0, -1)} ${id}`);
        delete d.arch[kind][id];
        if (kind === 'islands') delete d.placements[islandKey(id)]; // its cabinets go with it
        dropOrphanDormers(d);
        dropOrphanMeasures(d);
      });
    },
    // Keep measurements on items (walls, doors and windows, furniture): they stay drawn after the selection moves on and follow the item.
    // targets: [{type:'wall'|'opening'|'furniture', id}]. An item that already has them is left alone. Returns the ids of the new ones.
    keepMeasurements(targets) {
      const list = [].concat(targets).filter((t) => t && ['wall', 'opening', 'furniture'].includes(t.type));
      const made = [];
      commit(list.length > 1 ? `Keep measurements on ${list.length} items` : 'Keep measurements', (d) => {
        const has = { wall: (id) => d.project.walls[id], opening: (id) => d.project.openings[id], furniture: (id) => d.arch.furniture?.[id] };
        for (const t of list) {
          if (!has[t.type](t.id)) throw new Error(`No ${t.type} ${t.id}`);
          if (Object.values(d.arch.annotations).some((a) => a.kind === 'measure' && a.target?.type === t.type && a.target.id === t.id)) continue;
          const id = newId('annotation');
          d.arch.annotations[id] = ARCH_KINDS.annotations.normalize({ id, kind: 'measure', target: { type: t.type, id: t.id }, levelId: levelIn(d) });
          made.push(id);
        }
      });
      return made;
    },
    // Remove the kept measurements from items (all of them when no targets are given)
    clearMeasurements(targets) {
      const list = targets === undefined ? null : [].concat(targets);
      commit('Remove kept measurements', (d) => {
        for (const [id, a] of Object.entries(d.arch.annotations ?? {}))
          if (a.kind === 'measure' && (!list || list.some((t) => t.type === a.target?.type && t.id === a.target.id))) delete d.arch.annotations[id];
      });
    },
    // the items that have kept measurements, as [{type,id}]
    measuredItems() {
      return Object.values(doc.arch?.annotations ?? {})
        .filter((a) => a.kind === 'measure' && a.target)
        .map((a) => ({ ...a.target }));
    },
    // The site: survey points, contour interval, building pad. Partial changes are merged.
    // where the site is (latitude, longitude, true north on the plan), or null to forget it
    setLocation(loc) {
      commit('Site location', (d) => {
        d.arch.location = loc === null ? null : normalizeLocation({ ...(d.arch.location ?? {}), ...loc });
        if (loc !== null && !d.arch.location) throw new Error('Type a latitude from -90 to 90 and a longitude from -180 to 180');
      });
    },
    // the irrigation system: static pressure, supply flow, meter loss, peak ET, zone names and plant types; partial changes merge, null forgets it
    setIrrigation(change) {
      commit('Irrigation system', (d) => {
        d.arch.irrigation = change === null ? null : normalizeIrrigation({ ...(d.arch.irrigation ?? {}), ...change });
      });
    },
    // how the lumber list packs cuts: stock lengths, kerf, longest usual board, precut studs; partial changes merge
    setLumber(change) {
      commit('Lumber list settings', (d) => {
        d.arch.lumber = normalizeLumberSettings({ ...(d.arch.lumber ?? {}), ...change });
      });
    },
    // the cost report's rates and price book; prices merge by key (a key set to null is forgotten), prices: null clears the book
    setCosts(change) {
      commit('Cost report settings', (d) => {
        const cur = normalizeCosts(d.arch.costs);
        const prices = change?.prices === null ? {} : { ...cur.prices, ...(change?.prices ?? {}) };
        for (const [k, v] of Object.entries(prices)) if (v === null) delete prices[k];
        d.arch.costs = normalizeCosts({ ...cur, ...change, prices });
      });
    },
    // the energy code settings: climate zone and U-factors; U-factors merge
    setEnergy(change) {
      commit('Energy settings', (d) => {
        const cur = normalizeEnergy(d.arch.energy);
        d.arch.energy = normalizeEnergy({ ...cur, ...change, u: { ...cur.u, ...(change?.u ?? {}) } });
      });
    },
    // save a layer set: a name and which layers a plan view shows; returns its id (the plan view id is 'set:' + id)
    saveLayerSet(name, show) {
      const id = newId('layers');
      commit('Save layer set', (d) => {
        if (!String(name ?? '').trim()) throw new Error('Give the layer set a name');
        d.arch.layerSets = normalizeLayerSets({ ...(d.arch.layerSets ?? {}), [id]: { name, show } });
      });
      return id;
    },
    removeLayerSet(id) {
      commit('Remove layer set', (d) => {
        const next = { ...(d.arch.layerSets ?? {}) };
        delete next[id];
        d.arch.layerSets = next;
      });
    },
    // a drawing revision: numbered after the last; the latest shows in every title block and the list on the cover
    addRevision({ date = '', description = '', by = '' } = {}) {
      let number = 0;
      commit('Add revision', (d) => {
        const cur = normalizeRevisions(d.arch.revisions);
        number = (cur.at(-1)?.number ?? 0) + 1;
        d.arch.revisions = normalizeRevisions([...cur, { number, date, description, by }]);
      });
      return number;
    },
    removeRevision(number) {
      commit('Remove revision', (d) => {
        d.arch.revisions = normalizeRevisions(d.arch.revisions).filter((r) => r.number !== Number(number));
      });
    },
    // load tracing on or off
    setLoadPath(on) {
      commit(on ? 'Trace loads' : 'Stop tracing loads', (d) => {
        d.arch.loadPath = !!on;
      });
    },
    // mark an inside wall bearing, or not
    toggleBearing(wallId) {
      commit('Bearing wall', (d) => {
        const b = { ...(d.arch.bearing ?? {}) };
        if (b[wallId]) delete b[wallId];
        else b[wallId] = true;
        d.arch.bearing = b;
      });
    },
    // draw the plants as they will be this many years after planting (0: as planted)
    setGrowthYears(years) {
      commit('Plant growth', (d) => {
        d.arch.growthYears = Math.min(100, Math.max(0, Math.round(Number(years) || 0)));
      });
    },
    setSite(change) {
      commit('Change site', (d) => {
        d.arch.site = normalizeSite({ ...d.arch.site, ...change });
      });
    },
    get arch() {
      return doc.arch;
    },
    // Door and window types imported from a maker's catalog (CSV, see src/core/openingCatalog.js) are kept in the project file. Importing again replaces types with the same id.
    get openingLibrary() {
      return doc.openingLibrary ?? [];
    },
    importOpeningTypes(types) {
      const clean = (types ?? []).map(normalizeOpeningType).filter(Boolean);
      if (!clean.length) throw new Error('There is nothing to import');
      commit('Import door and window catalog', (d) => {
        const ids = new Set(clean.map((x) => x.id));
        d.openingLibrary = [...(d.openingLibrary ?? []).filter((x) => !ids.has(x.id)), ...clean];
      });
      return clean.length;
    },
    removeOpeningCatalog(group) {
      commit('Remove door and window catalog', (d) => {
        const n = (d.openingLibrary ?? []).length;
        d.openingLibrary = (d.openingLibrary ?? []).filter((x) => x.group !== group);
        if (d.openingLibrary.length === n) throw new Error(`No catalog "${group}"`);
      });
    },
    // Materials: a default for each kind of surface (categories: see MATERIAL_CATEGORIES) and a different one for a single wall, roof or stair. An empty id clears it.
    get materials() {
      return doc.materials;
    },
    setMaterialDefault(category, id) {
      commit('Materials', (d) => {
        const m = normalizeMaterials(d.materials);
        if (id) {
          if (!materialById(id)) throw new Error(`Unknown material ${id}`);
          m.defaults[category] = id;
        } else delete m.defaults[category];
        d.materials = normalizeMaterials(m);
      });
    },
    // all the defaults at once (one undo step): { wall: 'brick-red', roof: 'metal-grey', ... }; a missing or empty category goes back to plain colours
    setMaterialDefaults(defaults) {
      commit('Materials', (d) => {
        const m = normalizeMaterials({ defaults, overrides: d.materials?.overrides });
        d.materials = m;
      });
    },
    setMaterialFor(kind, id, materialId) {
      commit('Material', (d) => {
        const m = normalizeMaterials(d.materials);
        if (materialId) {
          if (!materialById(materialId)) throw new Error(`Unknown material ${materialId}`);
          m.overrides[`${kind}:${id}`] = materialId;
        } else delete m.overrides[`${kind}:${id}`];
        d.materials = normalizeMaterials(m);
      });
    },
    // Wall framing and the foundation: switch on and set the sizes. Partial changes are merged.
    setWallFraming(change) {
      commit(
        change.on !== undefined && Object.keys(change).length === 1 ? (change.on ? 'Wall framing on' : 'Wall framing off') : 'Wall framing settings',
        (d) => {
          d.arch.wallFraming = normalizeWallFraming({ ...d.arch.wallFraming, ...change });
        },
      );
    },
    // wall types (src/arch/wallTypes.js): a wall made of layers takes the total as its thickness. setWallType(ids, typeId) gives those walls the type (null: back to a plain wall of its present thickness);
    // setWallTypes({ exterior, interior, levelId }) types every outside wall and every inside wall of a level (or of all levels) at once, the outside being the side with no room beyond it.
    setWallType(ids, typeId) {
      commit('Wall type', (d) => {
        const type = typeId ? wallTypeById(d.arch.wallTypes, typeId) : null;
        if (typeId && !type) throw new Error(`No wall type "${typeId}"`);
        for (const id of [].concat(ids)) {
          const w = d.project.walls[id];
          if (!w) throw new Error(`No wall ${id}`);
          if (type) {
            w.type = type.id;
            w.thickness = typeThicknessFt(type);
          } else delete w.type;
        }
      });
    },
    setWallTypes({ exterior = null, interior = null, levelId = null } = {}) {
      commit('Wall types', (d) => {
        const ex = exterior ? wallTypeById(d.arch.wallTypes, exterior) : null,
          inn = interior ? wallTypeById(d.arch.wallTypes, interior) : null;
        if ((exterior && !ex) || (interior && !inn)) throw new Error('Unknown wall type');
        const levelFirst = d.project.levels[0]?.id,
          walls = Object.values(d.project.walls).filter((w) => !levelId || (w.level ?? levelFirst) === levelId);
        const sides = exteriorSides(walls, view.rooms);
        for (const w of walls) {
          const isExt = sides.get(w.id) !== null && sides.get(w.id) !== undefined,
            type = isExt ? ex : inn;
          if (type) {
            w.type = type.id;
            w.thickness = typeThicknessFt(type);
          }
        }
      });
    },
    addWallType(def) {
      const t = normalizeWallType({ ...def, id: newId('wtype') });
      if (!t.layers.length) throw new Error('A wall type needs at least one layer');
      commit('Add wall type', (d) => {
        d.arch.wallTypes[t.id] = t;
      });
      return t.id;
    },
    get wallTypeList() {
      return allWallTypes(doc.arch.wallTypes);
    },
    // properties of a room (name, use, floor finish, ceiling): kept under the room's key (see src/arch/roomProps.js); an empty change list clears them
    setRoomProps(key, change) {
      commit('Room properties', (d) => {
        const room = view.rooms.find((r) => r.key === key);
        if (!room) throw new Error('That room is not there any more');
        const cur = propsFor(d.arch.rooms, room, room.levelId) ?? {},
          c = roomCentre(room),
          next = normalizeRoomProps({ ...cur, ...change, cx: c.x, cy: c.y, levelId: room.levelId });
        for (const [k, v] of Object.entries(d.arch.rooms)) if (v === cur) delete d.arch.rooms[k];
        d.arch.rooms[key] = next;
      });
    },
    // Playground products from a CSV catalog; importing again replaces products with the same model number
    importPlayCatalog(products) {
      commit(`Import ${products.length} playground products`, (d) => {
        const keep = (d.arch.playCatalog ?? []).filter((p) => !products.some((q) => q.model === p.model));
        d.arch.playCatalog = [...keep, ...products];
      });
    },
    get playCatalog() {
      return doc.arch?.playCatalog ?? [];
    },
    setSheetSetup(change) {
      commit('Sheet setup', (d) => {
        d.arch.sheet = normalizeSheetSetup({ ...d.arch.sheet, ...change });
      });
    },
    setSizeTables(change) {
      commit('Size tables', (d) => {
        d.arch.tables = normalizeSizeTables({ ...d.arch.tables, ...change });
      });
    },
    setFoundation(change) {
      commit(change.on !== undefined && Object.keys(change).length === 1 ? (change.on ? 'Foundation on' : 'Foundation off') : 'Foundation settings', (d) => {
        d.arch.foundation = normalizeFoundation({ ...d.arch.foundation, ...change });
      });
    },

    // ---- levels (storeys). The level being drawn on is part of the view, not the document.
    get levels() {
      return stackLevels(doc.project.levels);
    },
    get activeLevel() {
      return levelIn(doc);
    },
    setActiveLevel(id) {
      if (!doc.project.levels.some((l) => l.id === id)) throw new Error(`No level ${id}`);
      activeId = id;
      emit();
    },
    // A new level goes on top of the highest. copyWalls puts a copy of the walls (not the doors, windows or cabinets) of the level below on it, which is how most houses are drawn.
    addLevel({ name, height, copyWalls = false, position = 'above' } = {}) {
      if (!['above', 'basement', 'split'].includes(position)) throw new Error('A level goes above, below (a basement) or half a storey above (a split level)');
      const id = newId('lvl');
      commit('Add level', (d) => {
        const stack = stackLevels(d.project.levels),
          below = stack.at(-1),
          lowest = stack[0],
          ref = position === 'basement' ? lowest : below;
        const h = height ?? ref?.height ?? DEFAULT_LEVEL_HEIGHT,
          ft = ref?.floorThickness;
        const elevation =
          position === 'basement'
            ? basementElevation(d.project.levels, h, ft)
            : position === 'split'
              ? splitElevation(d.project.levels)
              : nextElevation(d.project.levels);
        const count = stack.length + 1;
        d.project.levels.push(
          normalizeLevel({
            id,
            name: name || (position === 'basement' ? 'Basement' : position === 'split' ? `Split level ${count}` : `Level ${count}`),
            elevation,
            height: h,
            floorThickness: ft,
            kind: position === 'basement' ? 'basement' : 'floor',
          }),
        );
        const from = position === 'basement' ? lowest : below;
        if (copyWalls && from)
          for (const w of Object.values(d.project.walls).filter((x) => (x.level ?? d.project.levels[0].id) === from.id)) {
            const wid = newId('wall');
            d.project.walls[wid] = { ...structuredClone(w), id: wid, level: id, height: h };
          }
      });
      activeId = id;
      emit();
      return id;
    },
    updateLevel(id, change) {
      commit('Change level', (d) => {
        const i = d.project.levels.findIndex((l) => l.id === id);
        if (i < 0) throw new Error(`No level ${id}`);
        const next = normalizeLevel({ ...d.project.levels[i], ...change, id });
        if (change.height !== undefined) {
          const was = normalizeLevel(d.project.levels[i]).height;
          for (const w of Object.values(d.project.walls))
            if ((w.level ?? d.project.levels[0].id) === id && Math.abs((w.height ?? was) - was) < 1e-9) w.height = next.height;
        } // walls that were as tall as the level follow it
        d.project.levels[i] = next;
      });
    },
    // Removing a level takes its walls, doors, windows, cabinets, stairs and framing with it; the lowest level cannot be removed.
    removeLevel(id) {
      commit('Delete level', (d) => {
        const i = d.project.levels.findIndex((l) => l.id === id);
        if (i < 0) throw new Error(`No level ${id}`);
        if (d.project.levels.length === 1) throw new Error('A project needs at least one level');
        const first = d.project.levels[0].id === id ? d.project.levels[1].id : d.project.levels[0].id;
        const gone = new Set(
          Object.values(d.project.walls)
            .filter((w) => (w.level ?? d.project.levels[0].id) === id)
            .map((w) => w.id),
        );
        for (const wid of gone) {
          delete d.project.walls[wid];
          delete d.placements[wid];
        }
        for (const [oid, o] of Object.entries(d.project.openings)) if (gone.has(o.wallId)) delete d.project.openings[oid];
        for (const kind of Object.keys(ARCH_KINDS))
          for (const [aid, a] of Object.entries(d.arch[kind]))
            if (a.levelId === id) {
              delete d.arch[kind][aid];
              if (kind === 'islands') delete d.placements[islandKey(aid)];
            }
        dropOrphanDormers(d);
        d.project.levels.splice(i, 1);
        if (!d.project.levels.some((l) => l.id === first)) throw new Error('No level left');
      });
      if (activeId === id) activeId = null;
      emit();
    },
    setTrim(change) {
      const part = (k) => ({ ...doc.trim[k], ...(change[k] ?? {}) });
      const merged = normalizeTrim({ ...doc.trim, ...change, toeKick: part('toeKick'), endPanels: part('endPanels'), crown: part('crown') });
      const only = Object.keys(change).length === 1 && 'on' in change;
      commit(only ? (merged.on ? 'Trim on' : 'Trim off') : 'Trim settings', (d) => {
        d.trim = merged;
      });
    },

    // Shop prices and sheet size for the cut list (see SHOP_DEFAULTS): partial changes are merged, nested prices included.
    setShop(change) {
      const merged = normalizeShop({
        ...doc.shop,
        ...change,
        sheet: { ...doc.shop.sheet, ...(change.sheet ?? {}) },
        prices: {
          ...doc.shop.prices,
          ...(change.prices ?? {}),
          sheets: { ...doc.shop.prices.sheets, ...(change.prices?.sheets ?? {}) },
          hardware: { ...doc.shop.prices.hardware, ...(change.prices?.hardware ?? {}) },
        },
      });
      commit('Shop prices', (d) => {
        d.shop = merged;
      });
    },

    // ---- reference photos (see src/core/references.js)
    addReference({ name, dataUrl, widthPx, heightPx }) {
      if (doc.references.length >= REFERENCE_LIMITS.maxCount) throw new Error(`A project keeps at most ${REFERENCE_LIMITS.maxCount} photos`);
      const id = newId('photo'),
        pts = Object.values(doc.project.walls).flatMap((w) => [w.start, w.end]);
      const centre = pts.length
        ? {
            x: (Math.min(...pts.map((p) => p.x)) + Math.max(...pts.map((p) => p.x))) / 2,
            y: (Math.min(...pts.map((p) => p.y)) + Math.max(...pts.map((p) => p.y))) / 2,
          }
        : { x: 8, y: 6 };
      const ref = placeReference({ id, name, dataUrl, widthPx, heightPx }, centre);
      images.set(id, ref.dataUrl);
      const { dataUrl: _d, ...meta } = ref;
      try {
        commit('Add photo', (d) => {
          d.references.push(meta);
        });
      } catch (e) {
        images.delete(id);
        throw e;
      }
      return id;
    },
    updateReference(id, change) {
      commit('Photo settings', (d) => {
        const i = d.references.findIndex((r) => r.id === id);
        if (i < 0) throw new Error(`No photo ${id}`);
        const moving = ['cx', 'cy', 'rotation', 'feetPerPixel'].some((k) => k in change);
        if (d.references[i].locked && moving) throw new Error('The photo is locked: unlock it to move, turn or scale it');
        const { dataUrl: _d, ...meta } = normalizeReference({ ...d.references[i], ...change, dataUrl: images.get(id) });
        d.references[i] = meta;
      });
    },
    // Set the photo's scale: two points in the plan (feet) that are `distanceFt` apart on the real thing.
    calibrateReference(id, a, b, distanceFt) {
      commit('Calibrate photo', (d) => {
        const i = d.references.findIndex((r) => r.id === id);
        if (i < 0) throw new Error(`No photo ${id}`);
        if (d.references[i].locked) throw new Error('The photo is locked: unlock it to calibrate it');
        const { dataUrl: _d, ...meta } = normalizeReference(calibrateReference({ ...d.references[i], dataUrl: images.get(id) }, a, b, distanceFt));
        d.references[i] = meta;
      });
    },
    removeReference(id) {
      commit('Remove photo', (d) => {
        if (!d.references.some((r) => r.id === id)) throw new Error(`No photo ${id}`);
        d.references = d.references.filter((r) => r.id !== id);
      });
    },
    // Mark a photo-traced wall as checked against a tape measure without changing its length.
    confirmWall(id) {
      commit('Confirm wall measurement', (d) => {
        const w = d.project.walls[id];
        if (!w) throw new Error(`No wall ${id}`);
        if (w.verified === false) w.verified = true;
      });
    },

    // Quote settings: who it is for, markup, discount, tax and notes (see quoteLines.js). Partial changes are merged.
    setQuote(change) {
      const merged = normalizeQuote({ ...doc.quote, ...change });
      commit('Quote settings', (d) => {
        d.quote = merged;
      });
    },

    undo() {
      if (cursor === 0) return false;
      show(cursor - 1);
      return true;
    },
    redo() {
      if (cursor === timeline.length - 1) return false;
      show(cursor + 1);
      return true;
    },
    // Jump to the state after `position` edits (0 = the starting state).
    goTo(position) {
      if (!Number.isInteger(position) || position < 0 || position > timeline.length - 1) throw new Error(`History position out of range: ${position}`);
      show(position);
    },

    save() {
      return JSON.stringify(
        {
          format: DOCUMENT_FORMAT,
          version: DOCUMENT_VERSION,
          project: doc.project,
          placements: doc.placements,
          surfaces: doc.surfaces,
          trim: doc.trim,
          shop: doc.shop,
          quote: doc.quote,
          arch: doc.arch,
          materials: doc.materials,
          openingLibrary: doc.openingLibrary,
          references: doc.references.map((r) => ({ ...r, dataUrl: images.get(r.id) })),
        },
        null,
        2,
      );
    },
    load(text) {
      const raw = JSON.parse(text);
      if (raw.format !== DOCUMENT_FORMAT) throw new Error('Not a Design app file');
      if (raw.version > DOCUMENT_VERSION) throw new Error('File is from a newer version of the app');
      const next = {
        project: migrate(raw.project),
        placements: raw.placements ?? {},
        surfaces: normalizeSurfaces(raw.surfaces ?? {}),
        trim: normalizeTrim(raw.trim ?? {}),
        shop: normalizeShop(raw.shop ?? {}),
        references: [],
        quote: normalizeQuote(raw.quote ?? {}),
        arch: normalizeArch(raw.arch ?? {}),
        materials: normalizeMaterials(raw.materials ?? {}),
        openingLibrary: (raw.openingLibrary ?? []).map(normalizeOpeningType).filter(Boolean),
      };
      images.clear();
      for (const r of raw.references ?? []) {
        const { dataUrl, ...meta } = normalizeReference(r);
        images.set(meta.id, dataUrl);
        next.references.push(meta);
      }
      const nextView = derive(next);
      timeline = [{ doc: next, view: nextView, label: 'Start' }];
      show(0);
    },

    // site: false leaves the survey terrain, the retaining walls and the pad out, for a viewer such as Twinmotion that has its own landscape
    exportGlb({ site = true } = {}) {
      const w = Object.values(doc.project.walls);
      return exportProjectGlb(doc.project, {
        roomProps: doc.arch.rooms,
        wallTypes: doc.arch.wallTypes,
        runs: view.runs,
        surfaces: view.surfaces,
        trim: view.trim,
        materials: doc.materials,
        openingParts: true,
        extraNodes: buildArchNodes(view.arch, {
          levels: doc.project.levels,
          ceilingHeightFt: w.length ? Math.max(...w.map((x) => x.height ?? WALL_HEIGHT)) : WALL_HEIGHT,
        }).filter((n) => site || !/terrain|retaining/.test(n.extras?.kind ?? '')),
      });
    },
  };
}
