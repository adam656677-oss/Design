import test from 'node:test';
import assert from 'node:assert/strict';
import { traceWalls, findOpenings } from '../src/core/planTrace.js';

// a 400 x 300 px room with 8 px walls: a door in the bottom wall (gap 190..240 with a swing arc), a window in the right wall (gap 120..180
// with three thin lines across it), an empty gap in the top wall (300..340), and a partition from the top wall (a T, not an opening)
function plan({ leaf = false } = {}) {
  const w = 520,
    h = 400,
    gray = new Uint8Array(w * h).fill(245);
  const rect = (x0, y0, x1, y1, v = 20) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) gray[y * w + x] = v;
  };
  rect(50, 50, 300, 58);
  rect(340, 50, 450, 58); // top wall with an empty gap
  rect(50, 342, 190, 350);
  rect(240, 342, 450, 350); // bottom wall with the door gap
  rect(50, 50, 58, 350); // left wall
  rect(442, 50, 450, 120);
  rect(442, 180, 450, 350); // right wall with the window gap
  for (const x of [443, 446, 449]) rect(x, 120, x + 1, 180); // the window's thin lines
  rect(150, 58, 154, 200); // a partition (a T)
  // the door swing: a quarter circle of radius 50 from the jamb at x = 190, into the room (up)
  for (let k = 0; k <= 400; k++) {
    const t = ((k / 400) * Math.PI) / 2,
      x = Math.round(190 + 50 * Math.cos(t)),
      y = Math.round(342 - 50 * Math.sin(t));
    gray[y * w + x] = 20;
  }
  if (leaf) rect(190, 292, 192, 342); // the open leaf as a line up from the jamb
  return { width: w, height: h, gray };
}

test('openings: a gap with a swing arc is a door, thin lines across a gap a window, an empty gap a door; the walls join across them', () => {
  const img = plan(),
    tr = traceWalls(img),
    r = findOpenings(tr.segments, { ...img, threshold: tr.threshold }, { minGap: 20, maxGap: 120 });
  assert.equal(r.openings.length, 3, JSON.stringify(r.openings));
  const door = r.openings.find((o) => o.axis === 'h' && o.c > 300),
    win = r.openings.find((o) => o.axis === 'v'),
    gap = r.openings.find((o) => o.axis === 'h' && o.c < 100);
  assert.equal(door.kind, 'door');
  assert.ok(door.swing);
  assert.ok(Math.abs(door.a0 - 190) <= 3 && Math.abs(door.a1 - 240) <= 3, `${door.a0}..${door.a1}`);
  assert.equal(win.kind, 'window');
  assert.ok(Math.abs(win.width - 60) <= 4, String(win.width));
  assert.equal(gap.kind, 'door');
  assert.equal(gap.swing, false);
  // the bottom, top and right walls are each one wall again; the partition stays
  const hs = r.segments.filter((s) => s.axis === 'h'),
    vs = r.segments.filter((s) => s.axis === 'v');
  assert.equal(hs.length, 2);
  assert.equal(vs.length, 3);
  // the partition's T on the top wall is not an opening
  assert.ok(!r.openings.some((o) => o.axis === 'h' && o.c < 100 && o.a0 < 160 && o.a1 > 140));
});

test('openings: a door leaf drawn as a line from the jamb is a door, not a wall', () => {
  const img = plan({ leaf: true }),
    tr = traceWalls({ ...img, minLength: 30 });
  // the leaf is long enough to be traced as a short wall
  assert.ok(tr.segments.some((s) => s.axis === 'v' && Math.abs(s.x0 - 191) <= 3));
  const r = findOpenings(tr.segments, { ...img, threshold: tr.threshold }, { minGap: 20, maxGap: 120 });
  const door = r.openings.find((o) => o.axis === 'h' && o.c > 300);
  assert.equal(door?.kind, 'door');
  assert.ok(!r.segments.some((s) => s.axis === 'v' && Math.abs(s.x0 - 191) <= 3), 'the leaf is dropped');
});

test('openings: gaps outside the size range are left alone', () => {
  const img = plan(),
    tr = traceWalls(img),
    r = findOpenings(tr.segments, { ...img, threshold: tr.threshold }, { minGap: 70, maxGap: 120 });
  assert.equal(r.openings.length, 0);
  assert.equal(r.segments.length, tr.segments.length);
});
