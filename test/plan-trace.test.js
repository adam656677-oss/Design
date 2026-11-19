import test from 'node:test';
import assert from 'node:assert/strict';
import { traceWalls, otsuThreshold, grayFromRgba, segmentsToWalls } from '../src/core/planTrace.js';
import { imageToPlan, placeReference } from '../src/core/references.js';

// a synthetic floor plan: white page, a 400 x 300 px room with 8 px walls, a partition, a door gap in the bottom wall, a little noise
function plan({ noise = 0 } = {}) {
  const w = 520,
    h = 400,
    gray = new Uint8Array(w * h).fill(245);
  const rect = (x0, y0, x1, y1, v = 20) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) gray[y * w + x] = v;
  };
  rect(50, 50, 450, 58);
  rect(50, 342, 190, 350);
  rect(240, 342, 450, 350); // top and bottom walls (door gap 190..240)
  rect(50, 50, 58, 350);
  rect(442, 50, 450, 350); // left and right walls
  rect(250, 58, 254, 200); // a 4 px partition coming down from the top wall (a T)
  let s = 12345;
  const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < noise; i++) gray[Math.floor(rnd() * w * h)] = 30; // specks
  for (let i = 0; i < noise * 20; i++) gray[Math.floor(rnd() * w * h)] = 200 + Math.floor(rnd() * 40);
  return { width: w, height: h, gray };
}
const near = (a, b, tol = 3) => assert.ok(Math.abs(a - b) <= tol, `${a} is not near ${b}`);

test('Otsu separates dark ink from a light page', () => {
  const t = otsuThreshold(plan().gray);
  assert.ok(t >= 20 && t < 245);
});
test('the room outline: the four walls are found, thickness measured, the door gap leaves two bottom pieces', () => {
  const r = traceWalls(plan());
  const h = r.segments.filter((s) => s.axis === 'h'),
    v = r.segments.filter((s) => s.axis === 'v');
  assert.equal(h.length, 3, 'top wall and two bottom pieces');
  assert.equal(v.length, 3, 'left, right and the partition');
  const top = h.find((s) => s.y0 < 100);
  near(top.y0, 54);
  near(top.x0, 54);
  near(top.x1, 446);
  assert.equal(top.thickness, 8);
  const left = v.find((s) => s.x0 < 100);
  near(left.x0, 54);
  near(left.y0, 54);
  near(left.y1, 346);
  const bottoms = h.filter((s) => s.y0 > 300).sort((a, b) => a.x0 - b.x0);
  assert.equal(bottoms.length, 2);
  near(bottoms[0].x1, 190, 6);
  near(bottoms[1].x0, 240, 6);
});
test('the partition meets the top wall: its end is snapped onto the wall line', () => {
  const r = traceWalls(plan()),
    part = r.segments.find((s) => s.axis === 'v' && s.x0 > 200 && s.x0 < 300),
    top = r.segments.find((s) => s.axis === 'h' && s.y0 < 100);
  near(part.x0, 252, 2);
  near(part.y0, top.y0, 0.5);
  near(part.y1, 200, 6);
  assert.ok(part.thickness <= 5);
});
test('specks and light noise do not make walls', () => {
  const clean = traceWalls(plan()).segments.length,
    noisy = traceWalls(plan({ noise: 300 })).segments.length;
  assert.equal(noisy, clean);
});
test('short marks and thick filled blobs are ignored', () => {
  const p = plan();
  const rect = (x0, y0, x1, y1) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) p.gray[y * p.width + x] = 10;
  };
  rect(100, 120, 120, 124); // a 20 px dash
  rect(300, 150, 400, 300); // a big filled block
  const r = traceWalls(p);
  assert.equal(r.segments.length, 6);
});
test('from pixels to walls in feet through a photo placement: 400 px at 0.05 ft per pixel is 20 ft', () => {
  const p = plan(),
    r = traceWalls(p),
    ref = {
      ...placeReference({ id: 'a', name: 'p', dataUrl: 'data:image/png;base64,AA', widthPx: p.width, heightPx: p.height }),
      feetPerPixel: 0.05,
      cx: 0,
      cy: 0,
      rotation: 0,
    };
  const walls = segmentsToWalls(r.segments, (px) => imageToPlan(ref, px));
  const top = walls.find((w) => Math.abs(w.start.y - w.end.y) < 1e-6 && Math.abs(w.start.y - (200 - 54) * 0.05) < 0.2);
  assert.ok(top);
  near(Math.abs(top.end.x - top.start.x), 392 * 0.05, 0.3);
});
test('an RGBA picture converts to grey and traces the same', () => {
  const p = plan(),
    rgba = new Uint8Array(p.width * p.height * 4);
  p.gray.forEach((g, i) => {
    rgba[i * 4] = g;
    rgba[i * 4 + 1] = g;
    rgba[i * 4 + 2] = g;
    rgba[i * 4 + 3] = 255;
  });
  assert.equal(traceWalls({ width: p.width, height: p.height, gray: grayFromRgba(rgba, p.width, p.height) }).segments.length, 6);
});
test('a blank page has no walls', () => assert.equal(traceWalls({ width: 100, height: 100, gray: new Uint8Array(10000).fill(255) }).segments.length, 0));

import { splitAtJunctions } from '../src/core/planTrace.js';
test('walls are split where another wall ends on them, so rooms can be found', () => {
  const walls = [
    { start: { x: 0, y: 0 }, end: { x: 20, y: 0 } },
    { start: { x: 10, y: 0 }, end: { x: 10, y: 8 } },
    { start: { x: 20, y: 0 }, end: { x: 20, y: 8 } },
    { start: { x: 20, y: 8 }, end: { x: 0, y: 8 } },
    { start: { x: 0, y: 8 }, end: { x: 0, y: 0 } },
  ];
  const out = splitAtJunctions(walls);
  assert.equal(out.length, 7, 'the top and the bottom wall each became two, because the partition ends on both');
  const top = out.filter((w) => w.start.y === 0 && w.end.y === 0);
  assert.equal(top.length, 2);
  assert.ok(top.some((w) => w.end.x === 10) && top.some((w) => w.start.x === 10));
  assert.equal(splitAtJunctions([...walls, { start: { x: 20, y: 0 }, end: { x: 10, y: 0 } }]).length, 7, 'an overlapping duplicate piece is dropped');
});
