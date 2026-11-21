// USGS aerial under the site plan: the request and where the image goes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { aerialRequest, planToTrue, USGS_IMAGERY } from '../src/site/aerial.js';
import { imageToPlan, normalizeReference } from '../src/core/references.js';

test('a 200 x 100 ft area: square pixels, the image centred on it, bbox in Web Mercator about the site', () => {
  const r = aerialRequest({ lat: 40, lon: -105, x0: -100, y0: -50, x1: 100, y1: 50, maxPx: 1000 });
  assert.equal(r.widthPx, 1000);
  assert.equal(r.heightPx, 500);
  assert.equal(r.feetPerPixel, 0.2);
  assert.deepEqual([r.cx, r.cy, r.rotation], [0, 0, -0]);
  assert.ok(r.url.startsWith(USGS_IMAGERY + '?bbox='));
  const [xmin, ymin, xmax, ymax] = new URL(r.url).searchParams.get('bbox').split(',').map(Number);
  // 200 ft = 60.96 m on the ground; Web Mercator stretches it by 1 / cos(40 deg)
  assert.ok(Math.abs(xmax - xmin - 60.96 / Math.cos((40 * Math.PI) / 180)) < 0.05);
  assert.ok(Math.abs((xmin + xmax) / 2 - (6378137 * -105 * Math.PI) / 180) < 0.05, 'centred on the plan origin');
  assert.ok(Math.abs(ymax - ymin - (xmax - xmin) / 2) < 0.05);
});

test('placed as a photo, the image corners land on the plan rectangle; with true north turned, the image turns too', () => {
  const r = aerialRequest({ lat: 40, lon: -105, x0: 0, y0: 0, x1: 120, y1: 80, maxPx: 600 });
  const ref = normalizeReference({
    id: 'a',
    name: 'aerial',
    dataUrl: 'data:image/jpeg;base64,AA',
    widthPx: r.widthPx,
    heightPx: r.heightPx,
    cx: r.cx,
    cy: r.cy,
    feetPerPixel: r.feetPerPixel,
    rotation: r.rotation,
  });
  const tl = imageToPlan(ref, { x: 0, y: 0 }),
    br = imageToPlan(ref, { x: r.widthPx, y: r.heightPx });
  assert.ok(Math.abs(tl.x) < 1e-6 && Math.abs(tl.y - 80) < 1e-6 && Math.abs(br.x - 120) < 1e-6 && Math.abs(br.y) < 1e-6);
  // true north 90 degrees: plan up is true west; the image (north up) turns so its top points plan right
  const t = aerialRequest({ lat: 40, lon: -105, north: 90, x0: -50, y0: -50, x1: 50, y1: 50 });
  const tr = normalizeReference({
    id: 'b',
    name: 'a',
    dataUrl: 'data:image/jpeg;base64,AA',
    widthPx: t.widthPx,
    heightPx: t.heightPx,
    cx: 0,
    cy: 0,
    feetPerPixel: t.feetPerPixel,
    rotation: t.rotation,
  });
  const top = imageToPlan(tr, { x: t.widthPx / 2, y: 0 });
  assert.ok(top.x > 49 && Math.abs(top.y) < 1e-6, JSON.stringify(top));
  const v = planToTrue(0, 1, 90);
  assert.ok(Math.abs(v.e + 1) < 1e-9 && Math.abs(v.n) < 1e-9);
  assert.throws(() => aerialRequest({ lat: 99, lon: 0, x0: 0, y0: 0, x1: 1, y1: 1 }), /Set the site location/);
});
