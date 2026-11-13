// The architecture part of a project document: stairs, roofs, floor and ceiling framing, and the site (survey points, building pad). Stored as plain objects by id; `buildArch`
// turns them into what the interface and the sheets show (plans, quantities, problems). Pure. Each part has its own engine in this folder; this file keeps them together so the
// store, the file format and the sheets agree.
import { normalizeStair, planStair } from './stairs.js';
import { normalizeRoof, planRoof } from './roof.js';
import { normalizeFloor, layoutJoists } from './joists.js';
import { normalizeSite, buildSite } from './terrain.js';
import { stairOpeningPlan } from './stairs.js';
import { stackLevels, levelAbove, floorToFloor } from './levels.js';
import { feetToInches } from '../core/scale.js';
import { normalizeDeck, planDeck } from './decks.js';
import { normalizeDormer, planDormer } from './dormers.js';
import { normalizeChimney, planChimney, normalizeSkylight, planSkylight } from './roofPenetrations.js';
import { normalizeWallFraming, frameProject } from './wallFraming.js';
import { normalizeFoundation, buildFoundation } from './foundation.js';

// a building section: a vertical cut along a line (axis 'y': the line y = at, running left to right; axis 'x': the line x = at), seen looking toward dir (+1 or -1) along the other axis
export function normalizeSection(raw = {}) {
  const n = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : d);
  return { id: String(raw.id ?? ''), name: String(raw.name ?? 'Section'), axis: raw.axis === 'x' ? 'x' : 'y', at: n(raw.at, 0), dir: Number(raw.dir) < 0 ? -1 : 1 };
}
export const planSection = (s) => ({ section: normalizeSection(s), problems: [], notes: [] });

export const ARCH_KINDS = { stairs: { normalize: normalizeStair, plan: planStair, label: 'Stair' }, roofs: { normalize: normalizeRoof, plan: planRoof, label: 'Roof' }, floors: { normalize: normalizeFloor, plan: layoutJoists, label: 'Framing' }, sections: { normalize: normalizeSection, plan: planSection, label: 'Section' }, decks: { normalize: normalizeDeck, plan: planDeck, label: 'Deck' }, dormers: { normalize: normalizeDormer, plan: (d) => planDormer(d, []), label: 'Dormer' }, chimneys: { normalize: normalizeChimney, plan: (d) => planChimney(d, []), label: 'Chimney' }, skylights: { normalize: normalizeSkylight, plan: (d) => planSkylight(d, []), label: 'Skylight' } };

export function normalizeArch(raw = {}) {
  const out = { site: normalizeSite(raw.site ?? {}), wallFraming: normalizeWallFraming(raw.wallFraming ?? {}), foundation: normalizeFoundation(raw.foundation ?? {}) };
  for (const [kind, k] of Object.entries(ARCH_KINDS)) {
    out[kind] = {};
    for (const [id, item] of Object.entries(raw[kind] ?? {})) out[kind][id] = k.normalize({ ...item, id });
  }
  return out;
}

// levels (optional): a stair that names the level it climbs from takes its rise from the level stack, and the floor framing of the level above leaves the stair's opening out
export function buildArch(arch, levels = [], project = {}) {
  const out = { problems: [], notes: [] }, stack = stackLevels(levels), multi = stack.length > 1;
  const stairItems = Object.values(arch.stairs).map((s) => {
    const ftf = multi && s.levelId ? floorToFloor(levels, s.levelId) : null;
    return ftf ? { ...s, totalRise: feetToInches(ftf), floorThickness: feetToInches(stack.find((l) => l.id === s.levelId).floorThickness) } : s;
  });
  out.stairs = stairItems.map((s) => ARCH_KINDS.stairs.plan(s));
  out.decks = Object.values(arch.decks ?? {}).map((d) => ARCH_KINDS.decks.plan(d));
  out.sections = Object.values(arch.sections ?? {}).map((s) => ARCH_KINDS.sections.plan(s));
  out.roofs = Object.values(arch.roofs).map((r) => ARCH_KINDS.roofs.plan(r));
  out.dormers = Object.values(arch.dormers ?? {}).map((x) => planDormer(x, out.roofs));
  out.chimneys = Object.values(arch.chimneys ?? {}).map((x) => planChimney(x, out.roofs));
  out.skylights = Object.values(arch.skylights ?? {}).map((x) => planSkylight(x, out.roofs));
  out.floors = Object.values(arch.floors).map((f) => {
    const extra = multi && f.mode === 'floor' && f.levelId ? out.stairs.filter((p) => p.stair.levelId && levelAbove(levels, p.stair.levelId)?.id === f.levelId).map(stairOpeningPlan) : [];
    return ARCH_KINDS.floors.plan(extra.length ? { ...f, openings: [...f.openings, ...extra.filter((o) => !f.openings.some((q) => ['x0', 'y0', 'x1', 'y1'].every((k) => Math.abs(q[k] - o[k]) < 0.01)))] } : f);
  });
  for (const kind of Object.keys(ARCH_KINDS)) for (const p of out[kind]) { const name = (p.stair ?? p.roof ?? p.floor ?? p.section ?? p.deck ?? p.dormer ?? p.chimney ?? p.skylight).name; out.problems.push(...p.problems.map((t) => `${name}: ${t}`)); }
  // wall framing and the foundation, when switched on; they read the walls and rooms of the project
  const walls = Object.values(project.walls ?? {}), ground = stack[0]?.id;
  const concrete = new Set(stack.filter((l) => l.kind === 'basement').map((l) => l.id));                      // basement walls are poured, not stud framed
  const framed = Object.fromEntries(Object.entries(project.walls ?? {}).filter(([, w]) => !concrete.has(w.level)));
  out.wallFraming = arch.wallFraming?.on && Object.keys(framed).length ? frameProject(framed, project.openings ?? {}, arch.wallFraming) : null;
  if (out.wallFraming) out.problems.push(...out.wallFraming.problems);
  const groundWalls = walls.filter((w) => !ground || (w.level ?? ground) === ground), groundRooms = (project.rooms ?? []).filter((r) => !ground || (r.levelId ?? ground) === ground);
  const groundLevel = stack[0] ?? null, basement = groundLevel?.kind === 'basement';
  out.foundation = arch.foundation?.on ? buildFoundation(groundWalls, groundRooms, basement ? { ...arch.foundation, type: 'basement' } : arch.foundation, { level: groundLevel }) : null;
  if (arch.foundation?.on && !basement && arch.foundation.type === 'basement') out.problems.push('Foundation: the type is Basement but no level is a basement: add one with Build > Add level, or choose another type');
  if (out.foundation) out.problems.push(...out.foundation.problems.map((t) => `Foundation: ${t}`));
  out.site = buildSite(arch.site);
  if (arch.site.points.length || arch.site.pad) out.problems.push(...out.site.problems.map((t) => `Site: ${t}`));     // an empty site is not a problem
  return out;
}
