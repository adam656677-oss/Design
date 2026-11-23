// Walkthroughs and panoramas: the path's frames at a steady pace looking ahead, the panorama directions, and the path on the plan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { planView } from '../app/planView.js';
import { normalizeWalk, planWalk, walkFrames, equirectDir } from '../src/core/walkthrough.js';
const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('a walk is tidied and timed', () => {
  const w = normalizeWalk({ points: [{ x: 0, y: 0 }], eye: 'x', speed: 99 });
  assert.equal(w.points.length, 2);
  assert.equal(w.eye, 5.25);
  assert.equal(w.speed, 20);
  const p = planWalk({
    points: [
      { x: 0, y: 0 },
      { x: 12, y: 0 },
      { x: 12, y: 9 },
    ],
    speed: 3,
  });
  assert.equal(p.length, 21);
  assert.equal(p.seconds, 7);
  assert.match(
    planWalk({
      points: [
        { x: 0, y: 0 },
        { x: 0.2, y: 0 },
      ],
    }).problems[0],
    /shorter than 1 ft/,
  );
});

test('frames run the path at the pace, at eye height, looking ahead and round the corner', () => {
  const walk = {
    points: [
      { x: 0, y: 0 },
      { x: 12, y: 0 },
      { x: 12, y: 9 },
    ],
    speed: 3,
    eye: 5,
  };
  const f = walkFrames(walk, { fps: 10, lookAhead: 4 });
  // 7 s at 10 frames a second, plus the first
  assert.equal(f.length, 71);
  assert.deepEqual(f[0].pos, { x: 0, y: 0, z: 5 });
  assert.deepEqual(f[0].look, { x: 4, y: 0, z: 5 });
  close(f.at(-1).pos.x, 12);
  close(f.at(-1).pos.y, 9);
  // near the corner the view already looks up the second leg
  const corner = f[38]; // 11.4 ft along
  assert.ok(corner.look.x === 12 && corner.look.y > 3, JSON.stringify(corner));
  // past the end it carries on the way the last leg goes
  assert.ok(f.at(-1).look.y > 9);
});

test('panorama directions: the middle is north, the quarter is west, the top is up', () => {
  const mid = equirectDir(0.5, 0.5);
  close(mid.x, 0);
  close(mid.y, 1);
  close(mid.z, 0);
  const west = equirectDir(0.25, 0.5);
  close(west.x, -1);
  close(equirectDir(0.3, 0).z, 1);
});

test('the path is drawn on the plan with its name and time', () => {
  const app = createApp({ catalog });
  app.newRoom(14, 10);
  app.addArch('walks', {
    name: 'Front door to kitchen',
    points: [
      { x: 1, y: 1 },
      { x: 10, y: 1 },
    ],
  });
  assert.equal(app.view.arch.walks[0].seconds, 3);
  const svg = planView(app.view).svg;
  assert.match(svg, /class="walk-path"/);
  assert.match(svg, /Front door to kitchen \(3 s\)/);
});
