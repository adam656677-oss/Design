// @ts-check
// Joinery detail for cabinets built by buildCabinet (custom.js). Inches. Reads a cabinet, never changes it.
// Every default below is an assumption, not a standard; override per shop.
export const JOINERY_DEFAULTS = {
  dadoDepth: 0.25,
  bottomHeightWall: 0.5,
  backRabbetDepth: 0.375,
  backClearance: 0.0625,
  pinDiameter: 0.2,
  pinHoleDepth: 0.375,
  pinSpacing: 32 / 25.4,
  pinFrontSetback: 2,
  pinBackSetback: 2,
  pinEndMargin: 3,
  backFastenerSpacing: 6,
  frameBradSpacing: 8,
  pocketScrewsPerEnd: 2,
  toeKickScrews: 4,
  slideScrewsPerPair: 12,
  grooveWidth: 0.25,
  grooveDepth: 0.25,
  grooveFromEdge: 0.5,
  boxRabbetDepth: 0.25,
};
const r3 = (x) => Math.round(x * 1000) / 1000;
const find = (cab, name) => cab.parts.find((p) => p.name === name);

export function buildJoinery(cab, overrides = {}) {
  const j = { ...JOINERY_DEFAULTS, ...overrides };
  if (!cab || !Array.isArray(cab.parts)) throw new Error('Expected a cabinet with a parts list');
  const side = find(cab, 'Side');
  if (!side) throw new Error('Cabinet has no Side part');
  const t = side.thickness;
  if (!(j.dadoDepth > 0) || j.dadoDepth >= t / 2) throw new Error(`Dado depth must be between 0 and half the panel thickness (${t / 2}")`);
  const back = find(cab, 'Back');
  const bt = back ? back.thickness : 0;
  const toe = find(cab, 'Toe kick')?.width ?? 0;
  const ops = [],
    warnings = [],
    adjustments = [];
  const fasteners = { backFasteners: 0, pocketScrews: 0, toeKickScrews: 0, frameBrads: 0, slideScrews: 0 };
  const op = (part, kind, o) => ops.push({ part, kind, ...o });

  const bottomY = cab.type === 'wall' ? j.bottomHeightWall : toe;
  const topY = side.length - t;
  op('Side', 'dado', { qty: 2, purpose: 'bottom', y: r3(bottomY), width: t, depth: j.dadoDepth, through: true });
  const tops = find(cab, 'Top');
  if (tops) op('Side', 'dado', { qty: 2, purpose: 'top', y: r3(topY), width: t, depth: j.dadoDepth, through: true });
  if (back) {
    op('Side', 'rabbet', { qty: 2, purpose: 'back', edge: 'rear', width: bt, depth: j.backRabbetDepth });
    adjustments.push({ part: 'Back', dimension: 'length', from: back.length, to: r3(back.length + 2 * j.backRabbetDepth - 2 * j.backClearance) });
    const perimeter = 2 * (back.length + back.width);
    fasteners.backFasteners = Math.ceil(perimeter / j.backFastenerSpacing);
  }
  for (const name of ['Bottom', 'Top']) {
    const p = find(cab, name);
    if (p) adjustments.push({ part: name, dimension: 'length', from: p.length, to: r3(p.length + 2 * j.dadoDepth) });
  }

  const shelves = find(cab, 'Shelf');
  if (shelves) {
    const lo = bottomY + t + j.pinEndMargin,
      hi = topY - j.pinEndMargin;
    if (hi <= lo) warnings.push('Cabinet is too short for shelf-pin holes');
    else {
      const perColumn = Math.floor((hi - lo) / j.pinSpacing) + 1;
      const columns = [j.pinFrontSetback, r3(side.width - bt - j.pinBackSetback)];
      op('Side', 'shelf-pin holes', { qty: 2, columns, perColumn, firstY: r3(lo), spacing: r3(j.pinSpacing), diameter: j.pinDiameter, depth: j.pinHoleDepth });
      fasteners.pinHoles = 2 * columns.length * perColumn;
    }
  }

  for (const name of ['Front stretcher', 'Rear stretcher']) {
    const p = find(cab, name);
    if (p) {
      op(name, 'pocket holes', { qty: p.qty, perEnd: j.pocketScrewsPerEnd, ends: 2 });
      fasteners.pocketScrews += p.qty * 2 * j.pocketScrewsPerEnd;
    }
  }
  if (toe) fasteners.toeKickScrews = j.toeKickScrews;

  if (cab.construction === 'face-frame') {
    for (const p of cab.parts.filter((q) => q.name === 'Stile')) fasteners.frameBrads += p.qty * (Math.ceil(p.length / j.frameBradSpacing) + 1);
  }

  for (const p of cab.parts.filter((q) => /^Drawer \d+ side$/.test(q.name))) {
    const n = p.name.split(' ')[1];
    // butt-jointed boxes: a rabbet at each end of the sides takes the front and back; dovetailed boxes are cut on the dovetail jig instead
    if (cab.drawerBox?.joinery === 'dovetail') op(p.name, 'dovetail', { qty: p.qty, purpose: 'front/back', edge: 'both ends' });
    else
      op(p.name, 'rabbet', {
        qty: p.qty,
        purpose: 'front/back',
        edge: 'both ends',
        width: find(cab, `Drawer ${n} front/back`).thickness,
        depth: j.boxRabbetDepth,
      });
    for (const nm of [p.name, `Drawer ${n} front/back`])
      op(nm, 'groove', { qty: find(cab, nm).qty, purpose: 'bottom', fromEdge: j.grooveFromEdge, width: j.grooveWidth, depth: j.grooveDepth });
  }
  fasteners.slideScrews = ((cab.hardware?.slidePairs ?? 0) + (cab.hardware?.underSlidePairs ?? 0)) * j.slideScrewsPerPair;
  const gluedJoints = 2 + (tops ? 2 : 0) + (back ? 2 : 0);
  return { operations: ops, adjustments, fasteners, gluedJoints, warnings };
}
