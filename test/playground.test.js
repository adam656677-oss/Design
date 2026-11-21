// Playground engine: use zones, spacing, no-overlap zones and surfacing, with the numbers from the CPSC Public Playground Safety Handbook.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  planPlay,
  planSurfacing,
  playgroundChecks,
  protectedHeight,
  surfacingAround,
  polygonGap,
  normalizePlay,
  PLAY_TEMPLATES,
  PLAY_KINDS,
} from '../src/playground/playground.js';

const close = (a, b, e = 1e-3) => Math.abs(a - b) < e;
const xs = (poly) => poly.map((q) => q.x),
  ys = (poly) => poly.map((q) => q.y);

test('every template plans with a footprint, a 6 ft use zone and parts', () => {
  for (const t of Object.keys(PLAY_TEMPLATES)) {
    const P = planPlay({ template: t, x: 0, y: 0 });
    assert.ok(P.ok, `${t}: ${P.problems}`);
    assert.ok(P.parts.length >= 1);
    if (PLAY_KINDS[P.piece.kind].zone === 'none') continue; // site furnishings have no use zone
    const z = P.zones.find((q) => q.kind === 'stationary');
    assert.ok(close(Math.min(...xs(z.poly)), -6) && close(Math.max(...xs(z.poly)), P.piece.w + 6), `${t}: 6 ft each side`);
    assert.ok(P.parts.length >= 1);
  }
});

test('slide exit zone: 6 ft for a slide up to 6 ft high, as long as the slide is high above that, never more than 8 ft', () => {
  const len = (deck) => planPlay({ template: 'slide', deck }).zones.find((z) => z.kind === 'slideExit').length;
  assert.equal(len(4), 6);
  assert.equal(len(6), 6);
  assert.equal(len(7), 7);
  assert.equal(len(10), 8);
  const z = planPlay({ template: 'slide', deck: 7 }).zones.find((q) => q.kind === 'slideExit');
  assert.ok(close(Math.min(...ys(z.poly)), -7) && z.noOverlap);
});

test('swing zone reaches twice the pivot height front and back of the beam; tire swing 6 ft plus the chain all round', () => {
  const S = planPlay({ template: 'swing2', deck: 8, d: 8 });
  const z = S.zones.find((q) => q.kind === 'swingPath');
  assert.ok(close(Math.min(...ys(z.poly)), 4 - 16) && close(Math.max(...ys(z.poly)), 4 + 16) && z.noOverlap);
  const T = planPlay({ template: 'tireSwing', chain: 5 });
  assert.equal(T.zones.find((q) => q.kind === 'tire').length, 11);
  assert.equal(planPlay({ template: 'tireSwing', chain: 8, deck: 8 }).ok, false, 'chains longer than the pivot allows');
});

test('rotation turns the footprint and zones about the corner', () => {
  const P = planPlay({ template: 'slide', x: 10, y: 10, rotation: 90 });
  // 90 degrees: local x runs +y, local y runs -x; the exit (local y < 0) now points +x
  const z = P.zones.find((q) => q.kind === 'slideExit');
  assert.ok(Math.max(...xs(z.poly)) > 10 + 5);
});

test('spacing: low pieces may share zones 6 ft apart; a high piece needs 9 ft', () => {
  const a = planPlay({ id: 'a', template: 'spinner', x: 0, y: 0 }); // 2 ft surface
  const b = (x, t = 'springRider') => planPlay({ id: 'b', template: t, x, y: 0 });
  assert.equal(playgroundChecks({ play: [a, b(6 + 6)] }).problems.filter((t) => /apart/.test(t)).length, 0, 'two low pieces 6 ft apart');
  assert.match(playgroundChecks({ play: [a, b(6 + 4)] }).problems.join(), /at least 6 ft apart/);
  const hi = planPlay({ id: 'c', template: 'climber', x: 0, y: 0 }); // 6 ft
  const gap8 = planPlay({ id: 'd', template: 'springRider', x: 10 + 8, y: 0 });
  assert.match(playgroundChecks({ play: [hi, gap8] }).problems.join(), /at least 9 ft apart/);
  const gap9 = planPlay({ id: 'd', template: 'springRider', x: 10 + 9, y: 0 });
  assert.equal(playgroundChecks({ play: [hi, gap9] }).problems.filter((t) => /apart/.test(t)).length, 0);
  assert.ok(close(polygonGap(hi.footprint, gap9.footprint), 9));
});

test('nothing may stand in a slide exit or a swing path; overlapping pieces are flagged', () => {
  const slide = planPlay({ id: 's', template: 'slide', x: 0, y: 20 }); // exit zone from y=20 down to y=14
  const rider = planPlay({ id: 'r', template: 'springRider', x: 0.5, y: 2 }); // its zone reaches y = 12... move closer
  const near = planPlay({ id: 'n', template: 'springRider', x: 0.5, y: 9 });
  assert.match(playgroundChecks({ play: [slide, near] }).problems.join(), /slide exit zone/);
  assert.equal(playgroundChecks({ play: [slide, rider] }).problems.filter((t) => /slide exit/.test(t)).length, 0);
  const sw = planPlay({ id: 'w', template: 'swing2', x: 0, y: 0 });
  const inPath = planPlay({ id: 'p', template: 'spinner', x: 3, y: 22 });
  assert.match(playgroundChecks({ play: [sw, inPath] }).problems.join(), /in front of and behind the swings/);
  const on = planPlay({ id: 'o', template: 'spinner', x: 1, y: 1 });
  assert.match(playgroundChecks({ play: [sw, on] }).problems.join(), /overlap/);
});

test('surfacing: handbook depths, rated surfaces, coverage and fall height', () => {
  assert.equal(protectedHeight({ material: 'woodChips', depth: 9 }).height, 10);
  assert.equal(protectedHeight({ material: 'sand', depth: 12 }).height, 4);
  assert.equal(protectedHeight({ material: 'woodMulch', depth: 6 }).height, 0);
  assert.equal(protectedHeight({ material: 'rubberMulch', depth: 6 }).height, 10);
  assert.equal(protectedHeight({ material: 'pouredRubber', rated: 8 }).height, 8);
  assert.equal(planSurfacing({ material: 'pouredRubber' }).ok, false, 'a rated surface needs its rating');

  const climber = planPlay({ id: 'c', template: 'climber', x: 10, y: 10 }); // fall height 6
  const box = surfacingAround([climber]);
  assert.deepEqual(box[0], { x: 4, y: 4 });
  const sand = planSurfacing({ id: 's', material: 'sand', depth: 9, points: box });
  assert.equal(sand.area, 22 * 22);
  assert.ok(sand.cubicYards > 0);
  assert.match(playgroundChecks({ play: [climber], surfacing: [sand] }).problems.join(), /protects to 4 ft but the fall height is 6 ft/);
  const chips = planSurfacing({ id: 's', material: 'woodChips', depth: 9, points: box });
  assert.equal(playgroundChecks({ play: [climber], surfacing: [chips] }).problems.length, 0);
  const small = planSurfacing({
    id: 's',
    material: 'woodChips',
    depth: 9,
    points: [
      { x: 10, y: 10 },
      { x: 20, y: 10 },
      { x: 20, y: 20 },
      { x: 10, y: 20 },
    ],
  });
  assert.match(playgroundChecks({ play: [climber], surfacing: [small] }).problems.join(), /no protective surfacing/);
  assert.match(playgroundChecks({ play: [climber] }).problems.join(), /no protective surfacing/);
});

test('normalize keeps a typed product and falls back to the template', () => {
  const p = normalizePlay({ template: 'slide', model: 'XYZ-123', maker: 'Maker', w: 'bad', age: '9-99' });
  assert.equal(p.w, 3);
  assert.equal(p.age, '5-12');
  assert.equal(p.model, 'XYZ-123');
});

test('site furnishings have no use zone of their own and must stay out of the equipment use zones', () => {
  const climber = planPlay({ id: 'c', template: 'climber', x: 0, y: 0 });
  const bench = planPlay({ id: 'b', template: 'bench', x: 12, y: 2 }); // 2 ft from the climber: inside its 6 ft zone
  assert.equal(bench.zones.length, 0);
  assert.match(playgroundChecks({ play: [climber, bench] }).problems.join(), /Bench, 6 ft stands in the use zone of Dome climber/);
  const far = planPlay({ id: 'b', template: 'bench', x: 17, y: 2 });
  const probs = playgroundChecks({ play: [climber, far] }).problems;
  assert.equal(probs.filter((t) => /use zone of|Bench.*surfacing/.test(t)).length, 0, 'outside the zone, and no surfacing needed');
  for (const t of ['picnicTable', 'shade', 'sign', 'trash', 'bikeRack']) assert.ok(planPlay({ template: t }).parts.length);
});

test('surfacing border: perimeter in linear feet and its cost; loose fill without one gets a note', () => {
  const pts = [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 10 },
    { x: 0, y: 10 },
  ];
  const bare = planSurfacing({ material: 'woodChips', points: pts });
  assert.equal(bare.edgingFeet, 0);
  assert.match(bare.notes.join(), /needs a border/);
  const edged = planSurfacing({ material: 'woodChips', points: pts, edging: 'timber', edgingPerFt: 4, pricePerSqFt: 2 });
  assert.equal(edged.perimeter, 60);
  assert.equal(edged.edgingFeet, 60);
  assert.equal(edged.edgingCost, 240);
  assert.equal(edged.cost, 200 * 2 + 240);
});

test("a maker's 3D model and top view replace the generic shape and stretch with the piece", async () => {
  const { fitModel } = await import('../src/core/modelImport.js');
  const { buildArchNodes } = await import('../src/arch/archMesh.js');
  const model3d = fitModel({ positions: [0, 0, 0, 4, 0, 0, 4, 2, 0, 0, 0, 3], indices: [0, 1, 2, 0, 2, 3] }, { unit: 'ft', up: 'z' });
  const P = planPlay({
    id: 'm',
    template: 'climber',
    model: 'XY-1',
    model3d,
    topView: { lines: [[0, 0, 2, 0]], w: 2, d: 1 },
    w: 8,
    d: 4,
    height: 6,
    x: 10,
    y: 0,
  });
  assert.equal(P.piece.model, 'XY-1', 'the model number is kept apart from the 3D model');
  assert.equal(P.parts.length, 0, 'no generic boxes');
  assert.deepEqual(
    P.topLines[0],
    [
      { x: 10, y: 0 },
      { x: 18, y: 0 },
    ],
    'the top view stretched to the 8 ft width',
  );
  const nodes = buildArchNodes({ play: [P], surfacing: [] });
  const n = nodes.find((x) => x.extras?.kind === 'play');
  const xs = n.mesh.positions.filter((_, i) => i % 3 === 0);
  assert.equal(Math.max(...xs) - Math.min(...xs), 8 * 12, 'the model stretched to 8 ft in 3D (inches)');
  assert.equal(normalizePlay({ model3d: { positions: [0, 0], indices: [0], w: 1, d: 1, h: 1 } }).model3d, null, 'a broken model is dropped');
});
