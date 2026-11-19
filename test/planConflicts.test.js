import test from 'node:test';
import assert from 'node:assert/strict';
import { planConflicts, describeConflict } from '../src/cabinets/planConflicts.js';
const P = [
  { x: 0.25, y: 0.25 },
  { x: 11.75, y: 0.25 },
  { x: 11.75, y: 9.75 },
  { x: 0.25, y: 9.75 },
];
const names = ['S', 'E', 'N', 'W'];
const cab = (id, u, o = {}) => ({ id, sku: 'B24', u, width: 24, depth: 24, bottom: 0, top: 34.5, ...o });
const room = () =>
  P.map((p, i) => {
    const q = P[(i + 1) % 4],
      L = Math.hypot(q.x - p.x, q.y - p.y);
    return { id: names[i], lengthIn: L * 12, link: { origin: p, dir: { x: (q.x - p.x) / L, y: (q.y - p.y) / L } }, items: [] };
  });
const fill = (runs, spec) => runs.map((r) => ({ ...r, items: spec[r.id] ?? [] }));
const pairs = (cs) => cs.map((c) => `${c.itemA}/${c.itemB}`).sort();

test('only the corner that is actually filled is reported', () => {
  const r = room();
  const runs = fill(r, { S: [cab('s1', 0), cab('s2', 24)], E: [cab('e1', 0)], N: [cab('n1', 0)], W: [cab('w1', r[3].lengthIn - 24)] });
  assert.deepEqual(pairs(planConflicts(runs)), ['s1/w1']);
});
test('filling all four corners reports four conflicts, each 24 in deep', () => {
  const r = room();
  const runs = fill(r, {
    S: [cab('s1', 0), cab('s2', r[0].lengthIn - 24)],
    E: [cab('e1', 0), cab('e2', r[1].lengthIn - 24)],
    N: [cab('n1', 0), cab('n2', r[2].lengthIn - 24)],
    W: [cab('w1', 0), cab('w2', r[3].lengthIn - 24)],
  });
  const cs = planConflicts(runs);
  assert.equal(cs.length, 4);
  cs.forEach((c) => assert.ok(Math.abs(c.penetrationIn - 24) < 1e-6));
});
test('leaving room for the other run at each corner clears the conflicts', () => {
  const r = room();
  const runs = fill(r, {
    S: [cab('s1', 0), cab('s2', r[0].lengthIn - 24)],
    E: [cab('e1', 24), cab('e2', r[1].lengthIn - 48)],
    N: [cab('n1', 24), cab('n2', r[2].lengthIn - 48)],
    W: [cab('w1', 24), cab('w2', r[3].lengthIn - 48)],
  });
  assert.deepEqual(planConflicts(runs), []);
});
test('cabinets that only touch are not conflicts', () => {
  const r = room();
  assert.deepEqual(planConflicts(fill(r, { S: [cab('s1', 0)], W: [cab('w1', r[3].lengthIn - 48)] })), []);
});
test('a tiny overlap is ignored, a real one is not', () => {
  const r = room();
  assert.deepEqual(planConflicts(fill(r, { S: [cab('s1', 0, { depth: 24.0005 })], W: [cab('w1', r[3].lengthIn - 48)] })), []);
  const [c] = planConflicts(fill(r, { S: [cab('s1', 0, { depth: 24.5 })], W: [cab('w1', r[3].lengthIn - 48)] }));
  assert.ok(Math.abs(c.penetrationIn - 0.5) < 1e-6);
});
test('wall cabinets above base cabinets are fine; same height is not', () => {
  const r = room(),
    w = r[3].lengthIn - 24;
  assert.deepEqual(planConflicts(fill(r, { S: [cab('s1', 0, { bottom: 54, top: 84, depth: 12 })], W: [cab('w1', w)] })), []);
  assert.equal(
    planConflicts(fill(r, { S: [cab('s1', 0, { bottom: 54, top: 84, depth: 12 })], W: [cab('w1', w, { bottom: 54, top: 84, depth: 12 })] })).length,
    1,
  );
});
test('facing runs in a narrow aisle collide, in a wide one they do not', () => {
  const mk = (gapFt) => {
    const a = { id: 'A', lengthIn: 120, link: { origin: { x: 0, y: 0 }, dir: { x: 1, y: 0 } }, items: [cab('a1', 0)] };
    const b = { id: 'B', lengthIn: 120, link: { origin: { x: 10, y: gapFt }, dir: { x: -1, y: 0 } }, items: [cab('b1', 96)] };
    return [a, b];
  };
  assert.equal(planConflicts(mk(3)).length, 1);
  assert.deepEqual(planConflicts(mk(4)), []);
  assert.deepEqual(planConflicts(mk(5)), []);
});
test('corners that are not 90 degrees are handled', () => {
  const s = Math.SQRT1_2;
  const a = { id: 'A', lengthIn: 120, link: { origin: { x: 0, y: 0 }, dir: { x: 1, y: 0 } }, items: [cab('a1', 96)] };
  const b = { id: 'B', lengthIn: 120, link: { origin: { x: 10, y: 0 }, dir: { x: s, y: s } }, items: [cab('b1', 0)] };
  assert.equal(planConflicts([a, b]).length, 1);
  assert.deepEqual(planConflicts([a, { ...b, items: [cab('b1', 30)] }]), []);
});
test('runs on the same wall line do not conflict with each other', () => {
  const a = { id: 'A', lengthIn: 48, link: { origin: { x: 0, y: 0 }, dir: { x: 1, y: 0 } }, items: [cab('a1', 24)] };
  const b = { id: 'B', lengthIn: 48, link: { origin: { x: 4, y: 0 }, dir: { x: 1, y: 0 } }, items: [cab('b1', 0)] };
  assert.deepEqual(planConflicts([a, b]), []);
});
test('matches an independent axis-aligned check on 300 random layouts', () => {
  let seed = 12345;
  const rnd = (n) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % n;
  };
  const rect = (r, it) => {
    const { origin: o, dir: d } = r.link,
      ox = o.x * 12,
      oy = o.y * 12,
      nx = -d.y,
      ny = d.x;
    const xs = [0, it.depth].flatMap((w) => [it.u, it.u + it.width].map((u) => ox + d.x * u + nx * w));
    const ys = [0, it.depth].flatMap((w) => [it.u, it.u + it.width].map((u) => oy + d.y * u + ny * w));
    return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  };
  for (let n = 0; n < 300; n++) {
    const base = room();
    const spec = {};
    for (const r of base) {
      spec[r.id] = [];
      for (const [id, off] of [
        ['x', 0],
        ['y', 1],
      ]) {
        const w = [12, 18, 24, 30][rnd(4)],
          u = rnd(Math.floor((r.lengthIn - w) / 3) + 1) * 3;
        if (spec[r.id].every((o) => u >= o.u + o.width || u + w <= o.u))
          spec[r.id].push({ id: `${r.id}${id}${off}`, sku: 'B', u, width: w, depth: [12, 24][rnd(2)], bottom: 0, top: 34.5 });
      }
    }
    const runs = fill(base, spec);
    const expected = [];
    for (let i = 0; i < 4; i++)
      for (let j = i + 1; j < 4; j++)
        for (const a of runs[i].items)
          for (const b of runs[j].items) {
            const [a0, a1, a2, a3] = rect(runs[i], a),
              [b0, b1, b2, b3] = rect(runs[j], b);
            if (a0 < b1 - 1e-6 && b0 < a1 - 1e-6 && a2 < b3 - 1e-6 && b2 < a3 - 1e-6) expected.push(`${a.id}/${b.id}`);
          }
    assert.deepEqual(pairs(planConflicts(runs)), expected.sort(), `layout ${n}`);
  }
});
test('bad runs and items are rejected', () => {
  assert.throws(() => planConflicts([{ id: 'R', items: [] }]), /no plan link/);
  assert.throws(() => planConflicts([{ id: 'R', link: { origin: { x: 0, y: 0 }, dir: { x: 2, y: 0 } }, items: [] }]), /unit vector/);
  assert.throws(() => planConflicts([{ ...room()[0], items: [cab('c', NaN)] }]), /invalid size/);
  assert.throws(() => planConflicts([{ ...room()[0], items: [cab('c', 0, { width: 0 })] }]), /invalid size/);
});
test('the message names both cabinets, both runs and the depth', () => {
  const r = room();
  const [c] = planConflicts(fill(r, { S: [cab('s1', 0)], W: [cab('w1', r[3].lengthIn - 24)] }));
  assert.equal(describeConflict(c), 'cabinet s1 (B24) in S overlaps cabinet w1 (B24) in W by 24.00 in');
});
