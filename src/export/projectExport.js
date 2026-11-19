// Whole-project export: walls (with openings found through opening.wallId), floors, optional ceilings and cabinets, as glTF nodes.
// Project units are feet (as in commands.js and openings.js); the glTF writer takes inches, so wall and slab meshes are scaled by 12.
// Cabinet runs (from createRunsForRoom) are passed as options.runs or kept in project.runs; they are already in inches.
// options.cornerCheck: 'warn' (default) reports cabinets from different runs that occupy the same floor space in warnings and conflicts,
// 'error' throws instead, 'off' skips the check.
import { buildOpeningParts } from './openingMesh.js';
import { applyMaterials, materialFor, materialById } from '../core/materials.js';
import { propsFor } from '../arch/roomProps.js';
import { wallTypeById, layerPieces, exteriorSides } from '../arch/wallTypes.js';
import { detectRooms } from '../core/rooms.js';
import { buildFloor, buildCeiling } from '../core/slabs.js';
import { OPENING_PRESETS } from '../core/openings.js';
import { INCHES_PER_FOOT } from '../core/scale.js';
import { buildWallMesh } from './wallMesh.js';
import { buildSlabMesh } from './slabMesh.js';
import { buildCabinetNodes } from './cabinetMesh.js';
import { planConflicts, describeConflict } from '../cabinets/planConflicts.js';
import { buildGlb } from './gltf.js';
import { buildSurfaceNodes, buildTrimNodes } from './surfaceMesh.js';
import { createCodeRegistry, labelElement } from '../core/codeRefs.js';

const FEET_TO_INCHES = INCHES_PER_FOOT,
  TOL = 1e-6;
const CORNER_CHECKS = ['warn', 'error', 'off'];
const scaleMesh = (m, k) => ({ ...m, positions: m.positions.map((x) => x * k) });
const samePt = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < TOL;

export function openingsByWall(project, warnings = []) {
  const byWall = new Map();
  let legacy = 0;
  for (const op of Object.values(project.openings ?? {})) {
    const wallId = op.wallId ?? op.wall;
    if (op.wallId === undefined && op.wall !== undefined) legacy++;
    if (!wallId) throw new Error(`Opening ${op.id ?? '?'} has no wallId`);
    if (!project.walls?.[wallId]) throw new Error(`Opening ${op.id ?? '?'} refers to missing wall ${wallId}`);
    const preset = OPENING_PRESETS[op.kind] ?? {};
    const full = { ...op, width: op.width ?? preset.width, height: op.height ?? preset.height, sill: op.sill ?? preset.sill ?? 0 };
    byWall.set(wallId, [...(byWall.get(wallId) ?? []), full]);
  }
  if (legacy) warnings.push(`${legacy} opening(s) use the old "wall" field instead of "wallId"`);
  return byWall;
}

// At a corner shared by exactly two non-parallel walls, the wall with the lower id is lengthened by half the other wall's thickness.
export function cornerExtensions(walls) {
  const ext = new Map(walls.map((w) => [w.id, { extendStart: 0, extendEnd: 0 }]));
  const ends = [];
  walls.forEach((w) => {
    ends.push({ w, at: w.start, which: 'extendStart' }, { w, at: w.end, which: 'extendEnd' });
  });
  for (const e of ends) {
    const group = ends.filter((o) => samePt(o.at, e.at));
    if (group.length !== 2 || group[0] !== e) continue;
    const [a, b] = group;
    const da = { x: a.w.end.x - a.w.start.x, y: a.w.end.y - a.w.start.y },
      db = { x: b.w.end.x - b.w.start.x, y: b.w.end.y - b.w.start.y };
    const sin = (da.x * db.y - da.y * db.x) / (Math.hypot(da.x, da.y) * Math.hypot(db.x, db.y));
    if (Math.abs(sin) < 1e-6 || a.w.id === b.w.id) continue;
    const [lo, hi] = a.w.id < b.w.id ? [a, b] : [b, a];
    ext.get(lo.w.id)[lo.which] = hi.w.thickness / 2;
  }
  return ext;
}

// which part of the building a node of the architecture (roofs, site, decks) belongs to, as a group in the exported scene
const archGroup = (kind = '') =>
  /roof|gable|dormer|chimney|skylight/i.test(kind)
    ? 'Roof'
    : /terrain|site|retaining|pad/i.test(kind)
      ? 'Site'
      : /deck/i.test(kind)
        ? 'Deck'
        : /furniture/i.test(kind)
          ? 'Furniture'
          : /foundation|footing|slab|stem|basement/i.test(kind)
            ? 'Foundation'
            : /stair/i.test(kind)
              ? 'Stairs'
              : /framing|stud|joist|rafter|beam/i.test(kind)
                ? 'Framing'
                : 'Other';
export function buildProjectNodes(
  project,
  {
    roomProps = {},
    wallTypes = {},
    registry = createCodeRegistry(),
    corners = true,
    floors = true,
    ceilings = false,
    floorThickness = 0.5,
    ceilingThickness = 0.1,
    ceilingHeight,
    runs,
    cabinetDetail = 'parts',
    cornerCheck = 'warn',
    surfaces,
    trim,
    extraNodes = [],
    materials = null,
    openingParts = false,
  } = {},
) {
  if (project.units && project.units !== 'imperial') throw new Error('Only imperial (feet) projects can be exported so far');
  if (!CORNER_CHECKS.includes(cornerCheck)) throw new Error(`cornerCheck must be one of ${CORNER_CHECKS.join(', ')}`);
  const warnings = [],
    nodes = [],
    unlabeled = new Set(),
    conflicts = [];
  const opMap = openingsByWall(project, warnings);
  const allRuns = runs ?? (Array.isArray(project.runs) ? project.runs : Object.values(project.runs ?? {}));
  const label = (kind, id, extra = {}) => {
    const l = labelElement(registry, { kind, id });
    if (!l.refs.length) unlabeled.add(kind);
    return { kind, id, codeRefs: l.labels, needsVerification: l.needsVerification, ...extra };
  };
  const levels = project.levels?.length ? project.levels : [{ id: undefined, name: 'Level 1', elevation: 0 }];
  const known = new Set(levels.map((l) => l.id));
  for (const run of allRuns) if (!known.has(run.levelId ?? levels[0].id)) throw new Error(`Run ${run.id ?? '?'} refers to missing level ${run.levelId}`);
  for (const level of levels) {
    const walls = Object.values(project.walls ?? {}).filter((w) => w.level === level.id || (levels.length === 1 && !w.level));
    const ext = corners ? cornerExtensions(walls) : new Map(),
      sides = walls.some((x) => wallTypeById(wallTypes, x.type))
        ? exteriorSides(
            walls,
            detectRooms(walls).map((r) => ({ ...r, levelId: level.id })),
          )
        : null;
    for (const w of walls) {
      const ops = opMap.get(w.id) ?? [];
      let mesh;
      try {
        mesh = buildWallMesh({ ...w, baseElevation: w.baseElevation ?? level.elevation ?? 0 }, ops, ext.get(w.id));
      } catch (e) {
        throw new Error(`Wall ${w.id}: ${e.message}`);
      }
      const openings = ops.map((o) => ({ id: o.id ?? null, kind: o.kind, codeRefs: labelElement(registry, { kind: o.kind }).labels }));
      ops.forEach((o) => {
        if (!labelElement(registry, { kind: o.kind }).refs.length) unlabeled.add(o.kind);
      });
      const wtype = wallTypeById(wallTypes, w.type);
      if (wtype && sides) {
        // a wall made of layers: up to three pieces (outside finish, structure, inside finish), each with its own material
        const L2 = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y),
          nx = -(w.end.y - w.start.y) / L2,
          ny = (w.end.x - w.start.x) / L2;
        const used = new Map();
        for (const pc of layerPieces(wtype, sides.get(w.id))) {
          const shifted = {
            ...w,
            start: { x: w.start.x + nx * pc.offset, y: w.start.y + ny * pc.offset },
            end: { x: w.end.x + nx * pc.offset, y: w.end.y + ny * pc.offset },
            thickness: pc.thickness,
            baseElevation: w.baseElevation ?? level.elevation ?? 0,
          };
          let pm;
          try {
            pm = buildWallMesh(shifted, ops, ext.get(w.id));
          } catch (e) {
            throw new Error(`Wall ${w.id}: ${e.message}`);
          }
          const own = pc.role === 'outer' ? materialFor(materials, 'wall', w.id) : null,
            mat = own ?? materialById(pc.material),
            what = pc.role === 'outer' ? 'outside' : pc.role === 'inner' ? 'inside' : 'structure';
          const nth = (used.get(what) ?? 0) + 1;
          used.set(what, nth);
          nodes.push({
            group: level.name,
            name: `Wall ${w.id} ${what}${nth > 1 ? ` ${nth}` : ''}`,
            mesh: scaleMesh(pm, FEET_TO_INCHES),
            color: mat?.color ?? [0.9, 0.9, 0.88, 1],
            ...(mat
              ? {
                  material: {
                    id: mat.id,
                    name: mat.name,
                    pattern: mat.pattern,
                    roughness: mat.roughness,
                    metalness: mat.metalness,
                    scale: mat.scale,
                    hex: mat.hex,
                  },
                }
              : {}),
            extras: label('wall', w.id, {
              level: level.name,
              layer: what + (nth > 1 ? ` ${nth}` : ''),
              layers: pc.name,
              ...(pc.role === 'core' ? { openings } : {}),
            }),
          });
        }
      } else
        nodes.push({
          group: level.name,
          name: `Wall ${w.id}`,
          mesh: scaleMesh(mesh, FEET_TO_INCHES),
          color: [0.9, 0.9, 0.88, 1],
          extras: label('wall', w.id, { level: level.name, openings }),
        });
      if (openingParts)
        for (const o of ops)
          for (const part of buildOpeningParts(w, o, level.elevation ?? 0)) {
            const positions = [],
              indices = [];
            for (const m of part.mesh) {
              const base = positions.length / 3;
              positions.push(...m.positions);
              for (const i of m.indices) indices.push(i + base);
            }
            nodes.push({
              group: level.name,
              name: `${part.name} ${o.id ?? ''}`.trim(),
              mesh: scaleMesh({ positions, indices }, FEET_TO_INCHES),
              color: part.color,
              extras: { kind: `opening-${part.name}`, id: o.id ?? `${w.id}-${o.offset}`, wall: w.id, level: level.name },
            });
          }
    }
    const levelRuns = allRuns.filter((r) => (r.levelId ?? levels[0].id) === level.id);
    for (const run of levelRuns) {
      let cabs;
      try {
        cabs = buildCabinetNodes(run, { elevation: level.elevation ?? 0, detail: cabinetDetail });
      } catch (e) {
        throw new Error(`Run ${run.id ?? '?'}: ${e.message}`);
      }
      for (const c of cabs)
        nodes.push({ group: level.name, name: c.name, mesh: c.mesh, color: c.color, extras: label('cabinet', c.itemId, { level: level.name, ...c.extras }) });
    }
    if (cornerCheck !== 'off') {
      const found = planConflicts(levelRuns).map((c) => ({ ...c, level: level.name }));
      if (found.length && cornerCheck === 'error')
        throw new Error(`Cabinets overlap:\n- ${found.map((c) => `${level.name}: ${describeConflict(c)}`).join('\n- ')}`);
      for (const c of found) warnings.push(`${level.name}: ${describeConflict(c)}`);
      conflicts.push(...found);
    }
    if (!floors && !ceilings) continue;
    const rooms = detectRooms(walls);
    rooms.forEach((room, i) => {
      const base = level.elevation ?? 0;
      if (floors) {
        const slab = buildFloor(room, { thickness: floorThickness, elevation: base });
        const rp = propsFor(roomProps, room, level.id),
          fm = rp?.floor ? materialById(rp.floor) : null;
        nodes.push({
          group: level.name,
          name: `Floor ${rp?.name || `${level.name} ${i + 1}`}`,
          mesh: scaleMesh(buildSlabMesh(slab), FEET_TO_INCHES),
          color: fm?.color ?? [0.6, 0.55, 0.5, 1],
          ...(fm
            ? { material: { id: fm.id, name: fm.name, pattern: fm.pattern, roughness: fm.roughness, metalness: fm.metalness, scale: fm.scale, hex: fm.hex } }
            : {}),
          extras: label('floor', `${level.name}-${i + 1}`, { area: room.area, ...(rp?.name ? { room: rp.name } : {}) }),
        });
      }
      if (ceilings) {
        const h = ceilingHeight ?? Math.min(...room.walls.map((id) => project.walls[id].height));
        const c = buildCeiling(room, { height: h, thickness: ceilingThickness });
        const slab = { ...c, bottomElevation: c.bottomElevation + base, topElevation: c.topElevation + base };
        nodes.push({
          group: level.name,
          name: `Ceiling ${level.name} ${i + 1}`,
          mesh: scaleMesh(buildSlabMesh(slab), FEET_TO_INCHES),
          color: [0.95, 0.95, 0.95, 1],
          extras: label('ceiling', `${level.name}-${i + 1}`, { area: room.area }),
        });
      }
    });
  }
  // countertop slabs and backsplash strips from buildRoomSurfaces (options.surfaces)
  for (const n of buildSurfaceNodes(surfaces)) nodes.push({ name: n.name, mesh: n.mesh, color: n.color, extras: label(n.extras.kind, n.extras.id, n.extras) });
  // end panels and crown from buildRoomTrim (options.trim)
  for (const n of buildTrimNodes(trim)) nodes.push({ name: n.name, mesh: n.mesh, color: n.color, extras: label(n.extras.kind, n.extras.id, n.extras) });
  if (!nodes.length) throw new Error('Project has nothing to export');
  nodes.push(...extraNodes.map((n) => (n.group ? n : { ...n, group: archGroup(n.extras?.kind) }))); // stairs, roofs, framing and terrain, built by src/arch/archMesh.js
  return { nodes: applyMaterials(nodes, materials), warnings, unlabeled: [...unlabeled].sort(), conflicts };
}

export function exportProjectGlb(project, opts = {}) {
  const { nodes, warnings, unlabeled, conflicts } = buildProjectNodes(project, opts);
  const count = (k) => new Set(nodes.filter((n) => n.extras.kind === k).map((n) => n.extras.id)).size;
  return {
    glb: buildGlb(nodes, { generator: 'designapp' }),
    warnings,
    unlabeled,
    conflicts,
    counts: {
      walls: count('wall'),
      floors: count('floor'),
      ceilings: count('ceiling'),
      cabinets: count('cabinet'),
      ...(opts.surfaces ? { countertops: count('countertop'), backsplashes: count('backsplash') } : {}),
      ...(opts.trim ? { endPanels: count('endpanel'), crownBoards: count('crown') } : {}),
    },
  };
}
