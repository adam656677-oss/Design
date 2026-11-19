// @ts-check
// Materials for the 3D view and the GLB export: a small library (colour, roughness, and a pattern the 3D view draws as a texture), a default for each kind of surface, and a different
// material for one wall, roof or stair. Nothing is applied until a material is chosen, so a project keeps its plain colours by default. Pure: no drawing here; app/materialTextures.js
// paints the patterns. The GLB file carries each material's colour, roughness and metalness; the patterns show in the app (a GLB texture would need an image for each one).
const rgb = (hex) =>
  [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255, 1].map((v, i) =>
    i < 3 ? Math.round(v * 1000) / 1000 : 1,
  );
const M = (id, name, group, hex, pattern = 'none', { roughness = 0.8, metalness = 0, scale = 24 } = {}) => ({
  id,
  name,
  group,
  hex,
  color: rgb(hex),
  pattern,
  roughness,
  metalness,
  scale,
}); // scale: inches covered by one repeat of the pattern

export const MATERIALS = [
  M('paint-white', 'Paint, white', 'wall', '#f2f0ea', 'none', { roughness: 0.9 }),
  M('paint-warm', 'Paint, warm grey', 'wall', '#cfc6b8', 'none', { roughness: 0.9 }),
  M('paint-sage', 'Paint, sage', 'wall', '#a9b79a', 'none', { roughness: 0.9 }),
  M('paint-blue', 'Paint, blue grey', 'wall', '#9fb0bd', 'none', { roughness: 0.9 }),
  M('stucco', 'Stucco', 'wall', '#d9cdb6', 'stucco', { roughness: 0.95, scale: 36 }),
  M('brick-red', 'Brick, red', 'wall', '#a5523b', 'brick', { roughness: 0.9, scale: 32 }),
  M('siding-white', 'Lap siding, white', 'wall', '#ece9e1', 'siding', { roughness: 0.7, scale: 24 }),
  M('siding-grey', 'Lap siding, grey', 'wall', '#8f979e', 'siding', { roughness: 0.7, scale: 24 }),
  M('stone', 'Stone veneer', 'wall', '#9c968b', 'stone', { roughness: 0.95, scale: 36 }),
  M('cedar', 'Cedar boards', 'wall', '#b0764a', 'planks', { roughness: 0.75, scale: 24 }),
  M('shingle-grey', 'Asphalt shingles, grey', 'roof', '#5d6064', 'shingle', { roughness: 0.95, scale: 36 }),
  M('shingle-brown', 'Asphalt shingles, brown', 'roof', '#6b5443', 'shingle', { roughness: 0.95, scale: 36 }),
  M('shingle-black', 'Asphalt shingles, black', 'roof', '#2f3133', 'shingle', { roughness: 0.95, scale: 36 }),
  M('metal-grey', 'Standing seam metal, grey', 'roof', '#8b9299', 'metal', { roughness: 0.4, metalness: 0.6, scale: 24 }),
  M('metal-green', 'Standing seam metal, green', 'roof', '#3f5f4c', 'metal', { roughness: 0.4, metalness: 0.6, scale: 24 }),
  M('clay-tile', 'Clay tile', 'roof', '#b4623d', 'tile', { roughness: 0.85, scale: 24 }),
  M('oak', 'Oak flooring', 'floor', '#b98e55', 'planks', { roughness: 0.55, scale: 36 }),
  M('walnut', 'Walnut flooring', 'floor', '#6c4a33', 'planks', { roughness: 0.55, scale: 36 }),
  M('tile-light', 'Tile, light', 'floor', '#d8d6cf', 'tile', { roughness: 0.4, scale: 24 }),
  M('tile-dark', 'Tile, dark', 'floor', '#55585c', 'tile', { roughness: 0.4, scale: 24 }),
  M('carpet', 'Carpet', 'floor', '#a79c8c', 'stucco', { roughness: 1, scale: 12 }),
  M('concrete', 'Concrete', 'concrete', '#a8a8a3', 'concrete', { roughness: 0.95, scale: 48 }),
  M('concrete-dark', 'Concrete, dark', 'concrete', '#77777a', 'concrete', { roughness: 0.95, scale: 48 }),
  M('lumber', 'Framing lumber', 'wood', '#d3b078', 'planks', { roughness: 0.85, scale: 24 }),
  M('oak-stair', 'Oak', 'wood', '#a97c4a', 'planks', { roughness: 0.6, scale: 24 }),
  M('painted-white', 'Painted white', 'wood', '#f0eee8', 'none', { roughness: 0.6 }),
  M('grass', 'Grass', 'ground', '#6c8f45', 'grass', { roughness: 1, scale: 60 }),
  M('gravel', 'Gravel', 'ground', '#a49d90', 'stone', { roughness: 1, scale: 36 }),
  M('soil', 'Bare soil', 'ground', '#85684b', 'concrete', { roughness: 1, scale: 48 }),
];
const BY_ID = new Map(MATERIALS.map((m) => [m.id, m]));
export const materialById = (id) => BY_ID.get(id) ?? null;

// what each kind of 3D piece is made of, for choosing a default: category -> the library groups that suit it
export const MATERIAL_CATEGORIES = {
  wall: { label: 'Walls', groups: ['wall'] },
  gable: { label: 'Gable ends (the walls if none)', groups: ['wall'] },
  floor: { label: 'Floors', groups: ['floor'] },
  ceiling: { label: 'Ceilings', groups: ['wall'] },
  roof: { label: 'Roof', groups: ['roof'] },
  stair: { label: 'Stairs', groups: ['wood'] },
  framing: { label: 'Framing lumber', groups: ['wood'] },
  terrain: { label: 'Ground', groups: ['ground'] },
  foundation: { label: 'Foundation and slab', groups: ['concrete'] },
};
// the kind of a 3D node (extras.kind) to its category
const CATEGORY_OF = {
  wall: 'wall',
  floor: 'floor',
  ceiling: 'ceiling',
  roof: 'roof',
  gable: 'gable',
  stair: 'stair',
  'stair-risers': 'stair',
  framing: 'framing',
  wallFraming: 'framing',
  terrain: 'terrain',
  footing: 'foundation',
  stem: 'foundation',
  slab: 'foundation',
  'dormer-wall': 'gable',
  'dormer-roof': 'roof',
  'deck-framing': 'framing',
  chimney: 'wall',
};
export const categoryOfKind = (kind) => CATEGORY_OF[kind] ?? null;

export function normalizeMaterials(raw = {}) {
  const defaults = {};
  for (const k of Object.keys(MATERIAL_CATEGORIES)) if (BY_ID.has(raw.defaults?.[k])) defaults[k] = raw.defaults[k];
  const overrides = {};
  for (const [k, v] of Object.entries(raw.overrides ?? {})) if (BY_ID.has(v) && /^[a-z-]+:.+/i.test(k)) overrides[k] = v;
  return { defaults, overrides };
}
// the material of one piece: its own override, else the default of its category (a gable follows the walls), else none
export function materialFor(materials, kind, id) {
  if (!materials) return null;
  const own = materials.overrides?.[`${kind}:${id}`];
  if (own) return BY_ID.get(own) ?? null;
  const cat = CATEGORY_OF[kind];
  if (!cat) return null;
  const d = materials.defaults?.[cat] ?? (cat === 'gable' ? materials.defaults?.wall : undefined);
  return d ? (BY_ID.get(d) ?? null) : null;
}
// nodes with the chosen materials applied: colour, and a `material` the viewer and exporter read
export function applyMaterials(nodes, materials) {
  if (!materials || (!Object.keys(materials.defaults ?? {}).length && !Object.keys(materials.overrides ?? {}).length)) return nodes;
  return nodes.map((n) => {
    if (n.material) return n; // a layer of a wall type brings its own material
    const m = materialFor(materials, n.extras?.kind, n.extras?.id);
    if (!m) return n;
    return {
      ...n,
      color: m.color,
      material: { id: m.id, name: m.name, pattern: m.pattern, roughness: m.roughness, metalness: m.metalness, scale: m.scale, hex: m.hex },
    };
  });
}
