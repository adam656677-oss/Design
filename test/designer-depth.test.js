import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCabinet } from '../src/cabinets/custom.js';
import { buildManufacturing } from '../src/cabinets/manufacturing.js';
import { normalizeDesign, shopInput, frontLayout, describeDesign, buildProjectCutList, effectiveDesign, SHOP_VENDOR } from '../src/cabinets/shopCutList.js';

const part = (cab, name) => cab.parts.find((p) => p.name === name);
const base = (o = {}) => ({ type: 'base', width: 24, height: 34.5, depth: 23.25, doors: 1, shelves: 1, ...o });

test('shaker doors: hardwood stiles and rails round a 1/4 in panel; slab doors are unchanged', () => {
  const slab = buildCabinet(base());
  assert.ok(part(slab, 'Door'));
  const sh = buildCabinet(base({ doorProfile: 'shaker' }));
  assert.equal(part(sh, 'Door'), undefined);
  const door = part(slab, 'Door'); // the door size is the same; only how it is made changes
  const stile = part(sh, 'Door stile'),
    rail = part(sh, 'Door rail'),
    panel = part(sh, 'Door panel');
  assert.equal(stile.qty, 2);
  assert.equal(stile.length, door.length);
  assert.equal(stile.material, 'hardwood');
  // rails fit between the 2 1/4 in stiles with a 3/8 in tongue each end
  assert.equal(rail.length, door.width - 2 * 2.25 + 0.75);
  assert.equal(rail.qty, 2);
  // the panel: the opening plus the groove each side, less 1/16 in each side to move
  assert.equal(panel.thickness, 0.25);
  assert.equal(panel.width, door.width - 4.5 + 2 * (0.375 - 0.0625));
  assert.equal(panel.length, door.length - 4.5 + 2 * (0.375 - 0.0625));
  assert.equal(sh.glass.length, 0);
});

test('glass doors: the frame, no panel, and the pane on the glass list', () => {
  const g = buildCabinet(base({ doorProfile: 'glass', doors: 2, width: 30 }));
  assert.equal(part(g, 'Door panel'), undefined);
  assert.equal(part(g, 'Door stile').qty, 4);
  assert.equal(g.glass.length, 1);
  assert.equal(g.glass[0].qty, 2);
  assert.throws(() => buildCabinet(base({ doorProfile: 'raised' })), /Unknown door profile/);
  // a door too narrow for the frame is refused
  assert.throws(() => buildCabinet(base({ doorProfile: 'shaker', width: 9, doors: 2 })), /too small/);
});

test('drawer boxes: side thickness, dovetail or butt, side-mount or undermount slides', () => {
  const plain = buildCabinet(base({ doors: 0, drawerFronts: [6, 6, 10.875] }));
  const fb = part(plain, 'Drawer 1 front/back'),
    sd = part(plain, 'Drawer 1 side');
  assert.equal(sd.thickness, 0.5);
  assert.equal(sd.material, 'plywood');
  assert.equal(plain.hardware.slidePairs, 3);
  // 5/8 in hardwood sides, dovetailed: the front and back run the full box width
  const dt = buildCabinet(base({ doors: 0, drawerFronts: [6, 6, 10.875], drawerBox: { sides: 0.625, material: 'hardwood', joinery: 'dovetail' } }));
  const dfb = part(dt, 'Drawer 1 front/back');
  assert.equal(dfb.thickness, 0.625);
  assert.equal(dfb.material, 'hardwood');
  assert.equal(dfb.length, fb.length + 1); // butt: box width - 2 x 1/2 in; dovetail: the box width
  // undermount: a wider box (5/8 in clearance in all, not 1 in) and its own slide line
  const um = buildCabinet(base({ doors: 0, drawerFronts: [6, 6, 10.875], drawerBox: { slide: 'under' } }));
  assert.equal(part(um, 'Drawer 1 front/back').length, fb.length + 0.375);
  assert.equal(um.hardware.slidePairs, 0);
  assert.equal(um.hardware.underSlidePairs, 3);
  // the joinery: a dovetailed box has no rabbet in its sides, and slide screws count either kind of slide
  const m = buildManufacturing(base({ doors: 0, drawerFronts: [6, 6, 10.875], drawerBox: { joinery: 'dovetail', slide: 'under' } }));
  assert.ok(m.joinery.operations.some((o) => o.kind === 'dovetail'));
  assert.ok(!m.joinery.operations.some((o) => o.kind === 'rabbet' && /^Drawer/.test(o.part)));
  assert.ok(m.fasteners.slideScrews > 0);
  assert.throws(() => buildCabinet(base({ drawerBox: { sides: 0.75 } })), /1\/2 or 5\/8/);
});

test('blind corner: a fixed panel on one side and the doors over the rest', () => {
  const c = buildCabinet(base({ width: 42, doors: 1, blind: { width: 15, side: 'left' } }));
  const bp = part(c, 'Blind panel'),
    door = part(c, 'Door');
  assert.equal(bp.width, 15);
  // 42 - 15 blind - 1/16 reveal - 1/16 gap
  assert.equal(door.width, 42 - 15 - 0.0625 - 0.0625);
  assert.throws(() => buildCabinet(base({ width: 20, blind: { width: 15, side: 'left' } })), /at least 6 in/);
  assert.throws(() => buildCabinet(base({ construction: 'face-frame', blind: { width: 15, side: 'left' } })), /frameless/);
  // the sketch draws the blind panel on its side and the door beside it
  const f = frontLayout({ type: 'base', width: 42, height: 34.5, doors: 1, blind: { width: 15, side: 'right' } });
  const blind = f.rects.find((r) => r.kind === 'blind'),
    d = f.rects.find((r) => r.kind === 'door');
  assert.equal(blind.x, 27);
  assert.ok(d.x + d.w <= 27);
});

test('the designer keeps the new choices and the project cut list orders the glass', () => {
  const d = normalizeDesign(
    { construction: 'frameless', doors: 2, shelves: 1, drawers: [6], doorProfile: 'glass', drawerBox: { sides: 0.625, joinery: 'dovetail', slide: 'under' } },
    { type: 'base' },
  );
  assert.equal(d.doorProfile, 'glass');
  assert.deepEqual(d.drawerBox, { sides: 0.625, material: 'plywood', joinery: 'dovetail', slide: 'under' });
  assert.match(describeDesign(d), /glass doors/);
  assert.match(describeDesign(d), /dovetailed plywood boxes, 5\/8" sides, undermount slides/);
  assert.throws(() => normalizeDesign({ construction: 'face-frame', doors: 1, shelves: 0, blind: { width: 12, side: 'left' } }), /frameless/);
  const item = (id, u, design) => ({
    id,
    u,
    width: 30,
    depth: 24,
    bottom: 0,
    top: 34.5,
    type: 'base',
    sku: 'SHOP-B',
    snapshot: { vendor: SHOP_VENDOR, options: { construction: 'frameless', doors: 2, shelves: 1, drawers: 1 } },
    design,
  });
  const run = { id: 'r1', items: [item('a', 0, d), item('b', 30, d), item('c', 60, null)] };
  const cl = buildProjectCutList([run], {});
  assert.deepEqual(cl.problems, []);
  assert.equal(cl.glass.length, 1);
  assert.equal(cl.glass[0].qty, 4); // two glass doors on each of two cabinets
  assert.ok(cl.hardware.some((h) => h.key === 'underSlidePairs' && h.qty === 2));
  assert.ok(cl.hardware.some((h) => h.key === 'slidePairs' && h.qty === 1)); // the plain cabinet keeps side-mount slides
  // a cabinet with no design still builds exactly as before
  assert.deepEqual(Object.keys(shopInput(item('x', 0, null))).sort(), ['construction', 'depth', 'doors', 'drawerFronts', 'height', 'shelves', 'type', 'width']);
  assert.equal(effectiveDesign(item('x', 0, null)).doorProfile, 'slab');
});

test('3D: a designed cabinet shows its design: glass doors with glass panes, shaker drawer fronts, its door and drawer counts', async () => {
  const { cabinetParts } = await import('../src/export/cabinetMesh.js');
  const item = (design) => ({
    id: 'a',
    u: 0,
    width: 30,
    depth: 24,
    bottom: 0,
    top: 34.5,
    type: 'base',
    sku: 'SHOP-B',
    snapshot: { vendor: SHOP_VENDOR, options: { construction: 'frameless', doors: 2, shelves: 1 } },
    design,
  });
  const plain = cabinetParts(item(null)).parts;
  assert.ok(!plain.some((p) => p.group === 'glass'));
  const d = normalizeDesign({ construction: 'frameless', doors: 2, shelves: 1, drawers: [6], doorProfile: 'glass' }, { type: 'base' });
  const parts = cabinetParts(item(d)).parts;
  assert.equal(parts.filter((p) => p.group === 'glass').length, 2, 'a pane in each of the two doors');
  assert.ok(parts.some((p) => /^Drawer front 1/.test(p.name)));
  assert.ok(!parts.some((p) => /^Drawer front 1 glass/.test(p.name)), 'the drawer front is not glass');
  // a single door
  const one = cabinetParts(item(normalizeDesign({ construction: 'frameless', doors: 1, shelves: 0 }, { type: 'base' }))).parts;
  assert.ok(one.some((p) => /^Door 1/.test(p.name)) && !one.some((p) => /^Door 2/.test(p.name)));
});

test('a shop-built lazy Susan corner: pie-cut parts, the Susan on the hardware list, placed in a corner', async () => {
  const { buildCabinet: build, SUSAN_DIAMETERS } = await import('../src/cabinets/custom.js');
  const c = build({ type: 'corner', corner: { kind: 'lazySusan' }, width: 36, height: 34.5, depth: 23.25 });
  const names = c.parts.map((p) => p.name);
  for (const n of ['Side', 'Bottom', 'Back', 'Back (second)', 'Front stretcher', 'Rear stretcher', 'Toe kick', 'Door']) assert.ok(names.includes(n), n);
  assert.ok(!names.includes('Shelf'));
  assert.equal(part(c, 'Door').qty, 2);
  assert.equal(part(c, 'Bottom').length, 35.75);
  assert.equal(c.hardware.lazySusans, 1);
  assert.equal(c.susan.diameter, SUSAN_DIAMETERS[36]);
  assert.throws(() => build({ type: 'corner', corner: { kind: 'lazySusan' }, width: 24, height: 34.5 }), /30 to 42/);
  // a glass pair: frames and two panes
  const g = build({ type: 'corner', corner: { kind: 'lazySusan' }, width: 33, height: 34.5, depth: 23.25, doorProfile: 'glass' });
  assert.equal(part(g, 'Door stile').qty, 4);
  assert.equal(g.glass[0].qty, 2);
  // through the store with the shop catalog: placed at the start of a wall, in the corner
  const { readFileSync } = await import('node:fs');
  const { importCatalog } = await import('../src/catalog/catalog.js');
  const { createApp } = await import('../app/store.js');
  const app = createApp({ catalog: importCatalog(readFileSync(new URL('../data/shop-catalog.json', import.meta.url), 'utf8')) });
  app.newRoom(12, 10);
  const run = app.view.runs.find((r) => r.link.startKind === 'inside') ?? app.view.runs[0];
  app.place(run.id, 'SB-SUSAN', { width: 36, height: 34.5, depth: 36, options: { construction: 'frameless' } }, 0);
  const cl = app.view.cutList;
  assert.deepEqual(cl.problems, []);
  assert.ok(cl.hardware.some((h) => h.key === 'lazySusans' && h.qty === 1));
  assert.ok(cl.cutList.some((r) => r.name === 'Back (second)'));
  // its doors can be made shaker
  const it = app.view.runs.find((r) => r.id === run.id).items[0];
  app.setDesign(run.id, it.id, { construction: 'frameless', doors: 2, shelves: 0, doorProfile: 'shaker' });
  assert.ok(app.view.cutList.cutList.some((r) => r.name === 'Door panel'));
});
