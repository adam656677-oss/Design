// @ts-check
// Construction details: three typical sections drawn from the project's own settings, not from a stock picture.
// - The footing: the footing, stem wall or thickened slab edge, the grade and the frost line, and the sill and wall above.
// - The wall section: the layers of the exterior wall type, the plates and the wall height.
// - The roof edge: the wall top, the rafter at the roof's pitch, the overhang and the fascia, soffit and gutter when the roof has them.
// Each detail is shapes in inches: x runs outward from the outside face of the wall (negative is outside), y runs up. The shapes are
// polygons, lines and dimensions, and each has a note for its label. The drawing goes in app/detailSvg.js.
// The sizes come from the project. Anchor bolts, flashing and fasteners are named but not sized: those come from your local code and
// your engineer. Pure.
import { feetToInches } from '../core/scale.js';
import { normalizeFoundation } from './foundation.js';
import { wallTypeById, BUILTIN_WALL_TYPES } from './wallTypes.js';
import { TRIM_DEFAULTS } from './roofTrim.js';

const LUMBER_DEPTH = { '2x4': 3.5, '2x6': 5.5, '2x8': 7.25, '2x10': 9.25, '2x12': 11.25 };
const r2 = (x) => Math.round(x * 100) / 100;
const rect = (x0, y0, x1, y1) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];
const fmt = (inches) => {
  const v = Math.round(inches * 8) / 8,
    whole = Math.floor(v),
    frac = v - whole;
  const f = frac ? { 0.125: '1/8', 0.25: '1/4', 0.375: '3/8', 0.5: '1/2', 0.625: '5/8', 0.75: '3/4', 0.875: '7/8' }[frac] : '';
  return `${whole || !f ? whole : ''}${whole && f ? ' ' : ''}${f}"`;
};
// the material class of a wall layer, for the hatch
const layerClass = (l) =>
  /concrete|block/i.test(l.name)
    ? 'concrete'
    : /stud/i.test(l.name)
      ? 'wood'
      : /air/i.test(l.name)
        ? 'air'
        : /brick|stone|stucco/i.test(l.name)
          ? 'masonry'
          : 'finish';

// the wall type the details use: the type on most exterior walls, else the first exterior wall's type, else the 2x6 siding wall
export function detailWallType(view) {
  const arch = view.arch ?? {},
    count = new Map();
  for (const w of Object.values(view.project?.walls ?? {})) {
    const t = wallTypeById(arch.wallTypes, w.type);
    if (t?.kind === 'exterior') count.set(t.id, (count.get(t.id) ?? 0) + 1);
  }
  const best = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return { type: wallTypeById(arch.wallTypes, best) ?? BUILTIN_WALL_TYPES.find((t) => t.id === 'ext-2x6-siding'), assumed: !best };
}

// the wall's layers as strips from the outside face (x = 0) inward (x > 0), between y0 and y1
function wallStrips(type, y0, y1) {
  let x = 0;
  const shapes = [];
  for (const l of type.layers) {
    shapes.push({ kind: 'poly', cls: layerClass(l), pts: rect(x, y0, x + l.thickness, y1), note: `${l.name}, ${fmt(l.thickness)}` });
    x += l.thickness;
  }
  return { shapes, thickness: x };
}

// the footing: a stem wall (stem, crawl or basement) or a slab with a thickened edge
export function footingDetail(view) {
  const built = view.arch?.foundation?.settings ?? null,
    f = normalizeFoundation(built ?? {}),
    { type, assumed } = detailWallType(view),
    shapes = [],
    problems = [],
    notes = [];
  const grade = 0,
    top = f.aboveGrade;
  let footBottom;
  if (f.type === 'slab') {
    // the slab and its thickened edge, poured together
    const edge = f.footingWidth,
      bottom = top - f.slabThickness - f.footingDepth;
    footBottom = bottom;
    shapes.push({
      kind: 'poly',
      cls: 'concrete',
      pts: [
        { x: 0, y: top },
        { x: 48, y: top },
        { x: 48, y: top - f.slabThickness },
        { x: edge + 8, y: top - f.slabThickness },
        { x: edge, y: bottom },
        { x: 0, y: bottom },
      ],
      note: `Slab ${fmt(f.slabThickness)} with a thickened edge ${fmt(edge)} wide, ${fmt(f.slabThickness + f.footingDepth)} deep`,
    });
  } else {
    const st = f.stemThickness,
      footTop = top - f.stemHeight,
      spread = (f.footingWidth - st) / 2;
    footBottom = footTop - f.footingDepth;
    shapes.push({ kind: 'poly', cls: 'concrete', pts: rect(0, footTop, st, top), note: `Stem wall ${fmt(st)} thick, ${fmt(f.stemHeight)} tall` });
    shapes.push({
      kind: 'poly',
      cls: 'concrete',
      pts: rect(-spread, footBottom, st + spread, footTop),
      note: `Footing ${fmt(f.footingWidth)} wide x ${fmt(f.footingDepth)} deep`,
    });
    if (f.type === 'basement')
      shapes.push({
        kind: 'poly',
        cls: 'concrete',
        pts: rect(st, footTop + 0.01, st + 36, footTop + f.slabThickness),
        note: `Floor slab ${fmt(f.slabThickness)}`,
      });
  }
  // the sill and a short piece of the wall above
  const sillTop = top + 1.5;
  shapes.push({
    kind: 'poly',
    cls: 'wood',
    pts: rect(0, top, LUMBER_DEPTH[type.layers.find((l) => l.stud)?.stud ?? '2x6'] ?? 5.5, sillTop),
    note: 'Treated sill plate; anchor bolts per local code',
  });
  const ws = wallStrips(type, sillTop, sillTop + 18);
  shapes.push(...ws.shapes);
  // the ground outside and the frost line
  shapes.push({
    kind: 'line',
    cls: 'grade',
    a: { x: -30, y: grade },
    b: { x: 0, y: grade },
    note: `Finished grade, ${fmt(f.aboveGrade)} below the top of the ${f.type === 'slab' ? 'slab' : 'stem'}`,
  });
  shapes.push({
    kind: 'line',
    cls: 'frost',
    a: { x: -30, y: -f.frostDepth },
    b: { x: 40, y: -f.frostDepth },
    note: `Frost depth ${fmt(f.frostDepth)} (use the local figure)`,
  });
  shapes.push({ kind: 'dim', a: { x: -36, y: footBottom }, b: { x: -36, y: grade }, text: fmt(grade - footBottom) });
  if (footBottom > -f.frostDepth + 1e-6)
    problems.push(
      `The bottom of the footing is ${fmt(-footBottom)} below grade, above the ${fmt(f.frostDepth)} frost depth: make the stem taller or the footing deeper`,
    );
  if (!built) notes.push('The foundation is not turned on: drawn with the default sizes (Structure, Foundation sets them)');
  if (assumed) notes.push('No exterior wall has a wall type yet: the wall above is drawn as 2x6 studs with sheathing and siding');
  return { id: 'footing', title: f.type === 'slab' ? 'Slab edge' : 'Footing and stem wall', shapes, problems, notes, depthBelowGrade: r2(grade - footBottom) };
}

// the wall section: the wall type's layers from the floor to the plates under the ceiling
export function wallSectionDetail(view) {
  const { type, assumed } = detailWallType(view),
    walls = Object.values(view.project?.walls ?? {}),
    hFt = walls.length ? Math.max(...walls.map((w) => w.height ?? 8)) : 8,
    H = feetToInches(hFt),
    shapes = [],
    notes = [];
  const ws = wallStrips(type, 0, H);
  shapes.push(...ws.shapes);
  const stud = type.layers.find((l) => l.stud);
  if (stud) {
    // the plates: one at the bottom, two at the top, across the stud layer
    let x0 = 0;
    for (const l of type.layers) {
      if (l === stud) break;
      x0 += l.thickness;
    }
    shapes.push({ kind: 'poly', cls: 'wood', pts: rect(x0, 0, x0 + stud.thickness, 1.5), note: 'Bottom plate' });
    shapes.push({ kind: 'poly', cls: 'wood', pts: rect(x0, H - 3, x0 + stud.thickness, H), note: 'Double top plate' });
  }
  shapes.push({ kind: 'line', cls: 'floor', a: { x: ws.thickness, y: 0 }, b: { x: ws.thickness + 30, y: 0 }, note: 'Finished floor' });
  shapes.push({ kind: 'dim', a: { x: ws.thickness + 36, y: 0 }, b: { x: ws.thickness + 36, y: H }, text: `${r2(hFt)} ft` });
  shapes.push({ kind: 'dim', a: { x: 0, y: H + 8 }, b: { x: ws.thickness, y: H + 8 }, text: fmt(ws.thickness) });
  if (assumed) notes.push('No exterior wall has a wall type yet: drawn as 2x6 studs with sheathing and siding');
  return { id: 'wall', title: `Wall section: ${type.label}`, shapes, problems: [], notes, thickness: r2(ws.thickness), height: r2(hFt) };
}

// the roof edge at an eave: the wall top, the rafter at the pitch, the overhang, and the fascia, soffit and gutter when the roof has them
export function eaveDetail(view) {
  const rp = (view.arch?.roofs ?? []).find((r) => r.roof) ?? null;
  if (!rp) return null;
  const roof = rp.roof,
    { type } = detailWallType(view),
    shapes = [],
    notes = [];
  const slope = roof.pitch / 12,
    depth = roof.framing === 'trusses' ? 3.5 : (LUMBER_DEPTH[roof.rafterSize] ?? 7.25),
    over = roof.overhang,
    plateTop = 0;
  const ws = wallStrips(type, plateTop - 30, plateTop);
  shapes.push(...ws.shapes);
  // the rafter's underside sits on the outside of the plate (the birdsmouth), rising inward at the pitch
  const inner = ws.thickness + 12,
    under = (x) => plateTop + (x - 0) * slope,
    vert = depth * Math.sqrt(1 + slope * slope); // the rafter's depth measured plumb
  const tail = -over;
  shapes.push({
    kind: 'poly',
    cls: 'wood',
    pts: [
      { x: tail, y: under(tail) },
      { x: inner, y: under(inner) },
      { x: inner, y: under(inner) + vert },
      { x: tail, y: under(tail) + vert },
    ],
    note: `${roof.framing === 'trusses' ? 'Truss top chord (2x4)' : `Rafter ${roof.rafterSize}`} at ${roof.pitch} in 12`,
  });
  shapes.push({
    kind: 'line',
    cls: 'sheathing',
    a: { x: tail, y: under(tail) + vert + 0.75 },
    b: { x: inner, y: under(inner) + vert + 0.75 },
    note: 'Roof sheathing and roofing',
  });
  const tailBottom = under(tail);
  if (roof.trim.fascia)
    shapes.push({
      kind: 'poly',
      cls: 'finish',
      pts: rect(tail - 1.5, tailBottom + vert - TRIM_DEFAULTS.fascia, tail, tailBottom + vert),
      note: `Fascia ${fmt(TRIM_DEFAULTS.fascia)}`,
    });
  if (roof.trim.soffit) shapes.push({ kind: 'poly', cls: 'finish', pts: rect(tail, tailBottom - 0.375, 0, tailBottom), note: 'Soffit panel, level, vented' });
  if (roof.trim.gutters) {
    const gx = tail - 1.5,
      gy = tailBottom + vert - 1;
    shapes.push({
      kind: 'poly',
      cls: 'metal',
      pts: [
        { x: gx, y: gy },
        { x: gx - TRIM_DEFAULTS.gutterWidth, y: gy },
        { x: gx - TRIM_DEFAULTS.gutterWidth + 0.5, y: gy - TRIM_DEFAULTS.gutterDepth },
        { x: gx, y: gy - TRIM_DEFAULTS.gutterDepth },
      ],
      note: `Gutter ${fmt(TRIM_DEFAULTS.gutterWidth)} K-style`,
    });
  }
  shapes.push({ kind: 'dim', a: { x: tail, y: plateTop - 36 }, b: { x: 0, y: plateTop - 36 }, text: `${fmt(over)} overhang` });
  if (!roof.trim.fascia && !roof.trim.soffit && !roof.trim.gutters)
    notes.push('The roof has no fascia, soffit or gutters turned on: only the rafter tail is drawn');
  notes.push('Flashing, ventilation and the drip edge are not drawn: follow the roofing maker and your local code');
  return { id: 'eave', title: `Roof edge: ${roof.name}`, shapes, problems: [], notes, overhang: over, pitch: roof.pitch };
}

// the details that apply to this project: the footing once the foundation is on, the roof edge once there is a roof, and the wall
// section with either of those or once an exterior wall has a wall type. A cabinet-only project gets none.
export function constructionDetails(view) {
  if (!Object.keys(view.project?.walls ?? {}).length) return [];
  const footing = view.arch?.foundation?.settings ? footingDetail(view) : null,
    eave = eaveDetail(view),
    typed = !detailWallType(view).assumed;
  return [footing, footing || eave || typed ? wallSectionDetail(view) : null, eave].filter((d) => d !== null);
}
