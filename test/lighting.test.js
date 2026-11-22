import test from 'node:test';
import assert from 'node:assert/strict';
import { planLight, lightingSystem, cableRoute, voltageDrop } from '../src/landscape/lighting.js';

test('voltage drop for a load at the end of a run', () => {
  // 60 W = 5 A; 100 ft of 12/2: 2 x 100 x 5 x 1.588 / 1000 = 1.59 V
  assert.equal(voltageDrop(60, 100, '12'), 1.59);
  assert.ok(voltageDrop(60, 100, '10') < 1.59);
});

test('the cable goes from the transformer to the nearest fixture, then on', () => {
  const r = cableRoute({ x: 0, y: 0 }, [
    { x: 30, y: 0 },
    { x: 10, y: 0 },
    { x: 20, y: 0 },
  ]);
  assert.deepEqual(
    r.points.map((p) => p.x),
    [0, 10, 20, 30],
  );
  assert.equal(r.length, 33);
});

test('a system: circuits, load, tap, energy', () => {
  const lights = [
    planLight({ id: 't', type: 'transformer', x: 0, y: 0, rating: 150, hours: 6 }),
    ...[10, 20, 30, 40].map((x) => planLight({ type: 'path', x, y: 0, circuit: 1 })),
    planLight({ type: 'up', x: 0, y: 20, circuit: 2 }),
  ];
  const s = lightingSystem(lights);
  assert.equal(s.problems.length, 0, s.problems.join(' | '));
  const t = s.transformers[0];
  assert.equal(t.circuits.length, 2);
  assert.equal(t.circuits[0].watts, 12);
  assert.equal(t.circuits[0].length, 44);
  assert.equal(t.circuits[0].tap, 12);
  assert.equal(t.load, 17);
  // 17 W x 6 h x 365 = 37.23 kWh
  assert.equal(t.kwhYear, 37.23);
  assert.equal(s.counts.path, 4);
  assert.match(s.notes.join(' '), /GFCI/);
});

test('problems: no transformer, an overloaded transformer, a long run, a heavy circuit', () => {
  assert.match(lightingSystem([planLight({ type: 'path' })]).problems.join(' '), /Add a transformer/);
  const many = [planLight({ id: 't', type: 'transformer', rating: 75 }), ...Array.from({ length: 10 }, (_, i) => planLight({ type: 'wash', x: i, y: 1 }))];
  assert.match(lightingSystem(many).problems.join(' '), /more than 80 % of its 75 VA/);
  const far = [
    planLight({ id: 't', type: 'transformer', rating: 600 }),
    ...Array.from({ length: 10 }, (_, i) => planLight({ type: 'wash', watts: 15, x: 200 + i, y: 0 })),
  ];
  const s = lightingSystem(far);
  assert.match(s.problems.join(' '), /even the 15 V tap/);
  const load = [
    planLight({ id: 't', type: 'transformer', rating: 600 }),
    ...Array.from({ length: 10 }, (_, i) => planLight({ type: 'wash', watts: 25, x: 5 + i, y: 0 })),
  ];
  assert.match(lightingSystem(load).problems.join(' '), /250 W on 12\/2 cable, more than about 192 W/);
  // the same on 8/2 cable needs a high tap but works
  const heavy = lightingSystem([planLight({ id: 't', type: 'transformer', rating: 600, circuits: { 1: { gauge: 8 } } }), ...far.slice(1)]);
  assert.ok(!heavy.problems.some((p) => /even the 15 V tap/.test(p)));
});
