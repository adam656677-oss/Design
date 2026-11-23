// Cut list for the shop-built cabinets of a project. A cabinet placed from the shop catalog (vendor id SHOP_VENDOR) carries its construction as
// catalog options (frameless or face-frame, number of doors, drawers and shelves); this turns each one into parts with custom.js and joinery.js,
// then adds them up for the whole project: one grouped cut list, sheets by material and thickness, edge banding, solid wood, hardware, fasteners
// and (when prices are given) the cost of materials. Inches; money is integer cents. Cabinets from any other catalog are not built here: the
// maker supplies them already made.
//
// Assumptions (none confirmed by a cabinetmaker; see the Default dimension review in CHECKLIST.md): the carcass is 3/4 in shallower than the cabinet
// (doors and drawer fronts take the front 3/4 in); drawers beside doors are 6 in high, otherwise equal drawers fill the front; the sheet count is an
// upper-bound row packing, not a nesting layout.
import { buildManufacturing } from './manufacturing.js';
import { estimateSheets, bandingLength, hardwoodBoardFeet } from './custom.js';
import { TOE_KICK_HEIGHT, EDGE_REVEAL, DOOR_GAP, FRONT_THICKNESS } from './dimensions.js';
import { fmtIn } from './elevation.js';
import { sqFtToSqIn, sqInToSqFt } from '../core/scale.js';

export const SHOP_VENDOR = 'shop-built';
export const isShopItem = (it) => it?.snapshot?.vendor === SHOP_VENDOR;

export const SHOP_DEFAULTS = {
  sheet: { width: 48, length: 96 },
  drawerFrontHeight: 6,
  prices: {
    sheets: { 'plywood:0.75': 0, 'plywood:0.5': 0, 'back:0.25': 0 },
    hardwoodBoardFootCents: 0,
    hardware: { hinges: 0, shelfPins: 0, slidePairs: 0, underSlidePairs: 0, pulls: 0, pocketScrews: 0, lazySusans: 0 },
  },
};
const HARDWARE_LABELS = {
  hinges: 'Hinges',
  shelfPins: 'Shelf pins',
  slidePairs: 'Drawer slide pairs',
  underSlidePairs: 'Undermount slide pairs',
  lazySusans: 'Lazy Susans (pie-cut, two shelves)',
  pulls: 'Pulls',
  pocketScrews: 'Pocket screws',
};
const FASTENER_LABELS = {
  backFasteners: 'Back fasteners',
  pocketScrews: 'Stretcher pocket screws',
  toeKickScrews: 'Toe kick screws',
  frameBrads: 'Frame brads',
  slideScrews: 'Slide screws',
  pinHoles: 'Shelf-pin holes (drilled)',
};
export const sheetLabel = (material, thickness) => `${material === 'back' ? 'Back panel' : material === 'plywood' ? 'Plywood' : material} ${fmtIn(thickness)}`;

export function normalizeShop(input = {}) {
  const s = {
    ...SHOP_DEFAULTS,
    ...input,
    sheet: { ...SHOP_DEFAULTS.sheet, ...(input.sheet ?? {}) },
    prices: {
      ...SHOP_DEFAULTS.prices,
      ...(input.prices ?? {}),
      sheets: { ...SHOP_DEFAULTS.prices.sheets, ...(input.prices?.sheets ?? {}) },
      hardware: { ...SHOP_DEFAULTS.prices.hardware, ...(input.prices?.hardware ?? {}) },
    },
  };
  for (const [k, label] of [
    ['width', 'Sheet width'],
    ['length', 'Sheet length'],
  ])
    if (!(Number.isFinite(s.sheet[k]) && s.sheet[k] > 0)) throw new Error(`${label} must be a positive number`);
  if (!(Number.isFinite(s.drawerFrontHeight) && s.drawerFrontHeight > 0)) throw new Error('Drawer front height must be a positive number');
  const cents = (v, what) => {
    if (!Number.isSafeInteger(v) || v < 0) throw new Error(`${what} must be integer cents, zero or more`);
  };
  for (const [k, v] of Object.entries(s.prices.sheets)) cents(v, `Sheet price (${k})`);
  cents(s.prices.hardwoodBoardFootCents, 'Hardwood price');
  for (const [k, v] of Object.entries(s.prices.hardware)) cents(v, `Hardware price (${k})`);
  return s;
}

// plywood first, then back panels, then anything else; thickest first
const RANK = { plywood: 0, back: 1 };
const byMaterial = (a, b) => (RANK[a.material] ?? 2) - (RANK[b.material] ?? 2) || a.material.localeCompare(b.material) || b.thickness - a.thickness;
const floor16 = (x) => Math.floor(x * 16 + 1e-9) / 16;

// The designer's choices for one cabinet. `item.design` (set from the designer dialog) overrides the catalog options it started from;
// a cabinet with no design is described by its options alone. All fields are always filled in the result.
//   construction 'frameless' | 'face-frame'; doorStyle 'overlay' | 'inset' (face-frame only); doors, shelves: counts;
//   drawers: front heights top to bottom (inches; for a face-frame cabinet the opening heights); falseFronts: heights of fixed fronts above the drawers;
//   mullions: bars across every door.
export const DESIGN_LIMITS = { doors: 3, shelves: 5, drawers: 6, falseFronts: 2, mullions: 3 };
//   doorProfile 'slab' | 'shaker' | 'glass'; drawerBox { sides, material, joinery, slide } (see custom.js); blind { width, side } a blind corner.
export const DRAWER_BOX_DEFAULTS = { sides: 0.5, material: 'plywood', joinery: 'butt', slide: 'side' };
export function effectiveDesign(item, { drawerFrontHeight = SHOP_DEFAULTS.drawerFrontHeight } = {}) {
  const o = item.snapshot?.options ?? {},
    d = item.design ?? {};
  const construction = d.construction ?? o.construction ?? 'frameless',
    doors = d.doors ?? Number(o.doors ?? 0),
    shelves = d.shelves ?? Number(o.shelves ?? 0);
  const height = item.top - item.bottom,
    toe = item.type === 'wall' ? 0 : TOE_KICK_HEIGHT,
    frontH = height - toe;
  let drawers = d.drawers;
  if (!drawers) {
    const n = Number(o.drawers ?? 0);
    if (!n) drawers = [];
    else if (doors) drawers = Array(n).fill(drawerFrontHeight);
    else if (construction === 'face-frame')
      drawers = Array(n).fill(floor16((frontH - 4 - 2 * (n - 1)) / n)); // leaves room for rails of up to 2 in
    else drawers = Array(n).fill(floor16((frontH - 2 * EDGE_REVEAL - (n - 1) * DOOR_GAP) / n));
  }
  return {
    construction,
    doorStyle: d.doorStyle ?? 'overlay',
    doors,
    shelves,
    drawers: [...drawers],
    falseFronts: [...(d.falseFronts ?? [])],
    mullions: { vertical: d.mullions?.vertical ?? 0, horizontal: d.mullions?.horizontal ?? 0 },
    doorProfile: d.doorProfile ?? o.doorProfile ?? 'slab',
    drawerBox: { ...DRAWER_BOX_DEFAULTS, ...(d.drawerBox ?? {}) },
    blind: d.blind ?? null,
    custom: !!item.design,
  };
}

// Checks a design from the dialog and returns it clean. Whether the cabinet can be built with it is for buildManufacturing to say.
export function normalizeDesign(input, { type } = {}) {
  const count = (v, max, what) => {
    if (!Number.isInteger(v) || v < 0 || v > max) throw new Error(`${what} must be a whole number from 0 to ${max}`);
    return v;
  };
  const heights = (xs, max, what) => {
    if (!Array.isArray(xs) || xs.length > max) throw new Error(`${what}: at most ${max} heights`);
    for (const x of xs) if (!(Number.isFinite(x) && x > 0 && x <= 60)) throw new Error(`${what}: every height must be a number above 0 and up to 60 in`);
    return xs.map((x) => Math.round(x * 16) / 16);
  };
  if (!['frameless', 'face-frame'].includes(input.construction)) throw new Error('Construction must be frameless or face-frame');
  if (!['overlay', 'inset'].includes(input.doorStyle ?? 'overlay')) throw new Error('Door style must be overlay or inset');
  const d = {
    construction: input.construction,
    doorStyle: input.doorStyle ?? 'overlay',
    doors: count(input.doors, DESIGN_LIMITS.doors, 'Doors'),
    shelves: count(input.shelves, DESIGN_LIMITS.shelves, 'Shelves'),
    drawers: heights(input.drawers ?? [], DESIGN_LIMITS.drawers, 'Drawers'),
    falseFronts: heights(input.falseFronts ?? [], DESIGN_LIMITS.falseFronts, 'False fronts'),
    mullions: {
      vertical: count(input.mullions?.vertical ?? 0, DESIGN_LIMITS.mullions, 'Vertical mullions'),
      horizontal: count(input.mullions?.horizontal ?? 0, DESIGN_LIMITS.mullions, 'Horizontal mullions'),
    },
  };
  const profile = input.doorProfile ?? 'slab';
  if (!['slab', 'shaker', 'glass'].includes(profile)) throw new Error('Door profile must be slab, shaker or glass');
  d.doorProfile = profile;
  const box = { ...DRAWER_BOX_DEFAULTS, ...(input.drawerBox ?? {}) };
  if (![0.5, 0.625].includes(Number(box.sides))) throw new Error('Drawer box sides must be 1/2 or 5/8 in');
  if (!['plywood', 'hardwood'].includes(box.material)) throw new Error('Drawer box material must be plywood or hardwood');
  if (!['butt', 'dovetail'].includes(box.joinery)) throw new Error('Drawer box joinery must be butt or dovetail');
  if (!['side', 'under'].includes(box.slide)) throw new Error('Drawer slides must be side-mount or undermount');
  d.drawerBox = { sides: Number(box.sides), material: box.material, joinery: box.joinery, slide: box.slide };
  if (input.blind) {
    const w = Math.round(Number(input.blind.width) * 16) / 16;
    if (!(w > 0)) throw new Error('The blind panel width must be a number above 0');
    if (!['left', 'right'].includes(input.blind.side)) throw new Error('The blind side must be left or right');
    if (d.construction !== 'frameless') throw new Error('A blind corner is built frameless here');
    if (!d.doors) throw new Error('A blind corner needs a door');
    d.blind = { width: w, side: input.blind.side };
  } else d.blind = null;
  if (type === 'wall' && d.drawers.length) throw new Error('A wall cabinet has no drawers');
  if ((d.mullions.vertical || d.mullions.horizontal) && !d.doors) throw new Error('Mullions need doors');
  return d;
}

// A placed shop cabinet -> input for custom.js buildCabinet.
export function shopInput(item, settings = {}) {
  // a lazy Susan corner is built as it is: its footprint is the corner square, its legs the usual base depth (src/cabinets/custom.js)
  if (item.corner?.kind === 'lazySusan')
    return {
      type: 'corner',
      corner: { kind: 'lazySusan' },
      doors: 2, // the pie-cut pair (for the sketch; the builder makes them itself)
      width: item.width,
      height: item.top - item.bottom,
      depth: 24 - FRONT_THICKNESS,
      ...(item.design?.doorProfile && item.design.doorProfile !== 'slab' ? { doorProfile: item.design.doorProfile } : {}),
    };
  const d = effectiveDesign(item, settings),
    ff = d.construction === 'face-frame';
  return {
    type: item.type,
    construction: d.construction,
    width: item.width,
    height: item.top - item.bottom,
    depth: item.depth - FRONT_THICKNESS,
    doors: d.doors,
    shelves: d.shelves,
    ...(d.drawers.length ? (ff ? { drawerOpenings: d.drawers } : { drawerFronts: d.drawers }) : {}),
    ...(d.falseFronts.length ? { falseFronts: d.falseFronts } : {}),
    ...(d.mullions.vertical || d.mullions.horizontal ? { mullions: { ...d.mullions } } : {}),
    ...(ff ? { doorStyle: d.doorStyle } : {}),
    // only what differs from the plain cabinet, so an existing design builds exactly as before
    ...(d.doorProfile !== 'slab' ? { doorProfile: d.doorProfile } : {}),
    ...(Object.keys(DRAWER_BOX_DEFAULTS).some((k) => d.drawerBox[k] !== DRAWER_BOX_DEFAULTS[k]) ? { drawerBox: { ...d.drawerBox } } : {}),
    ...(d.blind ? { blind: { ...d.blind } } : {}),
  };
}

// The front of a cabinet as rectangles in inches, origin at the top left, for the sketch beside the designer: false fronts, drawers, then doors
// filling what is left, mullion bars inside each door, and the toe kick. Frameless sizes are exact; a face-frame cabinet is a sketch.
export function frontLayout(input) {
  const W = input.width,
    H = input.height,
    toe = input.type === 'wall' ? 0 : TOE_KICK_HEIGHT,
    bottom = H - toe,
    rects = [];
  const heights = [...(input.falseFronts ?? []).map((h) => ['falseFront', h]), ...(input.drawerFronts ?? input.drawerOpenings ?? []).map((h) => ['drawer', h])];
  let y = EDGE_REVEAL;
  for (const [kind, h] of heights) {
    rects.push({ kind, x: EDGE_REVEAL, y, w: W - 2 * EDGE_REVEAL, h });
    y += h + DOOR_GAP;
  }
  const n = input.doors ?? 0,
    doorH = bottom - EDGE_REVEAL - y,
    bl = input.blind;
  if (n && doorH > 0) {
    // a blind corner: the fixed panel on its side, the doors over the rest
    const x0 = bl?.side === 'left' ? bl.width + DOOR_GAP : EDGE_REVEAL,
      span = bl ? W - bl.width - EDGE_REVEAL - DOOR_GAP : W - 2 * EDGE_REVEAL,
      w = (span - (n - 1) * DOOR_GAP) / n;
    if (bl) rects.push({ kind: 'blind', x: bl.side === 'left' ? 0 : W - bl.width, y, w: bl.width, h: doorH });
    for (let k = 0; k < n; k++)
      rects.push({
        kind: 'door',
        x: x0 + k * (w + DOOR_GAP),
        y,
        w,
        h: doorH,
        profile: input.doorProfile ?? 'slab',
        bars: { vertical: input.mullions?.vertical ?? 0, horizontal: input.mullions?.horizontal ?? 0 },
      });
  }
  if (toe) rects.push({ kind: 'toe', x: 0, y: bottom, w: W, h: toe });
  return { width: W, height: H, rects };
}

// One line for the item list and properties.
export function describeDesign(d) {
  const bits = [d.construction === 'face-frame' ? `Face frame, ${d.doorStyle}` : 'Frameless'];
  if (d.doors)
    bits.push(
      `${d.doors} door${d.doors > 1 ? 's' : ''}${d.mullions.vertical || d.mullions.horizontal ? ` with ${d.mullions.vertical} \u00d7 ${d.mullions.horizontal} mullions` : ''}`,
    );
  if (d.doors && d.doorProfile && d.doorProfile !== 'slab') bits.push(d.doorProfile === 'glass' ? 'glass doors' : 'shaker doors');
  if (d.blind) bits.push(`blind ${d.blind.side} ${fmtIn(d.blind.width)}`);
  if (d.falseFronts.length) bits.push(`false front${d.falseFronts.length > 1 ? 's' : ''} ${d.falseFronts.map(fmtIn).join(', ')}`);
  if (d.drawers.length) bits.push(`drawer${d.drawers.length > 1 ? 's' : ''} ${d.drawers.map(fmtIn).join(', ')}`);
  if (d.drawers.length && d.drawerBox) {
    const b = d.drawerBox;
    if (b.joinery !== 'butt' || b.material !== 'plywood' || b.slide !== 'side' || b.sides !== 0.5)
      bits.push(
        `${b.joinery === 'dovetail' ? 'dovetailed ' : ''}${b.material} boxes, ${fmtIn(b.sides)} sides, ${b.slide === 'under' ? 'undermount' : 'side-mount'} slides`,
      );
  }
  if (d.shelves) bits.push(d.shelves === 1 ? '1 shelf' : `${d.shelves} shelves`);
  return bits.join('; ');
}

const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0);

export function buildProjectCutList(runs, settings, { marks } = {}) {
  const s = normalizeShop(settings);
  const wallNo = new Map(runs.map((r, i) => [r.id, i + 1]));
  const cabinets = [],
    failed = [],
    problems = [];
  for (const run of runs)
    for (const item of run.items.filter(isShopItem)) {
      const code = item.code ?? item.sku,
        mark = marks?.get(item.id);
      try {
        const input = shopInput(item, s);
        const m = buildManufacturing(input);
        cabinets.push({
          runId: run.id,
          wall: wallNo.get(run.id),
          itemId: item.id,
          mark,
          code,
          sku: item.sku,
          input,
          parts: m.machiningCabinet.parts,
          hardware: m.cabinet.hardware,
          glass: m.cabinet.glass ?? [],
          fasteners: m.fasteners,
          warnings: m.warnings,
        });
      } catch (e) {
        failed.push({ runId: run.id, wall: wallNo.get(run.id), itemId: item.id, mark, code, message: e.message });
      }
    }
  for (const f of failed) problems.push(`${f.mark ? `${f.mark} ` : ''}${f.code} (wall ${f.wall}): no parts, ${f.message}`);
  for (const c of cabinets) for (const w of c.warnings) problems.push(`${c.mark ? `${c.mark} ` : ''}${c.code} (wall ${c.wall}): ${w}`);

  // one list for the project: identical parts from different cabinets are one line
  const grouped = new Map();
  for (const c of cabinets)
    for (const p of c.parts) {
      const key = JSON.stringify([p.name, p.length, p.width, p.thickness, p.material, p.grain]);
      const row = grouped.get(key) ?? {
        name: p.name,
        length: p.length,
        width: p.width,
        thickness: p.thickness,
        material: p.material,
        grain: p.grain,
        qty: 0,
        sources: [],
      };
      row.qty += p.qty;
      const src = row.sources.find((x) => x.itemId === c.itemId);
      if (src) src.qty += p.qty;
      else row.sources.push({ itemId: c.itemId, mark: c.mark, code: c.code, qty: p.qty });
      grouped.set(key, row);
    }
  const cutList = [...grouped.values()].sort((a, b) => byMaterial(a, b) || b.length - a.length || a.name.localeCompare(b.name));

  // sheets by material and thickness (a 1/2 in drawer side does not share a sheet with a 3/4 in side)
  const allParts = cabinets.flatMap((c) => c.parts);
  const sheetArea = s.sheet.width * s.sheet.length;
  const sheets = [];
  for (const key of new Set(allParts.filter((p) => p.material !== 'hardwood').map((p) => `${p.material}:${p.thickness}`))) {
    const [material, thickness] = key.split(':'),
      parts = allParts.filter((p) => p.material === material && p.thickness === Number(thickness));
    try {
      const n = estimateSheets({ parts }, s.sheet)[material],
        areaSqFt = sqInToSqFt(sum(parts, (p) => p.length * p.width * p.qty));
      const priceKey = `${material}:${Number(thickness)}`,
        each = s.prices.sheets[priceKey] ?? 0;
      sheets.push({
        key: priceKey,
        material,
        thickness: Number(thickness),
        label: sheetLabel(material, Number(thickness)),
        sheets: n,
        areaSqFt,
        usedPct: Math.round((100 * sqFtToSqIn(areaSqFt)) / (n * sheetArea)),
        eachCents: each,
        cents: n * each,
      });
    } catch (e) {
      problems.push(e.message);
    }
  }
  sheets.sort(byMaterial);

  const hardware = {},
    fasteners = {};
  for (const c of cabinets) {
    for (const [k, n] of Object.entries(c.hardware)) if (k !== 'slideLength' && n) hardware[k] = (hardware[k] ?? 0) + n;
    for (const [k, n] of Object.entries(c.fasteners)) if (n) fasteners[k] = (fasteners[k] ?? 0) + n;
  }
  const hardwareLines = Object.entries(hardware).map(([k, qty]) => ({
    key: k,
    label: HARDWARE_LABELS[k] ?? k,
    qty,
    eachCents: s.prices.hardware[k] ?? 0,
    cents: qty * (s.prices.hardware[k] ?? 0),
  }));
  const fastenerLines = Object.entries(fasteners).map(([k, qty]) => ({ key: k, label: FASTENER_LABELS[k] ?? k, qty }));
  // glass for the glass doors, to order from a glass shop: one line per size, with the cabinets it is for
  const glassMap = new Map();
  for (const c of cabinets)
    for (const g of c.glass) {
      const key = `${g.width}x${g.height}`,
        row = glassMap.get(key) ?? { width: g.width, height: g.height, qty: 0, marks: [] };
      row.qty += g.qty;
      row.marks.push(c.mark ?? c.code);
      glassMap.set(key, row);
    }
  const glass = [...glassMap.values()].sort((a, b) => b.width * b.height - a.width * a.height);
  const boardFeet = hardwoodBoardFeet({ parts: allParts });
  const totals = {
    cabinets: cabinets.length,
    parts: sum(allParts, (p) => p.qty),
    sheets: sum(sheets, (x) => x.sheets),
    bandingIn: bandingLength({ parts: allParts }),
    boardFeet,
    sheetCents: sum(sheets, (x) => x.cents),
    hardwoodCents: Math.round(boardFeet * s.prices.hardwoodBoardFootCents),
    hardwareCents: sum(hardwareLines, (x) => x.cents),
  };
  totals.cents = totals.sheetCents + totals.hardwoodCents + totals.hardwareCents;
  return { settings: s, cabinets, failed, cutList, sheets, hardware: hardwareLines, fasteners: fastenerLines, glass, problems, totals };
}

// Rows for the CSV (and the on-screen table): sizes in fractional inches without the inch mark (the header says inches), cabinets as marks (or codes)
// with the number of parts each contributes.
export const CUT_LIST_COLUMNS = ['qty', 'part', 'length_in', 'width_in', 'thickness_in', 'material', 'grain', 'cabinets'];
const plain = (x) => fmtIn(x).replace(/"$/, '');
export function cutListRows(cutList) {
  return cutList.map((r) => {
    const by = new Map();
    for (const x of r.sources) by.set(x.mark ?? x.code, (by.get(x.mark ?? x.code) ?? 0) + x.qty);
    return {
      qty: r.qty,
      part: r.name,
      length_in: plain(r.length),
      width_in: plain(r.width),
      thickness_in: plain(r.thickness),
      material: r.material === 'back' ? 'back panel' : r.material,
      grain: r.grain,
      cabinets: [...by].map(([k, n]) => `${k}${n > 1 ? ` x${n}` : ''}`).join(' '),
    };
  });
}

// part labels for the shop: one per physical part, with the cabinet it belongs to, the part, its cut size (length x width x thickness,
// inches), the material and the grain; "n of of" counts the same part across the whole list
export function partLabels(cutList) {
  const out = [];
  for (const r of cutList) {
    let n = 0;
    for (const src of r.sources)
      for (let k = 0; k < src.qty; k++)
        out.push({
          mark: String(src.mark ?? src.code ?? ''),
          part: r.name,
          size: `${plain(r.length)} x ${plain(r.width)} x ${plain(r.thickness)} in`,
          material: r.material === 'back' ? 'back panel' : String(r.material),
          grain: r.grain && r.grain !== 'none' ? String(r.grain) : '',
          n: ++n,
          of: r.qty,
        });
  }
  return out;
}
