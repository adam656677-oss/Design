// @ts-check
import { buildWallJoins } from '../core/joins.js';
import { validateOpenings } from '../core/openings.js';
import { feetToInches } from '../core/scale.js';
import { buildSlabMesh } from './slabMesh.js';
import { buildProjectNodes, openingsByWall } from './projectExport.js';
import { buildGlb } from './gltf.js';

const EPS = 1e-9;
const area = (p) =>
  Math.abs(
    p.reduce((s, a, i) => {
      const b = p[(i + 1) % p.length];
      return s + a.x * b.y - b.x * a.y;
    }, 0),
  ) / 2;
function clip(poly, uAt, edge, greater) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length];
    const da = (uAt(a) - edge) * (greater ? 1 : -1);
    const db = (uAt(b) - edge) * (greater ? 1 : -1);
    const insideA = da >= 0,
      insideB = db >= 0;
    if (insideA) out.push(a);
    if (insideA !== insideB) {
      const t = da / (da - db);
      out.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
    }
  }
  const clean = out.filter((p, i) => i === 0 || Math.hypot(p.x - out[i - 1].x, p.y - out[i - 1].y) > EPS);
  if (clean.length > 1 && Math.hypot(clean[0].x - clean.at(-1).x, clean[0].y - clean.at(-1).y) <= EPS) clean.pop();
  return clean;
}
function mergeMesh(target, source) {
  const offset = target.positions.length / 3;
  for (const v of source.positions) target.positions.push(v);
  for (const v of source.normals) target.normals.push(v);
  for (const i of source.indices) target.indices.push(i + offset);
}

// Input geometry is in project feet. Adjacent cells retain internal faces;
// this is a rendering/export mesh, not a Boolean union or machining solid.
export function buildJunctionWallMesh(wall, pieces, openings = []) {
  const problems = validateOpenings(wall, openings);
  if (problems.length) throw new Error(problems.join('; '));
  if (!Number.isFinite(wall.height) || wall.height <= 0) throw new Error('Wall height must be positive and finite');
  const base = wall.baseElevation ?? 0;
  if (!Number.isFinite(base)) throw new Error('Wall elevation must be finite');
  const L = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y);
  if (!(L > 0)) throw new Error('Zero-length wall');
  const dx = (wall.end.x - wall.start.x) / L,
    dy = (wall.end.y - wall.start.y) / L;
  const uAt = (p) => (p.x - wall.start.x) * dx + (p.y - wall.start.y) * dy;
  const heights = [...new Set([0, wall.height, ...openings.flatMap((o) => [o.sill, o.sill + o.height])])].sort((a, b) => a - b);
  const mesh = { positions: [], normals: [], indices: [] };
  for (const piece of pieces) {
    for (let k = 0; k < heights.length - 1; k++) {
      const bottom = heights[k],
        top = heights[k + 1],
        middle = (bottom + top) / 2;
      let regions = [piece.polygon];
      for (const op of openings) {
        if (!(middle > op.sill && middle < op.sill + op.height)) continue;
        regions = regions
          .flatMap((poly) => [clip(poly, uAt, op.offset, false), clip(poly, uAt, op.offset + op.width, true)])
          .filter((poly) => poly.length >= 3 && area(poly) > EPS);
      }
      for (const outline of regions) {
        if (outline.length < 3 || area(outline) <= EPS) continue;
        mergeMesh(mesh, buildSlabMesh({ outline, bottomElevation: base + bottom, topElevation: base + top }));
      }
    }
  }
  return mesh;
}

export function buildJunctionProjectNodes(project, options = {}) {
  if (options.corners === false) throw new Error('Junction export requires corners; use the legacy exporter to disable joins');
  const result = buildProjectNodes(project, { ...options, corners: false });
  const opMap = openingsByWall(project);
  const levels = project.levels?.length ? project.levels : [{ id: undefined, name: 'Level 1', elevation: 0 }];
  const replacements = new Map();
  for (const level of levels) {
    const walls = Object.values(project.walls ?? {}).filter((w) => w.level === level.id || (levels.length === 1 && !w.level));
    const solved = buildWallJoins({ walls }, options.junctions ?? {});
    result.warnings.push(...solved.warnings.map((w) => `${level.name}: ${w}`));
    for (const wall of walls) {
      try {
        const mesh = buildJunctionWallMesh(
          { ...wall, baseElevation: wall.baseElevation ?? level.elevation ?? 0 },
          solved.pieces.filter((p) => p.wallId === wall.id),
          opMap.get(wall.id) ?? [],
        );
        replacements.set(wall.id, { ...mesh, positions: mesh.positions.map((x) => feetToInches(x)) });
      } catch (e) {
        throw new Error(`Wall ${wall.id}: ${e.message}`);
      }
    }
  }
  result.nodes = result.nodes.map((node) =>
    node.extras.kind === 'wall' ? { ...node, mesh: replacements.get(node.extras.id), extras: { ...node.extras, wallGeometry: 'junction-cells' } } : node,
  );
  return result;
}
export function exportJunctionProjectGlb(project, options = {}) {
  const result = buildJunctionProjectNodes(project, options);
  const count = (kind) => new Set(result.nodes.filter((n) => n.extras.kind === kind).map((n) => n.extras.id)).size;
  return {
    ...result,
    glb: buildGlb(result.nodes, { generator: 'designapp-junctions' }),
    counts: { walls: count('wall'), floors: count('floor'), ceilings: count('ceiling'), cabinets: count('cabinet') },
  };
}
