// @ts-check
// Face-frame layout: frame parts, opening sizes, and door/drawer-front sizes.
// Standalone: not yet merged into buildCabinet. Inches, solid-wood frame, grain along length.
// input.falseFronts: heights of fixed (non-opening) front panels stacked above the drawer openings.
export const FF_DEFAULTS = {
  thickness: 0.75,
  stile: 1.5,
  rail: 1.5,
  midStile: 1.5,
  toeKick: 4.5,
  overlay: 0.5,
  insetGap: 0.0625,
  doorGap: 0.125,
  minOpening: 2,
  sizes: { base: 34.5, wall: 30, tall: 84 },
};
const r16 = (x) => Math.round(x * 16) / 16;
const fp = (name, length, width, qty = 1) => ({
  name,
  length: r16(length),
  width: r16(width),
  thickness: 0.75,
  qty,
  material: 'hardwood',
  grain: 'length',
});

export function buildFaceFrame(input, overrides = {}) {
  const s = { ...FF_DEFAULTS, ...overrides };
  const { type, width } = input;
  if (!(type in s.sizes)) throw new Error(`Unknown cabinet type: ${type}`);
  const style = input.style ?? 'overlay';
  if (!['overlay', 'inset'].includes(style)) throw new Error(`Unknown door style: ${style}`);
  const height = input.height ?? s.sizes[type];
  const doors = input.doors ?? 0;
  const drawerOpenings = input.drawerOpenings ?? [];
  const falseOpenings = input.falseFronts ?? [];
  if (!(width > 0) || !(height > 0)) throw new Error('Dimensions must be positive');
  if (!Number.isInteger(doors) || doors < 0) throw new Error('Doors must be a non-negative integer');
  for (const h of falseOpenings) if (!(h >= s.minOpening)) throw new Error(`False-front opening must be at least ${s.minOpening}"`);
  for (const h of drawerOpenings) if (!(h >= s.minOpening)) throw new Error(`Drawer opening must be at least ${s.minOpening}"`);

  const toe = type === 'wall' ? 0 : s.toeKick;
  const frameH = height - toe;
  const stacked = [...falseOpenings, ...drawerOpenings];
  const sections = stacked.length + (doors ? 1 : 0);
  const openW = width - 2 * s.stile;
  if (openW < s.minOpening) throw new Error('Cabinet is too narrow for the stiles');

  const parts = [fp('Stile', frameH, s.stile, 2)];
  const midRails = Math.max(sections - 1, 0);
  parts.push(fp('Top/bottom rail', openW, s.rail, 2));
  if (midRails) parts.push(fp('Intermediate rail', openW, s.rail, midRails));

  const drawerSum = stacked.reduce((a, b) => a + b, 0);
  const doorOpenH = frameH - 2 * s.rail - midRails * s.rail - drawerSum;
  if (doors && doorOpenH < s.minOpening) throw new Error('Drawer openings leave no room for doors');
  if (!doors && stacked.length) {
    const last = frameH - 2 * s.rail - midRails * s.rail - drawerSum;
    if (Math.abs(last) > 1e-9 && last < 0) throw new Error('Drawer openings are taller than the frame');
  }

  const openings = [];
  falseOpenings.forEach((h, i) => openings.push({ kind: 'false-front', index: i + 1, width: r16(openW), height: r16(h) }));
  drawerOpenings.forEach((h, i) => openings.push({ kind: 'drawer', index: i + 1, width: r16(openW), height: r16(h) }));
  let doorOpenW = 0,
    doorList = [];
  if (doors) {
    const mids = doors - 1;
    if (mids) parts.push(fp('Center stile', doorOpenH, s.midStile, mids));
    doorOpenW = (openW - mids * s.midStile) / doors;
    if (doorOpenW < s.minOpening) throw new Error('Door openings are too narrow');
    openings.push({ kind: 'door', count: doors, width: r16(doorOpenW), height: r16(doorOpenH) });
    for (let i = 0; i < doors; i++) {
      let w, h;
      if (style === 'inset') {
        w = doorOpenW - 2 * s.insetGap;
        h = doorOpenH - 2 * s.insetGap;
      } else {
        const left = i === 0 ? s.overlay : (s.midStile - s.doorGap) / 2;
        const right = i === doors - 1 ? s.overlay : (s.midStile - s.doorGap) / 2;
        w = doorOpenW + left + right;
        h = doorOpenH + 2 * s.overlay;
      }
      doorList.push({ width: r16(w), height: r16(h) });
    }
  }
  const frontFor = (h) =>
    style === 'inset'
      ? { width: r16(openW - 2 * s.insetGap), height: r16(h - 2 * s.insetGap) }
      : { width: r16(openW + 2 * s.overlay), height: r16(h + 2 * s.overlay) };
  const drawerFronts = drawerOpenings.map(frontFor);
  const falseFronts = falseOpenings.map(frontFor);

  const joints = 2 * 2 + midRails * 2 + (doors > 1 ? (doors - 1) * 2 : 0);
  return {
    type,
    width,
    frameHeight: r16(frameH),
    style,
    parts,
    openings,
    doors: doorList,
    drawerFronts,
    falseFronts,
    joints,
    pocketScrews: joints * 2,
  };
}
