import test from 'node:test';
import assert from 'node:assert/strict';
import { cabinetParts, buildCabinetNodes, buildCabinetMesh } from '../src/export/cabinetMesh.js';
import { buildGlb } from '../src/export/gltf.js';
import { meshVolume } from '../src/export/wallMesh.js';
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const item = (o = {}) => ({
  id: 'c1',
  sku: 'B24',
  type: 'base',
  u: 10,
  width: 24,
  depth: 24,
  bottom: 0,
  top: 34.5,
  snapshot: { name: 'Base 24', options: {} },
  ...o,
});
const withOpts = (options, o = {}) => item({ snapshot: { name: 'X', options }, ...o });
const run = { id: 'R', wallId: 'S', link: { origin: { x: 0, y: 0 }, dir: { x: 1, y: 0 } }, items: [] };
const get = (r, name) => r.parts.find((p) => p.name === name);
const of = (r, re) => r.parts.filter((p) => re.test(p.name));
const vol = (b) => Math.max(0, b.u1 - b.u0) * Math.max(0, b.w1 - b.w0) * Math.max(0, b.v1 - b.v0);
const overlap = (a, b) =>
  vol({
    u0: Math.max(a.u0, b.u0),
    u1: Math.min(a.u1, b.u1),
    w0: Math.max(a.w0, b.w0),
    w1: Math.min(a.w1, b.w1),
    v0: Math.max(a.v0, b.v0),
    v1: Math.min(a.v1, b.v1),
  });

test('24 in base: carcass panels, one door sized like the cut list', () => {
  const r = cabinetParts(item());
  for (const n of ['Side L', 'Side R', 'Bottom', 'Stretcher front', 'Stretcher rear', 'Back', 'Toe kick', 'Shelf 1', 'Door 1']) assert.ok(get(r, n), n);
  assert.ok(!get(r, 'Top'));
  const d = get(r, 'Door 1').box;
  near(d.u1 - d.u0, 23.875);
  near(d.v1 - d.v0, 29.875);
  near(d.w1, 24);
  near(d.w0, 23.25);
});
test('30 in base gets two 14 29/32 in doors with the shared 1/16 in gap', () => {
  const r = cabinetParts(item({ width: 30 }));
  const doors = of(r, /^Door \d$/);
  assert.equal(doors.length, 2);
  doors.forEach((d) => near(d.box.u1 - d.box.u0, 14.90625));
  near(doors[1].box.u0 - doors[0].box.u1, 0.0625);
});
test('wall cabinet: top panel, no toe kick, full-height door', () => {
  const r = cabinetParts(item({ type: 'wall', depth: 12, bottom: 54, top: 84, width: 24 }));
  assert.ok(get(r, 'Top'));
  assert.ok(!get(r, 'Toe kick'));
  assert.ok(!get(r, 'Stretcher front'));
  const d = get(r, 'Door 1').box;
  near(d.v1 - d.v0, 29.875);
  near(d.v0, 54.0625);
});
test('carcass panels never overlap each other, and fronts never overlap the carcass', () => {
  for (const it of [
    item(),
    item({ width: 36 }),
    item({ type: 'wall', depth: 12, bottom: 54, top: 84 }),
    item({ type: 'tall', top: 84, width: 24 }),
    item({ fronts: { drawers: [6, 6], doors: 1 }, width: 30 }),
  ]) {
    const r = cabinetParts(it),
      car = r.parts.filter((p) => p.group === 'carcass'),
      fr = r.parts.filter((p) => p.group !== 'carcass' && p.group !== 'hardware');
    for (let i = 0; i < car.length; i++) {
      for (let j = i + 1; j < car.length; j++) assert.ok(overlap(car[i].box, car[j].box) < 1e-9, `${it.type}: ${car[i].name} / ${car[j].name}`);
      for (const f of fr) assert.ok(overlap(car[i].box, f.box) < 1e-9, `${it.type}: ${car[i].name} / ${f.name}`);
    }
  }
});
test('everything except hardware stays inside the cabinet footprint, and the front is flush with it', () => {
  for (const it of [item(), item({ width: 36, type: 'base' }), item({ type: 'tall', top: 84 }), item({ type: 'wall', depth: 12, bottom: 54, top: 84 })]) {
    const bs = cabinetParts(it)
      .parts.filter((p) => p.group !== 'hardware')
      .map((p) => p.box);
    near(Math.min(...bs.map((b) => b.u0)), it.u);
    near(Math.max(...bs.map((b) => b.u1)), it.u + it.width);
    near(Math.min(...bs.map((b) => b.w0)), 0);
    near(Math.max(...bs.map((b) => b.w1)), it.depth);
    assert.ok(Math.min(...bs.map((b) => b.v0)) >= it.bottom - 1e-9 && Math.max(...bs.map((b) => b.v1)) <= it.top + 1e-9);
  }
});
test('drawer plus door stack from the top', () => {
  const r = cabinetParts(item({ width: 18, fronts: { drawers: [6], doors: 1 } }));
  const dr = get(r, 'Drawer front 1').box,
    dd = get(r, 'Door 1').box;
  near(dr.v1, 34.4375);
  near(dr.v0, 28.4375);
  near(dd.v1, 28.375);
  near(dd.v0, 4.5625);
  near(dd.v1 - dd.v0, 23.8125);
});
test('drawers only, no door', () => {
  const r = cabinetParts(item({ fronts: { drawers: [6, 6, 6], doors: 0 } }));
  assert.equal(of(r, /^Drawer front \d$/).length, 3);
  assert.equal(of(r, /^Door/).length, 0);
});
test('door styles: slab, shaker and glass', () => {
  assert.equal(of(cabinetParts(item()), /^Door 1/).length, 1);
  const s = cabinetParts(withOpts({ doorStyle: 'shaker' }));
  assert.equal(of(s, /^Door 1/).length, 5);
  const panel = get(s, 'Door 1 panel').box;
  near(panel.w1 - panel.w0, 0.25);
  const g = cabinetParts(withOpts({ doorStyle: 'glass' }));
  assert.equal(of(g, /^Door 1/).filter((p) => p.group === 'glass').length, 1);
  assert.equal(cabinetParts(withOpts({ doorStyle: 'mystery' })).parts.filter((p) => /^Door 1/.test(p.name)).length, 1);
});
test('a front too small for a frame falls back to a slab', () => {
  const r = cabinetParts(withOpts({ doorStyle: 'shaker' }, { fronts: { drawers: [3], doors: 1 } }));
  assert.equal(of(r, /^Drawer front 1/).length, 1);
  assert.equal(of(r, /^Door 1/).length, 5);
});
test('bar pulls follow the hardware option', () => {
  assert.equal(of(cabinetParts(item()), /Pull/).length, 0);
  const one = cabinetParts(withOpts({ hardware: 'bar' }));
  const p = get(one, 'Pull 1').box;
  near(p.w0, 24);
  near(p.w1, 25);
  assert.equal(get(one, 'Pull 1').group, 'hardware');
  assert.equal(of(cabinetParts(withOpts({ hardware: 'bar' }, { width: 36 })), /^Pull/).length, 2);
  const dp = get(cabinetParts(withOpts({ hardware: 'bar' }, { fronts: { drawers: [6], doors: 0 } })), 'Drawer pull 1').box;
  near(dp.u1 - dp.u0, 5);
});
test('fillers, panels and tiny units become one box', () => {
  assert.equal(cabinetParts(item({ type: 'filler', width: 3 })).parts.length, 1);
  const tiny = cabinetParts(item({ width: 6 }));
  assert.equal(tiny.parts.length, 1);
  assert.equal(tiny.warnings.length, 1);
});
test('bad layouts are rejected', () => {
  assert.throws(() => cabinetParts(item({ fronts: { drawers: [20, 20], doors: 0 } })), /taller than the cabinet/);
  assert.throws(() => cabinetParts(item({ fronts: { drawers: [24], doors: 1 } })), /no room for doors/);
  assert.throws(() => cabinetParts(item({ fronts: { drawers: [0] } })), /must be positive/);
  assert.throws(() => cabinetParts(item({ width: 0 })), /invalid size/);
});
test('nodes are grouped by material and carry the same cabinet data', () => {
  const r = { ...run, items: [withOpts({ doorStyle: 'glass', finish: 'white', hardware: 'bar' }, { type: 'wall', depth: 12, bottom: 54, top: 84 })] };
  const nodes = buildCabinetNodes(r);
  assert.deepEqual(
    nodes.map((n) => n.extras.part),
    ['carcass', 'fronts', 'glass', 'hardware'],
  );
  assert.ok(nodes.every((n) => n.itemId === 'c1' && n.extras.sku === 'B24'));
  assert.deepEqual(nodes[1].color, [0.93, 0.93, 0.9, 1]);
  const total = nodes.reduce((s, n) => s + meshVolume(n.mesh), 0);
  const expected = cabinetParts(r.items[0]).parts.reduce((s, p) => s + vol(p.box), 0);
  near(total, expected, 1e-3);
});
test('box detail still gives one node per cabinet', () => {
  const nodes = buildCabinetNodes({ ...run, items: [item(), item({ id: 'c2', u: 34 })] }, { detail: 'box' });
  assert.equal(nodes.length, 2);
  near(meshVolume(nodes[0].mesh), 24 * 24 * 34.5, 1e-3);
  near(meshVolume(buildCabinetMesh(item(), run)), 24 * 24 * 34.5, 1e-3);
});
test('translucent glass becomes a blended material in the glb', () => {
  const nodes = buildCabinetNodes({ ...run, items: [withOpts({ doorStyle: 'glass' }, { type: 'wall', depth: 12, bottom: 54, top: 84 })] });
  const glb = buildGlb(nodes);
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
  assert.equal(json.materials.filter((m) => m.alphaMode === 'BLEND').length, 1);
  assert.equal(json.nodes.length, 3);
});
