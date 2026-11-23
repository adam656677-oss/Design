// @ts-check
import { DOOR_GAP, EDGE_REVEAL, PANEL_THICKNESS, BACK_THICKNESS, TOE_KICK_HEIGHT, STRETCHER_WIDTH, FRONT_THICKNESS } from '../cabinets/dimensions.js';
import { feetToInches } from '../core/scale.js';
// Cabinets placed along linked runs (see link.js and run.js).
// Item sizes (u, width, depth, bottom, top) are inches; run.link.origin is the plan position in feet of the run's
// finished-face start; run.link.dir is the unit direction along the wall. Cabinets stand to the left of that direction,
// which is the room side for runs built by createRunsForRoom. Output positions are inches.
// In a cabinet's own frame: u runs along the wall, w runs from the wall (0) to the open face (depth), v is height.
// All dimensions below are assumed defaults, not a vendor's construction.
// Panel, back, toe kick, stretcher, reveal and gap defaults come from src/cabinets/dimensions.js, shared with the cut list in custom.js.
// Unlike custom.js, the carcass here stops FRONT_THICKNESS short of the item depth; doors and drawer fronts fill that space.
export const PART_DEFAULTS = {
  panel: PANEL_THICKNESS,
  back: BACK_THICKNESS,
  toeKick: TOE_KICK_HEIGHT,
  kickSetback: 3,
  stretcher: STRETCHER_WIDTH,
  frontThickness: FRONT_THICKNESS,
  reveal: EDGE_REVEAL,
  gap: DOOR_GAP,
  frameWidth: 2.25,
  shelfInset: 0.03125,
  shelfSetback: 1,
  pullWidth: 0.5,
  pullProjection: 1,
  pullLength: 4,
  drawerPullLength: 5,
  minPartsWidth: 9,
  minPartsHeight: 12,
};

const COLORS = {
  base: [0.72, 0.58, 0.42, 1],
  wall: [0.8, 0.68, 0.52, 1],
  tall: [0.66, 0.52, 0.38, 1],
  corner: [0.7, 0.55, 0.4, 1],
  vanity: [0.7, 0.6, 0.5, 1],
  filler: [0.6, 0.6, 0.6, 1],
  panel: [0.6, 0.6, 0.6, 1],
};
const FINISH = { white: [0.93, 0.93, 0.9, 1], gray: [0.55, 0.57, 0.6, 1], oak: [0.72, 0.55, 0.34, 1] };
const GROUP_COLOR = { carcass: [0.8, 0.72, 0.58, 1], glass: [0.75, 0.88, 0.95, 0.35], hardware: [0.75, 0.75, 0.78, 1] };
const LOWER = ['base', 'vanity', 'corner'];
const FULL = [...LOWER, 'wall', 'tall'];

const FACES = (x0, x1, y0, y1, z0, z1) => [
  [
    [x1, y0, z0],
    [x1, y1, z0],
    [x1, y1, z1],
    [x1, y0, z1],
    [1, 0, 0],
  ],
  [
    [x0, y1, z0],
    [x0, y0, z0],
    [x0, y0, z1],
    [x0, y1, z1],
    [-1, 0, 0],
  ],
  [
    [x1, y1, z0],
    [x0, y1, z0],
    [x0, y1, z1],
    [x1, y1, z1],
    [0, 1, 0],
  ],
  [
    [x0, y0, z0],
    [x1, y0, z0],
    [x1, y0, z1],
    [x0, y0, z1],
    [0, -1, 0],
  ],
  [
    [x0, y0, z1],
    [x1, y0, z1],
    [x1, y1, z1],
    [x0, y1, z1],
    [0, 0, 1],
  ],
  [
    [x0, y1, z0],
    [x1, y1, z0],
    [x1, y0, z0],
    [x0, y0, z0],
    [0, 0, -1],
  ],
];

function frameOf(run, elevation) {
  const link = run?.link;
  if (!link?.origin || !link?.dir) throw new Error(`Run ${run?.id ?? '?'} has no plan link (create runs with createRunsForRoom)`);
  const { origin, dir } = link;
  if (Math.abs(Math.hypot(dir.x, dir.y) - 1) > 1e-6) throw new Error(`Run ${run.id}: link.dir must be a unit vector`);
  const ox = feetToInches(origin.x),
    oy = feetToInches(origin.y),
    z0 = feetToInches(elevation);
  return {
    map: (a, w, v) => [ox + dir.x * a - dir.y * w, oy + dir.y * a + dir.x * w, z0 + v].map((x) => Math.round(x * 1e6) / 1e6),
    nmap: ([a, b, c]) => [dir.x * a - dir.y * b, dir.y * a + dir.x * b, c],
  };
}
function checkItem(item) {
  const { u, width, depth, bottom, top } = item;
  if (!Number.isFinite(u) || !(width > 0) || !(depth > 0) || !(bottom >= 0) || !(top > bottom))
    throw new Error(`Cabinet ${item.id ?? '?'}: invalid size or position`);
}
function boxesMesh(boxes, frame) {
  const positions = [],
    normals = [],
    indices = [];
  for (const b of boxes)
    FACES(b.u0, b.u1, b.w0, b.w1, b.v0, b.v1).forEach((f) => {
      const s = positions.length / 3;
      for (let k = 0; k < 4; k++) {
        positions.push(...frame.map(...f[k]));
        normals.push(...frame.nmap(f[4]));
      }
      indices.push(s, s + 1, s + 2, s, s + 2, s + 3);
    });
  return { positions, normals, indices };
}
const itemBox = (item) => ({ u0: item.u, u1: item.u + item.width, w0: 0, w1: item.depth, v0: item.bottom, v1: item.top });

export function buildCabinetMesh(item, run, { elevation = 0 } = {}) {
  const frame = frameOf(run, elevation);
  checkItem(item);
  return boxesMesh([itemBox(item)], frame);
}

function frontPieces(name, b, style, c) {
  const F = c.frameWidth;
  if (style === 'slab' || b.u1 - b.u0 < 2 * F + 2 || b.v1 - b.v0 < 2 * F + 2) return [{ name, group: 'fronts', box: b }];
  const mid = (b.w0 + b.w1) / 2,
    parts = [
      { name: `${name} stile L`, group: 'fronts', box: { ...b, u1: b.u0 + F } },
      { name: `${name} stile R`, group: 'fronts', box: { ...b, u0: b.u1 - F } },
      { name: `${name} rail bottom`, group: 'fronts', box: { ...b, u0: b.u0 + F, u1: b.u1 - F, v1: b.v0 + F } },
      { name: `${name} rail top`, group: 'fronts', box: { ...b, u0: b.u0 + F, u1: b.u1 - F, v0: b.v1 - F } },
    ];
  const inner = { u0: b.u0 + F, u1: b.u1 - F, v0: b.v0 + F, v1: b.v1 - F };
  if (style === 'glass') parts.push({ name: `${name} glass`, group: 'glass', box: { ...inner, w0: mid - 0.0625, w1: mid + 0.0625 } });
  else parts.push({ name: `${name} panel`, group: 'fronts', box: { ...inner, w0: mid - 0.125, w1: mid + 0.125 } });
  return parts;
}

// Parts of one cabinet as boxes in its own frame. Returns { parts: [{ name, group, box }], warnings }.
// The fronts of a cabinet designed in the shop designer (src/cabinets/shopCutList.js): its doors, shelves, and false fronts and drawers from
// the top down. A design whose heights do not fit the front this simple model draws (a face-frame cabinet's opening heights, say) falls back
// to the default front rather than fail the 3D view.
function designFronts(d, frontH) {
  if (!d) return {};
  const drawers = [...(d.falseFronts ?? []), ...(d.drawers ?? [])],
    room = frontH - (d.doors ? 8 : 0) - drawers.length * 0.125;
  return {
    doors: d.doors,
    shelves: d.shelves,
    drawers: drawers.reduce((a, h) => a + h, 0) <= room ? drawers : [],
  };
}

export function cabinetParts(item, overrides = {}) {
  checkItem(item);
  const c = { ...PART_DEFAULTS, ...overrides };
  const { u, width: W, depth: D, bottom, top, type } = item;
  const whole = (why) => ({ parts: [{ name: type ?? 'item', group: 'carcass', box: itemBox(item) }], warnings: why ? [why] : [] });
  if (!FULL.includes(type)) return whole();
  const Dc = D - c.frontThickness,
    H = top - bottom;
  if (W < c.minPartsWidth || H < c.minPartsHeight || Dc < 6) return whole(`${item.id ?? type}: too small for detailed parts, exported as a box`);
  const T = c.panel,
    toe = bottom === 0 && type !== 'wall' ? c.toeKick : 0;
  const lower = LOWER.includes(type),
    warnings = [],
    parts = [];
  const add = (name, group, u0, u1, w0, w1, v0, v1) => parts.push({ name, group, box: { u0, u1, w0, w1, v0, v1 } });
  const iu0 = u + T,
    iu1 = u + W - T;
  add('Side L', 'carcass', u, u + T, 0, Dc, bottom, top);
  add('Side R', 'carcass', u + W - T, u + W, 0, Dc, bottom, top);
  add('Bottom', 'carcass', iu0, iu1, c.back, Dc, bottom + toe, bottom + toe + T);
  if (lower) {
    add('Stretcher front', 'carcass', iu0, iu1, Dc - c.stretcher, Dc, top - T, top);
    add('Stretcher rear', 'carcass', iu0, iu1, c.back, c.back + c.stretcher, top - T, top);
  } else add('Top', 'carcass', iu0, iu1, c.back, Dc, top - T, top);
  add('Back', 'carcass', iu0, iu1, 0, c.back, bottom + toe, top);
  if (toe) add('Toe kick', 'carcass', iu0, iu1, Dc - c.kickSetback - T, Dc - c.kickSetback, bottom, bottom + toe);

  const layout = item.fronts ?? designFronts(item.design, H - toe);
  const shelves = layout.shelves ?? (type === 'tall' ? Math.max(2, Math.floor((H - toe) / 16) - 1) : type === 'wall' ? (H >= 36 ? 2 : 1) : 1);
  const lo = bottom + toe + T,
    hi = lower ? top : top - T,
    gap = (hi - lo - shelves * T) / (shelves + 1);
  for (let i = 0; i < shelves; i++)
    add(
      `Shelf ${i + 1}`,
      'carcass',
      iu0 + c.shelfInset,
      iu1 - c.shelfInset,
      c.back,
      Dc - c.shelfSetback,
      lo + gap * (i + 1) + T * i,
      lo + gap * (i + 1) + T * (i + 1),
    );

  // the shop designer's door profile wins over the catalog option; glass is for doors, so drawer fronts of a glass-door cabinet are shaker
  const pick = item.design?.doorProfile ?? item.snapshot?.options?.doorStyle,
    style = ['slab', 'shaker', 'glass'].includes(pick) ? pick : 'slab',
    drawerStyle = style === 'glass' ? 'shaker' : style;
  const pulls = item.snapshot?.options?.hardware === 'bar' || layout.pull === true;
  const doors = layout.doors ?? (W <= 24 ? 1 : 2),
    drawers = layout.drawers ?? [];
  if (drawers.some((h) => !(h > 0))) throw new Error(`Cabinet ${item.id ?? '?'}: drawer heights must be positive`);
  const frontBottom = bottom + toe;
  let cursor = top - c.reveal;
  drawers.forEach((h, i) => {
    const b = { u0: u + c.reveal, u1: u + W - c.reveal, w0: Dc, w1: D, v0: cursor - h, v1: cursor };
    if (b.v0 < frontBottom) throw new Error(`Cabinet ${item.id ?? '?'}: drawer fronts are taller than the cabinet`);
    parts.push(...frontPieces(`Drawer front ${i + 1}`, b, drawerStyle, c));
    if (pulls) {
      const L = Math.min(c.drawerPullLength, 0.5 * (b.u1 - b.u0)),
        cx = (b.u0 + b.u1) / 2,
        cy = (b.v0 + b.v1) / 2;
      add(`Drawer pull ${i + 1}`, 'hardware', cx - L / 2, cx + L / 2, D, D + c.pullProjection, cy - c.pullWidth / 2, cy + c.pullWidth / 2);
    }
    cursor = b.v0 - c.gap;
  });
  if (doors > 0) {
    const doorTop = cursor,
      doorBottom = frontBottom + c.reveal,
      dh = doorTop - doorBottom;
    if (!(dh > 6)) throw new Error(`Cabinet ${item.id ?? '?'}: drawer fronts leave no room for doors`);
    const dw = (W - 2 * c.reveal - (doors - 1) * c.gap) / doors;
    for (let i = 0; i < doors; i++) {
      const u0 = u + c.reveal + i * (dw + c.gap),
        b = { u0, u1: u0 + dw, w0: Dc, w1: D, v0: doorBottom, v1: doorTop };
      parts.push(...frontPieces(`Door ${i + 1}`, b, style, c));
      if (pulls) {
        const hingeLeft = doors === 1 ? (layout.hinge ?? 'left') === 'left' : i === 0;
        const pu = hingeLeft ? b.u1 - 1.5 : b.u0 + 1.5,
          L = Math.min(c.pullLength, dh - 3);
        const v0 = lower ? b.v1 - 1.5 - L : type === 'wall' ? b.v0 + 1.5 : Math.min(Math.max(bottom + toe + 34, b.v0 + 1.5), b.v1 - 1.5 - L);
        add(`Pull ${i + 1}`, 'hardware', pu - c.pullWidth / 2, pu + c.pullWidth / 2, D, D + c.pullProjection, v0, v0 + L);
      }
    }
  }
  return { parts, warnings };
}

export function buildCabinetNodes(run, { elevation = 0, detail = 'parts' } = {}) {
  const frame = frameOf(run, elevation);
  const nodes = [];
  for (const item of run.items ?? []) {
    const base = `${item.snapshot?.name ?? item.sku} ${item.id}`;
    const extras = {
      sku: item.sku,
      type: item.type,
      runId: run.id,
      wallId: run.wallId ?? null,
      name: item.snapshot?.name ?? null,
      widthIn: item.width,
      heightIn: item.top - item.bottom,
      depthIn: item.depth,
      priceCents: item.priceCents ?? null,
    };
    if (detail === 'box') {
      checkItem(item);
      nodes.push({
        itemId: item.id,
        name: base,
        mesh: boxesMesh([itemBox(item)], frame),
        color: COLORS[item.type] ?? [0.7, 0.7, 0.7, 1],
        extras: { ...extras, part: 'box' },
      });
      continue;
    }
    const { parts, warnings } = cabinetParts(item);
    const finish = FINISH[item.snapshot?.options?.finish] ?? COLORS[item.type] ?? [0.7, 0.7, 0.7, 1];
    for (const group of ['carcass', 'fronts', 'glass', 'hardware']) {
      const boxes = parts.filter((p) => p.group === group).map((p) => p.box);
      if (!boxes.length) continue;
      nodes.push({
        itemId: item.id,
        name: `${base} ${group}`,
        mesh: boxesMesh(boxes, frame),
        color: group === 'fronts' ? finish : GROUP_COLOR[group],
        extras: { ...extras, part: group, ...(warnings.length ? { warnings } : {}) },
      });
    }
  }
  return nodes;
}
