// @ts-check
// Plants: a library of common landscape plants and the placed plant (a point with a species, the size planted and its age).
// SIZES AND ZONES ARE TYPICAL VALUES from general horticultural references, not a nursery's catalogue: a plant's mature size varies
// with the cultivar, the climate and the soil. Confirm with a local nursery or extension service. Zones are USDA hardiness zones.
// Plan feet; heights and spreads in feet. Pure.
import { cleanModel } from '../core/modelImport.js';

// type: tree (deciduous), evergreen, ornamental (small tree), shrub, perennial, grass, groundcover
// [label, botanical name, type, mature height, mature spread, zone low, zone high, sun, water, years to mature size]
const RAW = [
  ['Red maple', 'Acer rubrum', 'tree', 50, 35, 3, 9, 'full sun to part shade', 'medium', 30],
  ['Sugar maple', 'Acer saccharum', 'tree', 70, 45, 3, 8, 'full sun to part shade', 'medium', 40],
  ['Northern red oak', 'Quercus rubra', 'tree', 70, 50, 4, 8, 'full sun', 'medium', 40],
  ['Pin oak', 'Quercus palustris', 'tree', 65, 40, 4, 8, 'full sun', 'medium', 35],
  ['Honeylocust (thornless)', 'Gleditsia triacanthos var. inermis', 'tree', 50, 35, 4, 9, 'full sun', 'low', 25],
  ['River birch', 'Betula nigra', 'tree', 50, 40, 4, 9, 'full sun to part shade', 'high', 25],
  ['London planetree', 'Platanus x acerifolia', 'tree', 80, 60, 5, 8, 'full sun', 'medium', 40],
  ['Ginkgo', 'Ginkgo biloba', 'tree', 60, 35, 3, 8, 'full sun', 'medium', 40],
  ['Tulip tree', 'Liriodendron tulipifera', 'tree', 80, 40, 4, 9, 'full sun', 'medium', 35],
  ['Littleleaf linden', 'Tilia cordata', 'tree', 50, 35, 3, 7, 'full sun', 'medium', 30],
  ['Eastern white pine', 'Pinus strobus', 'evergreen', 70, 30, 3, 8, 'full sun', 'medium', 35],
  ['Norway spruce', 'Picea abies', 'evergreen', 60, 30, 2, 7, 'full sun', 'medium', 35],
  ['Colorado blue spruce', 'Picea pungens', 'evergreen', 50, 20, 2, 7, 'full sun', 'low', 35],
  ['Eastern red cedar', 'Juniperus virginiana', 'evergreen', 40, 15, 2, 9, 'full sun', 'low', 30],
  ['Green Giant arborvitae', "Thuja 'Green Giant'", 'evergreen', 50, 15, 5, 8, 'full sun to part shade', 'medium', 20],
  ['Southern magnolia', 'Magnolia grandiflora', 'evergreen', 60, 35, 6, 10, 'full sun to part shade', 'medium', 40],
  ['Live oak', 'Quercus virginiana', 'evergreen', 50, 70, 8, 10, 'full sun', 'low', 50],
  ['Flowering dogwood', 'Cornus florida', 'ornamental', 25, 25, 5, 9, 'part shade', 'medium', 20],
  ['Eastern redbud', 'Cercis canadensis', 'ornamental', 25, 25, 4, 9, 'full sun to part shade', 'medium', 15],
  ['Japanese maple', 'Acer palmatum', 'ornamental', 20, 20, 5, 8, 'part shade', 'medium', 25],
  ['Serviceberry', 'Amelanchier x grandiflora', 'ornamental', 20, 20, 4, 8, 'full sun to part shade', 'medium', 15],
  ['Crape myrtle', 'Lagerstroemia indica', 'ornamental', 20, 15, 7, 9, 'full sun', 'low', 10],
  ['Crabapple', 'Malus spp.', 'ornamental', 20, 20, 4, 8, 'full sun', 'medium', 15],
  ['Boxwood', 'Buxus sempervirens', 'shrub', 5, 5, 5, 8, 'full sun to part shade', 'medium', 15],
  ['Hydrangea (bigleaf)', 'Hydrangea macrophylla', 'shrub', 5, 5, 6, 9, 'part shade', 'high', 5],
  ['Panicle hydrangea', 'Hydrangea paniculata', 'shrub', 10, 8, 3, 8, 'full sun to part shade', 'medium', 5],
  ['Knock Out rose', "Rosa 'Radrazz'", 'shrub', 4, 4, 5, 9, 'full sun', 'medium', 3],
  ['Inkberry holly', 'Ilex glabra', 'shrub', 7, 7, 4, 9, 'full sun to part shade', 'medium', 8],
  ['Rhododendron', 'Rhododendron catawbiense', 'shrub', 8, 8, 4, 8, 'part shade', 'medium', 10],
  ['Lilac', 'Syringa vulgaris', 'shrub', 12, 10, 3, 7, 'full sun', 'medium', 8],
  ['Spirea', 'Spiraea japonica', 'shrub', 3, 4, 4, 8, 'full sun', 'medium', 3],
  ['Burning bush (dwarf)', "Euonymus alatus 'Compactus'", 'shrub', 8, 8, 4, 8, 'full sun', 'medium', 8],
  ['Red twig dogwood', 'Cornus sericea', 'shrub', 8, 10, 2, 8, 'full sun to part shade', 'high', 5],
  ['Black-eyed Susan', 'Rudbeckia fulgida', 'perennial', 2.5, 2, 3, 9, 'full sun', 'low', 2],
  ['Purple coneflower', 'Echinacea purpurea', 'perennial', 3, 2, 3, 9, 'full sun', 'low', 2],
  ['Hosta', 'Hosta spp.', 'perennial', 2, 3, 3, 9, 'shade', 'medium', 3],
  ['Daylily', 'Hemerocallis spp.', 'perennial', 2, 2, 3, 9, 'full sun', 'low', 2],
  ['Catmint', 'Nepeta x faassenii', 'perennial', 2, 2.5, 3, 8, 'full sun', 'low', 2],
  ['Lavender', 'Lavandula angustifolia', 'perennial', 2, 2, 5, 8, 'full sun', 'low', 2],
  ['Karl Foerster feather reed grass', "Calamagrostis x acutiflora 'Karl Foerster'", 'grass', 5, 2, 4, 9, 'full sun', 'medium', 2],
  ['Little bluestem', 'Schizachyrium scoparium', 'grass', 3, 1.5, 3, 9, 'full sun', 'low', 2],
  ['Fountain grass', 'Pennisetum alopecuroides', 'grass', 3, 3, 5, 9, 'full sun', 'medium', 2],
  ['Switchgrass', 'Panicum virgatum', 'grass', 5, 3, 4, 9, 'full sun', 'low', 2],
  ['Creeping phlox', 'Phlox subulata', 'groundcover', 0.5, 2, 3, 9, 'full sun', 'low', 2],
  ['Pachysandra', 'Pachysandra terminalis', 'groundcover', 0.75, 1.5, 4, 8, 'shade', 'medium', 3],
  ['Creeping juniper', 'Juniperus horizontalis', 'groundcover', 1, 6, 3, 9, 'full sun', 'low', 5],
  ['Vinca (periwinkle)', 'Vinca minor', 'groundcover', 0.5, 2, 4, 8, 'part shade to shade', 'medium', 2],
];

export const PLANT_TYPES = {
  tree: 'Shade tree',
  evergreen: 'Evergreen tree',
  ornamental: 'Ornamental tree',
  shrub: 'Shrub',
  perennial: 'Perennial',
  grass: 'Ornamental grass',
  groundcover: 'Ground cover',
};

const key = (label) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
export const PLANTS = Object.fromEntries(
  RAW.map(([label, botanical, type, height, spread, zoneLo, zoneHi, sun, water, years]) => [
    key(label),
    { label, botanical, type, height, spread, zoneLo, zoneHi, sun, water, years },
  ]),
);

const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);

export function normalizePlant(raw = {}) {
  const species = PLANTS[raw.species] ? raw.species : 'red-maple';
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? PLANTS[species].label).slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    species,
    x: num(raw.x, 0, -1e6, 1e6),
    y: num(raw.y, 0, -1e6, 1e6),
    // the size it goes in at: caliper (in) for trees, container (gal) for the rest; and its spread when planted (ft)
    planted: String(raw.planted ?? (['tree', 'evergreen', 'ornamental'].includes(PLANTS[species].type) ? '2 in caliper' : '3 gal')).slice(0, 30),
    plantedSpread: num(raw.plantedSpread, Math.min(PLANTS[species].spread, ['tree', 'evergreen'].includes(PLANTS[species].type) ? 5 : 1.5), 0.2, 100),
    price: num(raw.price, 0, 0, 1e6),
    // a 3D model (GLB or OBJ) drawn stretched to the plant's spread and height at the year shown, instead of the simple crown
    model3d: cleanModel(raw.model3d),
  };
}

/** the size of a plant `years` after planting: straight-line growth from the planted size to maturity (a rough guide) */
export function sizeAt(p, years) {
  const s = PLANTS[p.species],
    t = Math.max(0, Math.min(1, years / s.years));
  const spread = p.plantedSpread + (s.spread - p.plantedSpread) * t,
    height = Math.max(spread * (s.height / s.spread), 0.3);
  return { spread: Math.round(spread * 100) / 100, height: Math.round(Math.min(height, s.height) * 100) / 100 };
}

/**
 * @param {any} input
 * @param {{ zone?: number|null, years?: number }} [opt] the site's hardiness zone (checks the plant can live there) and the age to draw it at
 */
export function planPlant(input, { zone = null, years = 0 } = {}) {
  const p = normalizePlant(input),
    s = PLANTS[p.species],
    problems = [],
    notes = [];
  if (zone !== null && (zone < s.zoneLo || zone > s.zoneHi)) problems.push(`${s.label} grows in zones ${s.zoneLo} to ${s.zoneHi}; this site is zone ${zone}`);
  const now = sizeAt(p, years);
  return { plant: p, species: s, now, mature: { spread: s.spread, height: s.height }, problems, notes, ok: problems.length === 0 };
}

/** crowding: plants whose mature spreads overlap by more than a third of the smaller one, and trees closer to the house than half their spread */
export function plantChecks(plants, housePts = []) {
  const problems = [],
    notes = [];
  for (let i = 0; i < plants.length; i++)
    for (let j = i + 1; j < plants.length; j++) {
      const A = plants[i],
        B = plants[j],
        d = Math.hypot(A.plant.x - B.plant.x, A.plant.y - B.plant.y),
        ra = A.mature.spread / 2,
        rb = B.mature.spread / 2;
      if (ra + rb - d > Math.min(ra, rb) * (2 / 3))
        notes.push(`${A.plant.name} and ${B.plant.name} are ${d.toFixed(1)} ft apart; at full size they will crowd each other`);
    }
  for (const P of plants)
    if (['tree', 'evergreen'].includes(P.species.type) && housePts.length) {
      const d = Math.min(...housePts.map((q) => Math.hypot(q.x - P.plant.x, q.y - P.plant.y)));
      if (d < P.mature.spread / 2) notes.push(`${P.plant.name} is ${d.toFixed(1)} ft from the house; its branches will reach about ${P.mature.spread / 2} ft`);
    }
  return { problems, notes };
}

/**
 * The plant schedule: one row per species and planted size, with the count, the closest spacing between plants of that row, and cost.
 * @param {any[]} plants planPlant results
 */
export function plantSchedule(plants) {
  const rows = new Map();
  for (const P of plants) {
    const k = `${P.plant.species}|${P.plant.planted}`;
    const r = rows.get(k) ?? {
      key: k,
      label: P.species.label,
      botanical: P.species.botanical,
      type: P.species.type,
      planted: P.plant.planted,
      mature: `${P.species.height}' x ${P.species.spread}'`,
      items: [],
    };
    r.items.push(P.plant);
    rows.set(k, r);
  }
  const order = Object.keys(PLANT_TYPES);
  return [...rows.values()]
    .map((r) => {
      let spacing = null;
      for (let i = 0; i < r.items.length; i++)
        for (let j = i + 1; j < r.items.length; j++) {
          const d = Math.hypot(r.items[i].x - r.items[j].x, r.items[i].y - r.items[j].y);
          if (spacing === null || d < spacing) spacing = d;
        }
      const cost = r.items.reduce((a, p) => a + (p.price || 0), 0);
      const { items, ...rest } = r;
      return { ...rest, count: items.length, spacing: spacing === null ? null : Math.round(spacing * 10) / 10, cost: Math.round(cost * 100) / 100 };
    })
    .sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || a.label.localeCompare(b.label));
}
