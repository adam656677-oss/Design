// @ts-check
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
import { normalizeSizeTables, resolveSizeTables, sizeTableProblems } from './sizeTables.js';
import { normalizeSheetSetup, normalizeRevisions, normalizeLayerSets } from './annotations.js';
import { normalizeAnnotation, planAnnotation } from './annotations.js';
import { measureDims } from '../core/measure.js';
import { normalizeRoomsProps, roomChecks } from './roomProps.js';
import { openingType } from '../core/openingLibrary.js';
import { normalizeRailing, planRailing } from './railings.js';
import { planTrusses } from './trusses.js';
import { planRoofTrim } from './roofTrim.js';
import { normalizeWallTypes, wallTypeById, studOfType } from './wallTypes.js';
import { normalizeFurniture, planFurniture } from '../furniture/furniture.js';
import { normalizeIsland, planIsland } from '../cabinets/island.js';
import { furnitureClearances } from '../furniture/clearance.js';
import { normalizePlay, planPlay, normalizeSurfacing, planSurfacing, playgroundChecks } from '../playground/playground.js';
import { normalizeRoute, planRoute, accessibilityChecks } from '../playground/access.js';
import { normalizeLot, planLot, setbackChecks } from '../site/property.js';
import { wallFootprint } from '../core/geometry.js';
import { sunPath } from '../site/sunPath.js';
import { normalizeUtility, planUtility, utilityChecks } from '../site/utilities.js';
import { normalizePlant, planPlant, plantChecks } from '../landscape/plants.js';
import { normalizeHardscape, planHardscape, hardscapeGrade } from '../landscape/hardscape.js';
import { normalizeBed, planBed } from '../landscape/beds.js';
import { normalizeFence, planFence } from '../landscape/fences.js';
import { normalizeWater, planWater, barrierChecks } from '../landscape/water.js';
import { normalizeHead, planHead, normalizeIrrPipe, planIrrPipe, normalizeIrrigation, irrigationZones } from '../landscape/irrigation.js';
import { normalizeLight, planLight, lightingSystem } from '../landscape/lighting.js';
import { normalizeElectric, planElectric, electricalSystem } from './electrical.js';
import { normalizeLumberSettings, lumberList } from './lumberList.js';
import { normalizeCosts } from './costReport.js';
import { normalizeFixture, planFixture, normalizePlumbRun, planPlumbRun, plumbingSystem } from './plumbing.js';
import { normalizeHvac, planHvac, normalizeDuct, planDuct, hvacSystem } from './hvac.js';
import { normalizePost, planPost, traceLoads } from './loadPath.js';
import { exitDoorCheck, hallCheck, smokeVicinityCheck, codeReport, splitRoomChecks } from './codeChecks.js';
import { normalizeEnergy, energyEnvelope } from './energy.js';
import { normalizeSoffit, planSoffit, ceilingPlan } from './ceilings.js';
import { normalizeWalk, planWalk } from '../core/walkthrough.js';
import { normalizeComment, planComment, normalizeMarkup, planMarkup } from '../core/comments.js';
import { finishSchedule } from './finishes.js';
import { normalizeStructure, planStructure } from '../landscape/structures.js';
import { normalizeSpot, planSpot, planGrading, normalizeGrading } from '../site/grading.js';
import { normalizeSwale, planSwale, normalizeDrain, planDrain, normalizeDrainRun, planDrainRun, drainageReport } from '../site/drainage.js';
import { normalizeEarthArea, planEarthArea, earthworkReport } from '../site/earthwork.js';
import { normalizeRetainingWall, planRetainingWall } from './retainingWalls.js';

// a building section: a vertical cut along a line (axis 'y': the line y = at, running left to right; axis 'x': the line x = at), seen looking toward dir (+1 or -1) along the other axis
export function normalizeSection(raw = {}) {
  const n = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : d);
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Section'),
    axis: raw.axis === 'x' ? 'x' : 'y',
    at: n(raw.at, 0),
    dir: Number(raw.dir) < 0 ? -1 : 1,
  };
}
export const planSection = (s) => ({ section: normalizeSection(s), problems: [], notes: [] });

export const ARCH_KINDS = {
  stairs: { normalize: normalizeStair, plan: planStair, label: 'Stair' },
  roofs: { normalize: normalizeRoof, plan: planRoof, label: 'Roof' },
  floors: { normalize: normalizeFloor, plan: layoutJoists, label: 'Framing' },
  sections: { normalize: normalizeSection, plan: planSection, label: 'Section' },
  decks: { normalize: normalizeDeck, plan: planDeck, label: 'Deck' },
  dormers: { normalize: normalizeDormer, plan: (d) => planDormer(d, []), label: 'Dormer' },
  chimneys: { normalize: normalizeChimney, plan: (d) => planChimney(d, []), label: 'Chimney' },
  skylights: { normalize: normalizeSkylight, plan: (d) => planSkylight(d, []), label: 'Skylight' },
  retainingWalls: { normalize: normalizeRetainingWall, plan: (d) => planRetainingWall(d), label: 'Retaining wall' },
  furniture: { normalize: normalizeFurniture, plan: planFurniture, label: 'Furniture' },
  islands: { normalize: normalizeIsland, plan: planIsland, label: 'Island' },
  play: { normalize: normalizePlay, plan: planPlay, label: 'Play equipment' },
  surfacing: { normalize: normalizeSurfacing, plan: planSurfacing, label: 'Surfacing' },
  playRoutes: { normalize: normalizeRoute, plan: planRoute, label: 'Accessible route' },
  lots: { normalize: normalizeLot, plan: planLot, label: 'Property' },
  utilities: { normalize: normalizeUtility, plan: planUtility, label: 'Utility line' },
  plants: { normalize: normalizePlant, plan: (x) => planPlant(x), label: 'Plant' },
  hardscape: { normalize: normalizeHardscape, plan: planHardscape, label: 'Hardscape' },
  beds: { normalize: normalizeBed, plan: planBed, label: 'Bed or lawn' },
  fences: { normalize: normalizeFence, plan: (x) => planFence(x), label: 'Fence or wall' },
  water: { normalize: normalizeWater, plan: planWater, label: 'Water feature' },
  sprinklers: { normalize: normalizeHead, plan: planHead, label: 'Sprinkler' },
  irrPipes: { normalize: normalizeIrrPipe, plan: planIrrPipe, label: 'Irrigation pipe' },
  lights: { normalize: normalizeLight, plan: planLight, label: 'Landscape light' },
  electric: { normalize: normalizeElectric, plan: planElectric, label: 'Electrical' },
  fixtures: { normalize: normalizeFixture, plan: planFixture, label: 'Plumbing fixture' },
  plumbRuns: { normalize: normalizePlumbRun, plan: planPlumbRun, label: 'Plumbing run' },
  hvac: { normalize: normalizeHvac, plan: planHvac, label: 'HVAC' },
  ducts: { normalize: normalizeDuct, plan: planDuct, label: 'Duct' },
  loads: { normalize: normalizePost, plan: planPost, label: 'Post' },
  soffits: { normalize: normalizeSoffit, plan: planSoffit, label: 'Soffit' },
  walks: { normalize: normalizeWalk, plan: planWalk, label: 'Walkthrough' },
  comments: { normalize: normalizeComment, plan: planComment, label: 'Comment' },
  markups: { normalize: normalizeMarkup, plan: planMarkup, label: 'Markup' },
  structures: { normalize: normalizeStructure, plan: planStructure, label: 'Outdoor structure' },
  spots: { normalize: normalizeSpot, plan: planSpot, label: 'Spot elevation' },
  swales: { normalize: normalizeSwale, plan: planSwale, label: 'Swale or berm' },
  drains: { normalize: normalizeDrain, plan: planDrain, label: 'Drain' },
  drainRuns: { normalize: normalizeDrainRun, plan: planDrainRun, label: 'Drain pipe' },
  earthAreas: { normalize: normalizeEarthArea, plan: planEarthArea, label: 'Graded area' },
  railings: { normalize: normalizeRailing, plan: (d) => planRailing(d), label: 'Railing' },
  annotations: { normalize: normalizeAnnotation, plan: planAnnotation, label: 'Annotation' },
};

export function normalizeLocation(raw) {
  if (!raw || !Number.isFinite(Number(raw.lat)) || !Number.isFinite(Number(raw.lon))) return null;
  const lat = Number(raw.lat),
    lon = Number(raw.lon),
    north = Number.isFinite(Number(raw.north)) ? ((Number(raw.north) % 360) + 360) % 360 : 0;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const zone = Number.isFinite(Number(raw.zone)) && raw.zone !== '' && raw.zone !== null ? Math.min(13, Math.max(1, Number(raw.zone))) : null;
  return { lat, lon, north, sunPath: raw.sunPath !== false, zone };
}

export function normalizeArch(raw = {}) {
  const out = {
    site: normalizeSite(raw.site ?? {}),
    wallFraming: normalizeWallFraming(raw.wallFraming ?? {}),
    foundation: normalizeFoundation(raw.foundation ?? {}),
    tables: normalizeSizeTables(raw.tables ?? {}),
    wallTypes: normalizeWallTypes(raw.wallTypes ?? {}),
    rooms: normalizeRoomsProps(raw.rooms ?? {}),
    sheet: normalizeSheetSetup(raw.sheet ?? {}),
    // the drawing revisions: number, date, what changed, by whom (src/arch/annotations.js)
    revisions: normalizeRevisions(raw.revisions),
    // saved layer sets: named choices of what a plan view shows
    layerSets: normalizeLayerSets(raw.layerSets),
    // playground products imported from a CSV catalog (src/playground/catalog.js), kept with the project
    // where the site is: latitude and longitude of the plan's 0, 0, and the direction of true north on the plan (degrees clockwise from plan up)
    location: normalizeLocation(raw.location),
    irrigation: normalizeIrrigation(raw.irrigation),
    // the age the plants are drawn at, in years after planting (0: as planted); see sizeAt in src/landscape/plants.js
    growthYears: Number.isFinite(Number(raw.growthYears)) ? Math.min(100, Math.max(0, Math.round(Number(raw.growthYears)))) : 0,
    // how the lumber list packs cuts onto boards: stock lengths, saw kerf, the longest usual board, precut studs (src/arch/lumberList.js)
    lumber: normalizeLumberSettings(raw.lumber),
    // the price book and rates for the cost report: unit prices and labour hours by price key, labour rate, tax, contingency, markup (src/arch/costReport.js)
    costs: normalizeCosts(raw.costs),
    // load tracing: on or off, and the inside walls marked bearing (src/arch/loadPath.js)
    loadPath: raw.loadPath === true,
    // the energy code: climate zone and your U-factors for the REScheck list (src/arch/energy.js)
    energy: normalizeEnergy(raw.energy),
    bearing: Object.fromEntries(Object.entries(raw.bearing && typeof raw.bearing === 'object' ? raw.bearing : {}).filter(([, v]) => v === true)),
    playCatalog: Array.isArray(raw.playCatalog) ? raw.playCatalog.filter((p) => p && typeof p.model === 'string').slice(0, 2000) : [],
  };
  for (const [kind, k] of Object.entries(ARCH_KINDS)) {
    out[kind] = {};
    for (const [id, item] of Object.entries(raw[kind] ?? {})) out[kind][id] = k.normalize({ ...item, id });
  }
  return out;
}

// levels (optional): a stair that names the level it climbs from takes its rise from the level stack, and the floor framing of the level above leaves the stair's opening out
export function buildArch(arch, levels = [], project = {}) {
  const out = { problems: [], notes: [] },
    stack = stackLevels(levels),
    multi = stack.length > 1;
  const stairItems = Object.values(arch.stairs).map((s) => {
    const ftf = multi && s.levelId ? floorToFloor(levels, s.levelId) : null;
    return ftf ? { ...s, totalRise: feetToInches(ftf), floorThickness: feetToInches(stack.find((l) => l.id === s.levelId).floorThickness) } : s;
  });
  out.stairs = stairItems.map((s) => ARCH_KINDS.stairs.plan(s));
  out.wallTypes = arch.wallTypes ?? {};
  out.revisions = arch.revisions ?? [];
  out.layerSets = arch.layerSets ?? {};
  out.costs = arch.costs ?? normalizeCosts();
  out.sheet = arch.sheet;
  const tables = resolveSizeTables(arch.tables ?? {});
  out.tables = { ...tables, settings: normalizeSizeTables(arch.tables ?? {}), problems: sizeTableProblems(arch.tables ?? {}) };
  out.decks = Object.values(arch.decks ?? {}).map((d) => planDeck(d, tables.mine ? { spanTable: tables.spanTable } : {}));
  out.sections = Object.values(arch.sections ?? {}).map((s) => ARCH_KINDS.sections.plan(s));
  out.roofs = Object.values(arch.roofs).map((r) => {
    const p = ARCH_KINDS.roofs.plan(r),
      up = stack.find((l) => l.id === p.roof.levelId)?.elevation ?? 0;
    return { ...p, trim: planRoofTrim(p, { groundZ: -up - 0.5 }), trusses: planTrusses(p) };
  });
  out.dormers = Object.values(arch.dormers ?? {}).map((x) => planDormer(x, out.roofs));
  out.chimneys = Object.values(arch.chimneys ?? {}).map((x) => planChimney(x, out.roofs));
  out.skylights = Object.values(arch.skylights ?? {}).map((x) => planSkylight(x, out.roofs));
  out.site = buildSite(arch.site);
  // proposed grading: the pad, a graded ring round it and spot elevations make a proposed ground beside the existing one (src/site/grading.js)
  out.spots = Object.values(arch.spots ?? {}).map((x) => planSpot(x));
  out.swales = Object.values(arch.swales ?? {}).map((x) => planSwale(x));
  out.drains = Object.values(arch.drains ?? {}).map((x) => planDrain(x));
  out.drainRuns = Object.values(arch.drainRuns ?? {}).map((x) => planDrainRun(x));
  out.grading =
    (arch.site?.grading?.on || out.spots.length || out.swales.length) && out.site.terrain.ok
      ? planGrading(
          normalizeSite(arch.site),
          out.spots.map((s) => s.spot),
          out.site.terrain,
          out.swales.map((s) => s.swale),
        )
      : null;
  if (out.grading) {
    out.problems.push(...out.grading.problems.map((t) => `Grading: ${t}`));
    out.notes.push(...out.grading.notes.map((t) => `Grading: ${t}`));
  }
  // the ground relative to the main floor, from the survey and the building pad (the pad is the level of the main floor); null without both
  const terr = out.site.terrain,
    grade =
      terr?.ok && terr.site.pad
        ? (x, y) => {
            const z = terr.elevationAt(x, y);
            return z === null ? null : Math.round((z - terr.site.pad.elevation) * 1000) / 1000;
          }
        : null;
  out.grade = grade;
  // the finished ground: the proposed ground where grading is on, otherwise the survey (absolute elevations); and relative to the main floor when there is a pad
  const finishAbs = out.grading?.proposed?.ok ? (x, y) => out.grading.proposed.elevationAt(x, y) : terr?.ok ? (x, y) => terr.elevationAt(x, y) : null;
  out.finishGrade =
    finishAbs && terr.site.pad
      ? (x, y) => {
          const z = finishAbs(x, y);
          return z === null ? null : Math.round((z - terr.site.pad.elevation) * 1000) / 1000;
        }
      : null;
  out.retainingWalls = Object.values(arch.retainingWalls ?? {}).map((x) => planRetainingWall(x, { grade }));
  // fences, gates and landscape walls read the ground at each post when there is a survey and a pad (src/landscape/fences.js)
  out.fences = Object.values(arch.fences ?? {}).map((x) => planFence(x, { grade }));
  for (const fp of out.fences) out.notes.push(...fp.notes.map((t) => `Fences: ${t}`));
  // pools, spas, ponds and fountains; a pool or spa needs a barrier: a closed fence at least 48 in high, which may close against the house (src/landscape/water.js)
  out.water = Object.values(arch.water ?? {}).map((x) => planWater(x));
  if (out.water.length) {
    const bc = barrierChecks(
      out.water,
      out.fences,
      Object.values(project.walls ?? {}).map((w) => [w.start, w.end]),
    );
    out.problems.push(...bc.problems.map((t) => `Water: ${t}`));
    out.notes.push(...bc.notes.map((t) => `Water: ${t}`), ...out.water.flatMap((w) => w.notes.map((t) => `Water: ${t}`)));
  }
  out.furniture = Object.values(arch.furniture ?? {}).map((x) => planFurniture(x));
  out.islands = Object.values(arch.islands ?? {}).map((x) => planIsland(x));
  // playground equipment and protective surfacing, checked against the CPSC Public Playground Safety Handbook (src/playground/playground.js)
  out.play = Object.values(arch.play ?? {}).map((x) => planPlay(x));
  out.surfacing = Object.values(arch.surfacing ?? {}).map((x) => planSurfacing(x));
  if (out.play.length) {
    const pc = playgroundChecks({ play: out.play, surfacing: out.surfacing, levels });
    out.problems.push(...pc.problems.map((t) => `Playground: ${t}`));
    out.notes.push(...pc.notes);
  }
  out.playRoutes = Object.values(arch.playRoutes ?? {}).map((x) => planRoute(x));
  // accessibility of the play area (ADA 2010 Standards 240 and 1008, src/playground/access.js)
  // outdoor structures (pergola, arbor, gazebo, shed, outdoor kitchen) built from parts (src/landscape/structures.js)
  out.structures = Object.values(arch.structures ?? {}).map((x) => planStructure(x));
  for (const sp of out.structures) out.notes.push(...sp.notes.map((t) => `Structures: ${t}`));
  // property lines and setbacks: the house (every wall), each deck and each piece of play equipment must stand inside the setback line
  out.lots = Object.values(arch.lots ?? {}).map((x) => planLot(x));
  if (out.lots.length) {
    const walls = Object.values(project.walls ?? {}).filter((w) => Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y) > 1e-9);
    const structures = [
      { name: 'The house', points: walls.flatMap((w) => wallFootprint(w)) },
      ...out.decks
        .filter((d) => d.rect)
        .map((d) => ({
          name: d.deck.name,
          points: [
            { x: d.rect.x0, y: d.rect.y0 },
            { x: d.rect.x1, y: d.rect.y0 },
            { x: d.rect.x1, y: d.rect.y1 },
            { x: d.rect.x0, y: d.rect.y1 },
          ],
        })),
      ...out.play.map((p) => ({ name: p.piece.name, points: p.footprint })),
      ...out.structures.map((p) => ({ name: p.structure.name, points: p.footprint })),
    ];
    for (const lp of out.lots) out.problems.push(...setbackChecks(lp, structures).map((t) => `Property: ${t}`));
  }
  // utility lines and easements: the house (each wall), decks and play equipment must not stand in an easement or over a line
  out.utilities = Object.values(arch.utilities ?? {}).map((x) => planUtility(x));
  if (out.utilities.length) {
    const walls = Object.values(project.walls ?? {}).filter((w) => Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y) > 1e-9);
    const structures = [
      ...walls.map((w) => ({ name: 'The house', poly: wallFootprint(w) })),
      ...out.decks
        .filter((d) => d.rect)
        .map((d) => ({
          name: d.deck.name,
          poly: [
            { x: d.rect.x0, y: d.rect.y0 },
            { x: d.rect.x1, y: d.rect.y0 },
            { x: d.rect.x1, y: d.rect.y1 },
            { x: d.rect.x0, y: d.rect.y1 },
          ],
        })),
      ...out.play.map((p) => ({ name: p.piece.name, poly: p.footprint })),
      ...out.structures.map((p) => ({ name: p.structure.name, poly: p.footprint })),
    ];
    out.problems.push(...[...new Set(utilityChecks(out.utilities, structures))].map((t) => `Utilities: ${t}`));
  }
  // plants: checked against the site's hardiness zone when it is known; crowding and trees close to the house are noted
  out.growthYears = arch.growthYears ?? 0;
  out.plants = Object.values(arch.plants ?? {}).map((x) => planPlant(x, { zone: arch.location?.zone ?? null, years: out.growthYears }));
  if (out.plants.length) {
    const pc = plantChecks(
      out.plants,
      Object.values(project.walls ?? {}).flatMap((w) => [w.start, w.end]),
    );
    out.notes.push(...pc.notes.map((t) => `Planting: ${t}`));
  }
  // hardscape: driveways, walks, patios, stepping stones, edging and curbs with their takeoff (src/landscape/hardscape.js)
  out.hardscape = Object.values(arch.hardscape ?? {}).map((x) => planHardscape(x));
  for (const h of out.hardscape) out.notes.push(...h.notes.map((t) => `Hardscape: ${t}`));
  // driveways and walks on the ground: running and cross slope, the driveway limit and the ADA limits for an accessible walk
  if (finishAbs)
    for (const h of out.hardscape) {
      h.grade = hardscapeGrade(h, finishAbs);
      if (h.grade) {
        out.problems.push(...h.grade.problems.map((t) => `Hardscape: ${t}`));
        out.notes.push(...h.grade.notes.map((t) => `Hardscape: ${t}`));
      }
    }
  // planting beds and lawns: mulch or soil volume, sod or seed, mass planting at a spacing (src/landscape/beds.js)
  out.beds = Object.values(arch.beds ?? {}).map((x) => planBed(x));
  // drainage: swales fall, pipes fall and carry their runoff, and the runoff from the site before and after the work (src/site/drainage.js)
  if (out.swales.length || out.drains.length || out.drainRuns.length || out.grading) {
    const polyArea = (P) => Math.abs(P.reduce((a, p, i) => a + p.x * P[(i + 1) % P.length].y - P[(i + 1) % P.length].x * p.y, 0)) / 2;
    const hardArea = (mats) => out.hardscape.filter((h) => h.form === 'area' && mats.includes(h.hardscape.material)).reduce((a, h) => a + h.area, 0);
    const tb = out.site.terrain?.bounds;
    const areas = {
      roof: out.roofs.reduce((a, r) => a + (r.outline?.length >= 3 ? polyArea(r.outline) : 0), 0),
      paving: hardArea(['concrete', 'asphalt', 'pavers', 'brick', 'flagstone']),
      gravel: hardArea(['gravel', 'dg']),
      lawn: out.beds.filter((b) => b.bed.kind === 'lawn').reduce((a, b) => a + b.area, 0),
      beds: out.beds.filter((b) => b.bed.kind === 'bed').reduce((a, b) => a + b.area, 0),
      site: out.lots.find((l) => l.area)?.area ?? (tb ? (tb.x1 - tb.x0) * (tb.y1 - tb.y0) : 0),
    };
    out.drainage = drainageReport({
      swales: out.swales,
      drains: out.drains,
      runs: out.drainRuns,
      groundAt: finishAbs,
      areas,
      intensity: normalizeGrading(arch.site?.grading).rain,
    });
    out.problems.push(...out.drainage.problems.map((t) => `Drainage: ${t}`));
    out.notes.push(...out.drainage.notes.map((t) => `Drainage: ${t}`));
  } else out.drainage = null;
  // earthwork by area: the pad, each paved area, each graded area drawn, then the whole graded site (src/site/earthwork.js)
  out.earthAreas = Object.values(arch.earthAreas ?? {}).map((x) => planEarthArea(x));
  if (out.grading?.proposed?.ok) {
    const P = out.grading.proposed,
      b = P.bounds,
      regions = [
        ...(terr.site.pad ? [{ name: 'Building pad', polygon: terr.site.pad.polygon, strip: true }] : []),
        ...out.hardscape.filter((h) => h.form === 'area').map((h) => ({ name: h.hardscape.name, polygon: h.hardscape.points, strip: true })),
        ...out.earthAreas.map((e) => ({ name: e.area.name, polygon: e.area.points, strip: e.area.strip })),
        {
          name: 'Whole graded site',
          polygon: [
            { x: b.x0, y: b.y0 },
            { x: b.x1, y: b.y0 },
            { x: b.x1, y: b.y1 },
            { x: b.x0, y: b.y1 },
          ],
          strip: false,
        },
      ];
    out.earthwork = earthworkReport(
      regions,
      (x, y) => terr.elevationAt(x, y),
      (x, y) => P.elevationAt(x, y),
      arch.site?.grading,
    );
    out.notes.push(...out.earthwork.notes.map((t) => `Earthwork: ${t}`));
  } else out.earthwork = null;
  for (const b of out.beds) out.notes.push(...b.notes.map((t) => `Planting: ${t}`));
  // the site's location: a true-north arrow and the sun path over the house (src/site/sunPath.js)
  // irrigation: heads and pipes by zone, checked for flow, velocity, pressure and coverage, with a weekly water budget (src/landscape/irrigation.js)
  out.sprinklers = Object.values(arch.sprinklers ?? {}).map((x) => planHead(x));
  out.irrPipes = Object.values(arch.irrPipes ?? {}).map((x) => planIrrPipe(x));
  out.irrigation = out.sprinklers.length ? irrigationZones(out.sprinklers, out.irrPipes, arch.irrigation ?? null) : null;
  if (out.irrigation) {
    out.problems.push(...out.irrigation.problems.map((t) => `Irrigation: ${t}`));
    out.notes.push(...out.irrigation.notes.map((t) => `Irrigation: ${t}`));
  }
  // landscape lighting: low-voltage fixtures on transformer circuits, with voltage drop, taps, loads and energy (src/landscape/lighting.js)
  out.lights = Object.values(arch.lights ?? {}).map((x) => planLight(x));
  out.lighting = out.lights.length ? lightingSystem(out.lights) : null;
  if (out.lighting) {
    out.problems.push(...out.lighting.problems.map((t) => `Lighting: ${t}`));
    out.notes.push(...out.lighting.notes.map((t) => `Lighting: ${t}`));
  }
  // electrical: outlets, switches, lights, fans and alarms, the switch legs and the room checks (src/arch/electrical.js)
  out.electric = Object.values(arch.electric ?? {}).map((x) => planElectric(x));
  out.electrical = out.electric.length ? electricalSystem(out.electric, { rooms: project.rooms ?? [], levels }) : null;
  if (out.electrical) {
    out.problems.push(...out.electrical.problems.map((t) => `Electrical: ${t}`));
    out.notes.push(...out.electrical.notes.map((t) => `Electrical: ${t}`));
  }
  // plumbing: fixtures, supply, drain and vent runs, with DFU and WSFU sizing, slopes and vent distances (src/arch/plumbing.js)
  out.fixtures = Object.values(arch.fixtures ?? {}).map((x) => planFixture(x));
  out.plumbRuns = Object.values(arch.plumbRuns ?? {}).map((x) => planPlumbRun(x));
  out.plumbing = out.fixtures.length || out.plumbRuns.length ? plumbingSystem(out.fixtures, out.plumbRuns) : null;
  if (out.plumbing) {
    out.problems.push(...out.plumbing.problems.map((t) => `Plumbing: ${t}`));
    out.notes.push(...out.plumbing.notes.map((t) => `Plumbing: ${t}`));
  }
  // HVAC: equipment, registers, returns and ducts, with room airflow targets, duct velocities and equipment size (src/arch/hvac.js)
  out.hvac = Object.values(arch.hvac ?? {}).map((x) => planHvac(x));
  out.ducts = Object.values(arch.ducts ?? {}).map((x) => planDuct(x));
  // posts and point loads; traced to the foundation once the foundation is worked out, below
  out.loads = Object.values(arch.loads ?? {}).map((x) => planPost(x));
  out.soffits = Object.values(arch.soffits ?? {}).map((x) => planSoffit(x));
  // walkthrough paths, recorded as video from the 3D view (src/core/walkthrough.js)
  out.walks = Object.values(arch.walks ?? {}).map((x) => planWalk(x));
  // comments and pen markup on the plans (src/core/comments.js)
  out.comments = Object.values(arch.comments ?? {}).map((x) => planComment(x));
  out.markups = Object.values(arch.markups ?? {}).map((x) => planMarkup(x));
  out.mechanical = out.hvac.length || out.ducts.length ? hvacSystem(out.hvac, out.ducts, { rooms: project.rooms ?? [], levels }) : null;
  if (out.mechanical) {
    out.problems.push(...out.mechanical.problems.map((t) => `HVAC: ${t}`));
    out.notes.push(...out.mechanical.notes.map((t) => `HVAC: ${t}`));
  }
  out.location = arch.location ?? null;
  if (out.location) {
    const ws = Object.values(project.walls ?? {}),
      pts = ws.length ? ws.flatMap((w) => [w.start, w.end]) : out.lots.flatMap((l) => l.polygon ?? []);
    const x0 = pts.length ? Math.min(...pts.map((q) => q.x)) : 0,
      x1 = pts.length ? Math.max(...pts.map((q) => q.x)) : 0,
      y0 = pts.length ? Math.min(...pts.map((q) => q.y)) : 0,
      y1 = pts.length ? Math.max(...pts.map((q) => q.y)) : 0;
    out.sunPath = out.location.sunPath
      ? { ...sunPath(out.location), center: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, radius: Math.max(20, Math.hypot(x1 - x0, y1 - y0) / 2 + 10) }
      : null;
    out.northArrow = { at: { x: x1 + 12, y: y1 + 8 }, dir: sunPath({ lat: out.location.lat, north: out.location.north }).north };
  }
  out.playAccess = accessibilityChecks({ play: out.play, surfacing: out.surfacing, routes: out.playRoutes.map((r) => r.route) });
  out.problems.push(...out.playAccess.problems.map((t) => `Playground access: ${t}`));
  out.notes.push(...out.playAccess.notes);
  // furniture that overlaps, runs into a wall or a door's swing, and too little room round beds and dining tables (common starting values, see clearance.js)
  if (out.furniture.length) {
    const cl = furnitureClearances({ furniture: out.furniture, walls: project.walls ?? {}, openings: project.openings ?? {}, levels, openingType });
    out.problems.push(...cl.problems.map((t) => `Furniture: ${t}`), ...cl.notes.map((t) => `Furniture: ${t}`));
  }
  // kept measurements are worked out again from the item they belong to; when the item is gone they say so
  out.annotations = Object.values(arch.annotations ?? {}).map((x) => {
    const ap = planAnnotation(x);
    if (ap.annotation.kind !== 'measure' || !ap.annotation.target) return ap;
    const m = measureDims(ap.annotation.target, { walls: project.walls ?? {}, openings: project.openings ?? {}, furniture: out.furniture, levels });
    if (!m.ok) ap.problems.push('The item these measurements were kept on is gone: delete them');
    return { ...ap, ok: ap.problems.length === 0, dims: m.dims, levelId: m.levelId };
  });
  const stairMap = new Map(out.stairs.map((p) => [p.stair.id, p]));
  out.railings = Object.values(arch.railings ?? {}).map((x) => planRailing(x, { stairs: stairMap }));
  for (const sp of out.stairs)
    if (sp.risers >= 4 && !out.railings.some((r) => r.railing.kind === 'stair' && r.railing.stairId === sp.stair.id && r.runs.length))
      out.problems.push(`${sp.stair.name}: ${sp.risers} risers and no handrail: a stair of four or more risers needs one (Build > Railings)`);
  out.floors = Object.values(arch.floors).map((f) => {
    const extra =
      multi && f.mode === 'floor' && f.levelId
        ? out.stairs.filter((p) => p.stair.levelId && levelAbove(levels, p.stair.levelId)?.id === f.levelId).map(stairOpeningPlan)
        : [];
    return layoutJoists(
      extra.length
        ? {
            ...f,
            openings: [...f.openings, ...extra.filter((o) => !f.openings.some((q) => ['x0', 'y0', 'x1', 'y1'].every((k) => Math.abs(q[k] - o[k]) < 0.01)))],
          }
        : f,
      tables.mine ? { spanTable: tables.spanTable, tableLabel: tables.label } : {},
    );
  });
  for (const kind of Object.keys(ARCH_KINDS))
    for (const p of out[kind]) {
      const name = (
        p.stair ??
        p.roof ??
        p.floor ??
        p.section ??
        p.deck ??
        p.dormer ??
        p.chimney ??
        p.skylight ??
        p.wall ??
        p.piece ??
        p.railing ??
        p.surfacing ??
        p.route ??
        p.lot ??
        p.utility ??
        p.plant ??
        p.hardscape ??
        p.bed ??
        p.fence ??
        p.water ??
        p.head ??
        p.light ??
        p.device ??
        p.fixture ??
        p.line ??
        p.unit ??
        p.duct ??
        p.post ??
        p.soffit ??
        p.walk ??
        p.comment ??
        p.markup ??
        p.structure ??
        p.spot ??
        p.swale ??
        p.drain ??
        p.run ??
        p.area ??
        p.pipe ??
        p.annotation
      ).name;
      out.problems.push(...p.problems.map((t) => `${name}: ${t}`));
    }
  // wall framing and the foundation, when switched on; they read the walls and rooms of the project
  const walls = Object.values(project.walls ?? {}),
    ground = stack[0]?.id;
  const concrete = new Set(stack.filter((l) => l.kind === 'basement').map((l) => l.id)); // basement walls are poured, not stud framed
  const framed = Object.fromEntries(Object.entries(project.walls ?? {}).filter(([, w]) => !concrete.has(w.level)));
  out.wallFraming =
    arch.wallFraming?.on && Object.keys(framed).length
      ? frameProject(framed, project.openings ?? {}, {
          ...arch.wallFraming,
          ...(tables.mine ? { headerTable: tables.headerTable } : {}),
          studOf: (w) => studOfType(wallTypeById(arch.wallTypes, w.type)),
        })
      : null;
  if (out.wallFraming) out.problems.push(...out.wallFraming.problems);
  // the lumber list by length: every framing cut packed onto stock boards (src/arch/lumberList.js)
  out.lumber = lumberList(out, arch.lumber);
  if (out.lumber) out.notes.push(...out.lumber.notes.map((t) => `Lumber: ${t}`));
  out.problems.push(...out.tables.problems.map((x) => `Size tables: ${x}`));
  const groundWalls = walls.filter((w) => !ground || (w.level ?? ground) === ground),
    groundRooms = (project.rooms ?? []).filter((r) => !ground || (r.levelId ?? ground) === ground);
  const groundLevel = stack[0] ?? null,
    basement = groundLevel?.kind === 'basement';
  out.foundation = arch.foundation?.on
    ? buildFoundation(groundWalls, groundRooms, basement ? { ...arch.foundation, type: 'basement' } : arch.foundation, { level: groundLevel, grade })
    : null;
  // load tracing: bearing walls and posts followed down to the foundation, when it is on or there are posts or walls marked bearing (src/arch/loadPath.js)
  out.loadPath =
    arch.loadPath || out.loads.length || Object.keys(arch.bearing ?? {}).length
      ? traceLoads({
          walls,
          openings: Object.values(project.openings ?? {}),
          rooms: project.rooms ?? [],
          stack,
          bearing: arch.bearing ?? {},
          posts: out.loads,
          foundation: out.foundation,
        })
      : null;
  if (out.loadPath) {
    out.problems.push(...out.loadPath.problems.map((t) => `Load path: ${t}`));
    out.notes.push(...out.loadPath.notes.map((t) => `Load path: ${t}`));
  }
  // the energy envelope for REScheck: areas by part and side, your U-factors and the UA check (src/arch/energy.js)
  out.energy = walls.length
    ? energyEnvelope(
        {
          walls,
          openings: Object.values(project.openings ?? {}),
          rooms: project.rooms ?? [],
          stack,
          skylights: out.skylights,
          foundation: out.foundation,
          north: arch.location?.north ?? 0,
          openingType,
        },
        arch.energy,
      )
    : null;
  // the ceiling plan: each room's ceiling by kind, with its tray, coffers or ridge, and the soffits (src/arch/ceilings.js)
  {
    const C = ceilingPlan(project.rooms ?? [], { wallHeight: (id) => (stack.find((l) => l.id === id) ?? stack[0])?.height ?? 8 });
    out.ceilings = C.rooms.some((r) => r.kind !== 'flat') || out.soffits.length ? C : null;
    if (out.ceilings) out.problems.push(...C.problems.map((t) => `Ceiling: ${t}`));
  }
  // interior finishes: floor tile layouts, paint and trim for the rooms that have them set (src/arch/finishes.js)
  out.finishes = (project.rooms ?? []).some((r) => r.props?.finish)
    ? finishSchedule(project.rooms, {
        openings: Object.values(project.openings ?? {}),
        walls: project.walls ?? {},
        height: (r) => (stack.find((l) => l.id === r.levelId) ?? stack[0])?.height ?? 8,
      })
    : null;
  // with a survey and a pad: a door or window whose sill is below the ground outside needs a well or an areaway
  if (grade)
    for (const o of Object.values(project.openings ?? {})) {
      const w = project.walls?.[o.wallId];
      if (!w) continue;
      const lv = stack.find((l) => l.id === (w.level ?? stack[0]?.id)) ?? stack[0];
      if (!lv) continue;
      const L = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y),
        m = o.offset + o.width / 2,
        nx = -(w.end.y - w.start.y) / L,
        ny = (w.end.x - w.start.x) / L,
        px = w.start.x + ((w.end.x - w.start.x) * m) / L - nx * 1.5,
        py = w.start.y + ((w.end.y - w.start.y) * m) / L - ny * 1.5; // 1.5 ft outside (the right of the wall's direction)
      const g = grade(px, py);
      if (g === null || g === undefined) continue;
      if (lv.elevation + o.sill < g - 0.05)
        out.problems.push(
          o.kind === 'door'
            ? `A door on ${lv.name} has the ground ${Math.round((g - lv.elevation - o.sill) * 12)} in above its threshold outside: it needs an areaway and steps, or move the grade`
            : `A window on ${lv.name} is ${Math.round((g - lv.elevation - o.sill) * 12)} in below the ground outside: it needs a window well (and a well big enough to escape through if it serves a bedroom)`,
        );
    }
  const roomMsgs = roomChecks(project.rooms ?? [], { levels, walls: project.walls ?? {}, openings: project.openings ?? {}, openingType });
  out.problems.push(...roomMsgs);
  // the code report: every code check sorted under its rule, with the exit door, hallway and smoke alarm checks added (src/arch/codeChecks.js)
  if ((project.rooms ?? []).length) {
    const rooms = project.rooms,
      used = rooms.filter((r) => r.props && r.props.use !== 'other'),
      split = splitRoomChecks(roomMsgs),
      // the exit door is checked once the rooms have uses, so a cabinet-only room is not asked for one
      exit = used.length ? exitDoorCheck(walls, Object.values(project.openings ?? {}), rooms, openingType) : { checked: 0, problems: [] },
      halls = hallCheck(rooms),
      devices = (out.electric ?? []).map((e) => e.device),
      vicinity = smokeVicinityCheck(rooms, devices),
      elec = out.electrical?.problems ?? [],
      bedrooms = used.filter((r) => r.props.use === 'bedroom').length;
    out.problems.push(...[...exit.problems, ...halls.problems, ...vicinity.problems].map((t) => `Code: ${t}`));
    out.codeCheck = codeReport({
      egress: { checked: bedrooms, problems: split.egress },
      exit,
      halls,
      rooms: { checked: used.length, problems: split.rooms },
      stairs: { checked: out.stairs.length, problems: out.stairs.flatMap((p) => p.problems.map((t) => `${p.stair.name}: ${t}`)) },
      guards: {
        checked: out.railings.length + out.decks.length,
        problems: [
          ...out.railings.flatMap((p) => p.problems.map((t) => `${p.railing.name}: ${t}`)),
          ...out.decks.flatMap((p) => p.problems.filter((t) => /guard|railing|baluster/i.test(t)).map((t) => `${p.deck.name}: ${t}`)),
        ],
      },
      smoke: { checked: out.electrical ? Math.max(1, bedrooms) : 0, problems: [...elec.filter((t) => /smoke alarm/i.test(t)), ...vicinity.problems] },
      co: { checked: out.electrical ? 1 : 0, problems: elec.filter((t) => /carbon monoxide/i.test(t)) },
    });
  } else out.codeCheck = null;
  if (arch.foundation?.on && !basement && arch.foundation.type === 'basement')
    out.problems.push('Foundation: the type is Basement but no level is a basement: add one with Build > Add level, or choose another type');
  if (out.foundation) out.problems.push(...out.foundation.problems.map((t) => `Foundation: ${t}`));
  if (arch.site.points.length || arch.site.pad) out.problems.push(...out.site.problems.map((t) => `Site: ${t}`)); // an empty site is not a problem
  return out;
}
