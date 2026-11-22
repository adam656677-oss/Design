import test from 'node:test';
import assert from 'node:assert/strict';
import { planStructure, normalizeStructure } from '../src/landscape/structures.js';

const row = (p, re) => p.rows.find((r) => re.test(r.item));

test('a pergola: four posts, two beams, rafters at the spacing, with the overhang', () => {
  const p = planStructure({ type: 'pergola', width: 12, depth: 10, overhang: 1, spacing: 16 });
  assert.equal(p.parts.filter((q) => q.kind === 'post').length, 4);
  assert.equal(row(p, /Beams/).qty, 28);
  // 14 ft of beam at 16 in: 11 rafters
  assert.equal(row(p, /Rafters/).qty, 11);
  // the beams sit on the posts and the rafters on the beams
  const post = p.parts.find((q) => q.kind === 'post'),
    beam = p.parts.find((q) => q.kind === 'beam'),
    raf = p.parts.find((q) => q.kind === 'rafter');
  assert.ok(Math.abs(post.z1 - beam.z0) < 1e-9 && Math.abs(beam.z1 - raf.z0) < 1e-9);
  assert.equal(raf.z1, 9);
  assert.equal(p.notes.length, 0);
  // a long pergola gets a middle pair of posts
  assert.equal(planStructure({ type: 'pergola', width: 20 }).parts.filter((q) => q.kind === 'post').length, 6);
});

test('the footprint turns with the structure', () => {
  const p = planStructure({ type: 'pergola', x: 10, y: 5, width: 12, depth: 10, overhang: 0, rotation: 90 });
  const xs = p.footprint.map((q) => q.x),
    ys = p.footprint.map((q) => q.y);
  assert.equal(Math.max(...xs) - Math.min(...xs), 10);
  assert.equal(Math.max(...ys) - Math.min(...ys), 12);
  assert.equal((Math.max(...xs) + Math.min(...xs)) / 2, 10);
});

test('a gazebo has eight posts, a pyramid roof and its roofing area', () => {
  const g = planStructure({ type: 'gazebo' });
  assert.equal(g.parts.filter((q) => q.kind === 'post').length, 8);
  assert.ok(g.parts.some((q) => q.kind === 'roof' && q.pyramid));
  assert.ok(row(g, /Roofing/).qty > 100);
  assert.equal(g.footprint.length, 8);
});

test('a shed: floor, walls, a sloped roof, and a permit note over 200 sq ft', () => {
  const s = planStructure({ type: 'shed', width: 10, depth: 8 });
  assert.equal(row(s, /Floor/).qty, 80);
  assert.ok(row(s, /Roofing/).qty > 80);
  assert.equal(s.parts.filter((q) => q.kind === 'wall').length, 4);
  assert.equal(s.notes.length, 0);
  assert.match(planStructure({ type: 'shed', width: 16, depth: 14 }).notes.join(' '), /224 sq ft/);
});

test('an outdoor kitchen lays out its appliances along the counter', () => {
  const k = planStructure({ type: 'kitchen', width: 10 });
  assert.deepEqual(normalizeStructure({ type: 'kitchen' }).items, ['storage', 'grill', 'storage', 'sink']);
  assert.equal(k.problems.length, 0);
  assert.equal(k.structure.layout.length, 4);
  assert.equal(row(k, /Grill/).qty, 1);
  assert.match(k.notes.join(' '), /gas line/);
  assert.match(k.notes.join(' '), /GFCI/);
  assert.match(planStructure({ type: 'kitchen', width: 8 }).problems.join(' '), /appliances need 10 ft/);
});
