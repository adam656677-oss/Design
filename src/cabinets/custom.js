// @ts-check
import { buildFaceFrame } from './faceframe.js';
import { DOOR_GAP, EDGE_REVEAL, PANEL_THICKNESS, BACK_THICKNESS, TOE_KICK_HEIGHT, STRETCHER_WIDTH, DOOR_FRAME_WIDTH, MULLION_WIDTH } from './dimensions.js';
import { sqInToSqFt } from '../core/scale.js';

export const DEFAULTS = {
  thickness: PANEL_THICKNESS,
  backThickness: BACK_THICKNESS,
  toeKick: TOE_KICK_HEIGHT,
  reveal: EDGE_REVEAL,
  doorGap: DOOR_GAP,
  shelfClearance: 0.0625,
  shelfSetback: 1,
  minWidth: 9,
  stretcherWidth: STRETCHER_WIDTH,
  doorFrameWidth: DOOR_FRAME_WIDTH,
  mullionWidth: MULLION_WIDTH,
  minMullionBay: 1,
  maxDoorWidthWarn: 24,
  maxShelfSpanWarn: 36,
  hardwoodWaste: 1.25,
  hardwoodRoughThickness: 1,
  sheet: { width: 48, length: 96 },
  slideLengths: [9, 12, 15, 18, 21],
  // five-piece doors: the tongue on each rail end and the panel groove are 3/8 in deep; the panel is 1/4 in and 1/16 in short of the groove
  // bottoms all round, to move; glass sits in a 3/8 in rabbet with 1/16 in clearance each side. Starting values to confirm with the shop.
  tongue: 0.375,
  panelThickness: 0.25,
  panelClearance: 0.0625,
  glassRabbet: 0.375,
  glassClearance: 0.0625,
  // drawer boxes: side-mount slides need 1/2 in each side; undermount slides need the box about 5/8 in narrower than the opening in all
  // (check the slide maker's sheet); the bottom sits in a 1/4 in groove. Starting values to confirm with the slide you buy.
  sideMountClearance: 1,
  underMountClearance: 0.625,
  bottomGroove: 0.25,
  sizes: { base: { height: 34.5, depth: 24 }, wall: { height: 30, depth: 12 }, tall: { height: 84, depth: 24 } },
};
const r16 = (x) => Math.round(x * 16) / 16;
const part = (name, length, width, thickness, o = {}) => ({
  name,
  length: r16(length),
  width: r16(width),
  thickness,
  qty: 1,
  material: 'plywood',
  grain: 'length',
  banding: 0,
  ...o,
});
const hingesFor = (h) => (h <= 40 ? 2 : h <= 60 ? 3 : 4);

// input.doorProfile: 'slab' (one panel, edge banded), 'shaker' (hardwood stiles and rails round a 1/4 in plywood panel) or 'glass' (the same
//   frame round a glass pane: the pane goes on the glass list, not the cut list).
// input.drawerBox: { sides: 0.5 | 0.625 in, material: 'plywood' | 'hardwood', joinery: 'butt' (front and back between the sides) |
//   'dovetail' (front and back run the full width), slide: 'side' | 'under' }.
// input.blind: { width, side: 'left' | 'right' } a blind corner cabinet (frameless): a fixed panel covers `width` of the front on that side,
//   where the next run's cabinets butt against it; the doors cover the rest.
// input.falseFronts: heights of fixed front panels stacked above the drawers (no box, slides or pull).
// input.mullions: { vertical, horizontal } bar counts inside every door; bars are solid hardwood.
export function buildCabinet(input, overrides = {}) {
  const s = { ...DEFAULTS, ...overrides };
  if (input.corner?.kind === 'lazySusan') return buildSusanCorner(input, s);
  const type = input.type;
  if (!s.sizes[type]) throw new Error(`Unknown cabinet type: ${type}`);
  const construction = input.construction ?? 'frameless';
  if (!['frameless', 'face-frame'].includes(construction)) throw new Error(`Unknown construction: ${construction}`);
  const faceFrame = construction === 'face-frame';
  const width = input.width;
  const height = input.height ?? s.sizes[type].height;
  const depth = input.depth ?? s.sizes[type].depth;
  const shelves = input.shelves ?? 0;
  const doors = input.doors ?? 0;
  if (faceFrame && input.drawerFronts) throw new Error('Face-frame cabinets take drawerOpenings, not drawerFronts');
  if (!faceFrame && input.drawerOpenings) throw new Error('drawerOpenings applies to face-frame cabinets only');
  const drawers = (faceFrame ? input.drawerOpenings : input.drawerFronts) ?? [];
  const falseFronts = input.falseFronts ?? [];
  const profile = input.doorProfile ?? 'slab';
  if (!['slab', 'shaker', 'glass'].includes(profile)) throw new Error(`Unknown door profile: ${profile}`);
  const box = { sides: 0.5, material: 'plywood', joinery: 'butt', slide: 'side', ...(input.drawerBox ?? {}) };
  if (![0.5, 0.625].includes(box.sides)) throw new Error('Drawer box sides must be 1/2 or 5/8 in');
  if (!['plywood', 'hardwood'].includes(box.material)) throw new Error('Drawer box material must be plywood or hardwood');
  if (!['butt', 'dovetail'].includes(box.joinery)) throw new Error('Drawer box joinery must be butt or dovetail');
  if (!['side', 'under'].includes(box.slide)) throw new Error('Drawer slides must be side-mount or undermount');
  const blind = input.blind ?? null;
  if (blind) {
    if (faceFrame) throw new Error('A blind corner is built frameless here');
    if (!['left', 'right'].includes(blind.side)) throw new Error('The blind side must be left or right');
    if (!(blind.width > 0 && blind.width < width - 6)) throw new Error('The blind panel must leave at least 6 in of the front for a door');
    if (!doors) throw new Error('A blind corner needs a door');
  }
  const t = s.thickness,
    bt = s.backThickness;
  if (!(width > 0) || !(height > 0) || !(depth > 0)) throw new Error('Dimensions must be positive');
  if (!Number.isInteger(shelves) || shelves < 0) throw new Error('Shelves must be a non-negative integer');
  if (!Number.isInteger(doors) || doors < 0) throw new Error('Doors must be a non-negative integer');
  if (width < s.minWidth) throw new Error(`Width ${width}" is below the minimum of ${s.minWidth}"`);
  const toe = type === 'wall' ? 0 : s.toeKick;
  const inner = width - 2 * t;
  const warnings = [];
  const parts = [];
  parts.push(part('Side', height, depth, t, { qty: 2, banding: faceFrame ? 0 : height }));
  parts.push(part('Bottom', inner, depth - bt, t, { banding: faceFrame ? 0 : inner }));
  if (type === 'base') {
    parts.push(part('Front stretcher', inner, s.stretcherWidth, t));
    parts.push(part('Rear stretcher', inner, s.stretcherWidth, t));
  } else parts.push(part('Top', inner, depth - bt, t, { banding: faceFrame ? 0 : inner }));
  if (toe) parts.push(part('Toe kick', inner, toe, t));
  parts.push(part('Back', inner, height - toe, bt, { material: 'back', grain: 'none' }));
  const shelfLen = inner - s.shelfClearance;
  if (shelves && shelfLen > s.maxShelfSpanWarn) warnings.push(`Shelf span ${r16(shelfLen)}" exceeds ${s.maxShelfSpanWarn}"`);
  if (shelves) parts.push(part('Shelf', shelfLen, depth - bt - s.shelfSetback, t, { qty: shelves, banding: shelfLen }));

  const frontH = height - toe;
  const hardware = { hinges: 0, shelfPins: shelves * 4, slidePairs: 0, pulls: 0, pocketScrews: 0 };
  const glass = []; // panes for glass doors, ordered from a glass shop: { width, height, qty }
  for (const h of drawers) if (!(h > 0)) throw new Error('Drawer height must be positive');
  for (const h of falseFronts) if (!(h > 0)) throw new Error('False front height must be positive');

  let frame = null,
    doorSizes = [],
    drawerSizes = [],
    falseSizes = [],
    boxW = inner - (box.slide === 'under' ? s.underMountClearance : s.sideMountClearance);
  if (faceFrame) {
    frame = buildFaceFrame({ type, width, height, doors, drawerOpenings: drawers, falseFronts, style: input.doorStyle }, { toeKick: s.toeKick, thickness: t });
    parts.push(...frame.parts.map((p) => ({ ...p, banding: 0 })));
    doorSizes = frame.doors;
    drawerSizes = frame.drawerFronts;
    falseSizes = frame.falseFronts;
    hardware.pocketScrews = frame.pocketScrews;
    const drawerOpening = frame.openings.find((o) => o.kind === 'drawer');
    if (drawerOpening) boxW = drawerOpening.width - (box.slide === 'under' ? s.underMountClearance : s.sideMountClearance);
  } else {
    const frontSum = drawers.reduce((a, b) => a + b, 0) + falseFronts.reduce((a, b) => a + b, 0);
    const nFronts = drawers.length + falseFronts.length;
    const doorH = frontH - frontSum - 2 * s.reveal - nFronts * s.doorGap;
    if (nFronts && doors && !(doorH > 0)) throw new Error('Drawer fronts leave no room for doors');
    if (nFronts && !doors && frontSum + 2 * s.reveal + (nFronts - 1) * s.doorGap > frontH + 1e-9) throw new Error('Drawer fronts are taller than the opening');
    if (doors) {
      const h = nFronts ? doorH : frontH - 2 * s.reveal;
      // a blind corner: the fixed panel takes its width on the blind side (no reveal there: the next cabinet butts against it) and a door gap
      const span = blind ? width - blind.width - s.reveal - s.doorGap : width - 2 * s.reveal;
      const w = (span - (doors - 1) * s.doorGap) / doors;
      doorSizes = Array.from({ length: doors }, () => ({ width: r16(w), height: r16(h) }));
      if (blind) parts.push(part('Blind panel', h, blind.width, t, { banding: 2 * (h + blind.width) }));
    }
    drawerSizes = drawers.map((h) => ({ width: r16(width - 2 * s.reveal), height: h }));
    falseSizes = falseFronts.map((h) => ({ width: r16(width - 2 * s.reveal), height: h }));
  }

  if (doorSizes.length) {
    const groups = new Map();
    for (const d of doorSizes) {
      const k = `${d.width}x${d.height}`;
      groups.set(k, { ...d, qty: (groups.get(k)?.qty ?? 0) + 1 });
    }
    for (const d of groups.values()) {
      if (profile === 'slab') parts.push(part('Door', d.height, d.width, t, { qty: d.qty, banding: 2 * (d.height + d.width) }));
      else {
        // five-piece: stiles run the full height; rails fit between them with a tongue on each end; the panel or glass fills the frame
        const F = s.doorFrameWidth,
          iw = d.width - 2 * F,
          ih = d.height - 2 * F;
        if (!(iw > 1 && ih > 1)) throw new Error(`A ${d.width}" x ${d.height}" door is too small for a ${F}" frame`);
        parts.push(part('Door stile', d.height, F, t, { qty: 2 * d.qty, material: 'hardwood' }));
        parts.push(part('Door rail', iw + 2 * s.tongue, F, t, { qty: 2 * d.qty, material: 'hardwood' }));
        if (profile === 'shaker')
          parts.push(
            part('Door panel', ih + 2 * (s.tongue - s.panelClearance), iw + 2 * (s.tongue - s.panelClearance), s.panelThickness, {
              qty: d.qty,
              grain: 'length',
            }),
          );
        else {
          const g = { width: r16(iw + 2 * (s.glassRabbet - s.glassClearance)), height: r16(ih + 2 * (s.glassRabbet - s.glassClearance)), qty: d.qty };
          glass.push(g);
        }
      }
      if (d.width > s.maxDoorWidthWarn) warnings.push(`Door width ${d.width}" exceeds ${s.maxDoorWidthWarn}"`);
    }
    for (const d of doorSizes) hardware.hinges += hingesFor(d.height);
    hardware.pulls += doorSizes.length;
  }

  const mull = input.mullions ?? null;
  if (mull) {
    const v = mull.vertical ?? 0,
      hz = mull.horizontal ?? 0;
    if (!Number.isInteger(v) || v < 0 || !Number.isInteger(hz) || hz < 0) throw new Error('Mullion counts must be non-negative integers');
    if ((v || hz) && !doorSizes.length) throw new Error('Mullions need doors');
    const F = s.doorFrameWidth,
      mw = s.mullionWidth;
    const vert = new Map(),
      horiz = new Map();
    for (const d of v || hz ? doorSizes : []) {
      const iw = d.width - 2 * F,
        ih = d.height - 2 * F;
      const bays = v + 1,
        rows = hz + 1;
      const bw = (iw - v * mw) / bays,
        rh = (ih - hz * mw) / rows;
      if (!(bw >= s.minMullionBay) || !(rh >= s.minMullionBay)) throw new Error('Door is too small for the requested mullions');
      if (v) vert.set(r16(ih), (vert.get(r16(ih)) ?? 0) + v);
      if (hz) horiz.set(r16(bw), (horiz.get(r16(bw)) ?? 0) + bays * hz);
    }
    for (const [len, qty] of vert) parts.push(part('Mullion (vertical)', len, mw, t, { qty, material: 'hardwood' }));
    for (const [len, qty] of horiz) parts.push(part('Mullion (horizontal)', len, mw, t, { qty, material: 'hardwood' }));
  }

  falseSizes.forEach((f, i) => {
    parts.push(part(`False front ${i + 1}`, f.width, f.height, t, { banding: 2 * (f.width + f.height) }));
  });
  if (drawers.length) {
    const avail = depth - bt - 1;
    const slide = [...s.slideLengths].reverse().find((l) => l <= avail);
    if (!slide) throw new Error(`Cabinet depth ${depth}" is too shallow for drawer slides`);
    drawers.forEach((h, i) => {
      const n = i + 1;
      const f = drawerSizes[i];
      parts.push(part(`Drawer front ${n}`, f.width, f.height, t, { banding: 2 * (f.width + f.height) }));
      const boxH = Math.max(h - 1.5, 2),
        st = box.sides,
        mat = box.material;
      parts.push(part(`Drawer ${n} side`, slide, boxH, st, { qty: 2, material: mat }));
      parts.push(part(`Drawer ${n} front/back`, box.joinery === 'dovetail' ? boxW : boxW - 2 * st, boxH, st, { qty: 2, material: mat }));
      parts.push(part(`Drawer ${n} bottom`, slide - 2 * st + 2 * s.bottomGroove, boxW - 2 * st + 2 * s.bottomGroove, bt, { material: 'back', grain: 'none' }));
      if (box.slide === 'under') hardware.underSlidePairs = (hardware.underSlidePairs ?? 0) + 1;
      else hardware.slidePairs += 1;
      hardware.pulls += 1;
    });
    hardware.slideLength = slide;
  }
  return { type, construction, width, height, depth, parts, hardware, warnings, frame, glass, doorProfile: profile, drawerBox: box, blind };
}

export function cutList(cab) {
  return cab.parts.map((p) => ({ name: p.name, qty: p.qty, length: p.length, width: p.width, thickness: p.thickness, material: p.material, grain: p.grain }));
}
export function bandingLength(cab) {
  return r16(cab.parts.reduce((a, p) => a + p.banding * p.qty, 0));
}

// Upper-bound row packing for sheet goods; solid hardwood is priced by board foot instead.
export function estimateSheets(cab, sheet = DEFAULTS.sheet) {
  const out = {};
  for (const mat of new Set(cab.parts.map((p) => p.material))) {
    if (mat === 'hardwood') continue;
    const items = [];
    for (const p of cab.parts.filter((q) => q.material === mat))
      for (let i = 0; i < p.qty; i++) {
        let [l, w] = [p.length, p.width];
        if (l > sheet.length || w > sheet.width) [l, w] = [w, l];
        if (l > sheet.length || w > sheet.width) throw new Error(`Part ${p.name} does not fit on a sheet`);
        items.push({ l, w });
      }
    items.sort((a, b) => b.w - a.w);
    let sheets = 1,
      usedW = 0,
      rowW = 0,
      rowL = 0;
    for (const it of items) {
      if (rowW && rowL + it.l <= sheet.length && it.w <= rowW) {
        rowL += it.l;
        continue;
      }
      if (usedW + rowW + it.w > sheet.width) {
        sheets++;
        usedW = 0;
      } else usedW += rowW;
      rowW = it.w;
      rowL = it.l;
    }
    out[mat] = sheets;
  }
  return out;
}
export function hardwoodBoardFeet(cab, settings = DEFAULTS) {
  const raw = cab.parts
    .filter((p) => p.material === 'hardwood')
    .reduce((a, p) => a + sqInToSqFt(p.length * p.width * settings.hardwoodRoughThickness * p.qty), 0);
  return raw * settings.hardwoodWaste;
}
export function costCabinet(cab, prices, sheet) {
  const sheets = estimateSheets(cab, sheet);
  let cents = 0;
  for (const [m, n] of Object.entries(sheets)) {
    if (!Number.isInteger(prices.sheets?.[m])) throw new Error(`Missing sheet price for ${m}`);
    cents += n * prices.sheets[m];
  }
  const bf = hardwoodBoardFeet(cab);
  if (bf > 0) {
    if (!Number.isInteger(prices.hardwoodBoardFoot)) throw new Error('Missing hardwood board-foot price');
    cents += Math.round(bf * prices.hardwoodBoardFoot);
  }
  for (const [k, n] of Object.entries(cab.hardware)) {
    if (k === 'slideLength' || !n) continue;
    if (!Number.isInteger(prices.hardware?.[k])) throw new Error(`Missing hardware price for ${k}`);
    cents += n * prices.hardware[k];
  }
  return { sheets, boardFeet: bf, cents };
}

// A pie-cut corner base with a lazy Susan (frameless): square, `width` along each wall, its legs `depth` deep. Two sides close the ends of
// the legs; the bottom is one L-shaped piece cut from a square; two backs meet in the corner (the second shorter by the first's thickness);
// front and rear stretchers and toe kicks run along each leg; the front is a pie-cut pair of doors hinged together, one on each leg, that
// turn with the Susan. No shelves: the Susan's two shelves are bought. The Susan's diameter is the usual size for the cabinet (28 in in a
// 33 in corner, 32 in in a 36 in one; otherwise 4 in less than the width): a starting value to check against the maker's sheet.
export const SUSAN_DIAMETERS = { 33: 28, 36: 32 };
function buildSusanCorner(input, s) {
  const W = input.width,
    H = input.height ?? s.sizes.base.height,
    D = input.depth ?? s.sizes.base.depth,
    t = s.thickness,
    bt = s.backThickness,
    toe = s.toeKick,
    profile = input.doorProfile ?? 'slab';
  if (!(W >= 30 && W <= 42)) throw new Error(`A lazy Susan corner is 30 to 42 in along each wall, not ${W}"`);
  if (!(D >= 18 && D < W - 9)) throw new Error('The corner legs must be at least 18 in deep and leave at least 9 in of front on each side');
  const leg = W - D - t, // a leg's front, from its side panel to the inside corner
    parts = [],
    warnings = [],
    hardware = { hinges: 0, shelfPins: 0, slidePairs: 0, pulls: 0, pocketScrews: 0, lazySusans: 1 };
  parts.push(part('Side', H, D, t, { qty: 2, banding: H }));
  parts.push(part('Bottom', W - bt, W - bt, t, { grain: 'none', banding: 2 * leg, note: 'L-shaped: cut the front corner out' }));
  parts.push(part('Back', W - t, H - toe, bt, { material: 'back', grain: 'none' }));
  parts.push(part('Back (second)', W - t - bt, H - toe, bt, { material: 'back', grain: 'none' }));
  parts.push(part('Front stretcher', leg, s.stretcherWidth, t, { qty: 2 }));
  parts.push(part('Rear stretcher', W - t - bt, s.stretcherWidth, t, { qty: 2 }));
  parts.push(part('Toe kick', leg + s.toeKick, toe, t, { qty: 2 }));
  // the pie-cut doors: one leaf on each leg, hinged to each other, so the pair folds into the corner
  const dh = H - toe - 2 * s.reveal,
    dw = leg + t - s.reveal - s.doorGap / 2;
  if (profile === 'slab') parts.push(part('Door', dh, dw, t, { qty: 2, banding: 2 * (dh + dw) }));
  else {
    const F = s.doorFrameWidth;
    parts.push(part('Door stile', dh, F, t, { qty: 4, material: 'hardwood' }));
    parts.push(part('Door rail', dw - 2 * F + 2 * s.tongue, F, t, { qty: 4, material: 'hardwood' }));
    if (profile === 'shaker')
      parts.push(
        part('Door panel', dh - 2 * F + 2 * (s.tongue - s.panelClearance), dw - 2 * F + 2 * (s.tongue - s.panelClearance), s.panelThickness, { qty: 2 }),
      );
  }
  hardware.hinges = 2 * hingesFor(dh) + 2; // each leaf to its side, and the two leaves to each other
  hardware.pulls = 1;
  const diameter = SUSAN_DIAMETERS[W] ?? Math.floor((W - 4) / 2) * 2;
  const glass =
    profile === 'glass'
      ? [
          {
            width: r16(dw - 2 * s.doorFrameWidth + 2 * (s.glassRabbet - s.glassClearance)),
            height: r16(dh - 2 * s.doorFrameWidth + 2 * (s.glassRabbet - s.glassClearance)),
            qty: 2,
          },
        ]
      : [];
  return {
    type: 'corner',
    construction: 'frameless',
    width: W,
    height: H,
    depth: D,
    parts,
    hardware,
    warnings,
    frame: null,
    glass,
    doorProfile: profile,
    drawerBox: null,
    blind: null,
    susan: { diameter },
  };
}
