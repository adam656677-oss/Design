// USGS 3DEP elevations: grid, coordinates and the query loop (with a stand-in for the service).
import test from 'node:test';
import assert from 'node:assert/strict';
import { gridPoints, feetToLatLon, fetchElevations, EPQS } from '../src/site/usgs.js';

test('plan feet to latitude and longitude: north is +y, east is +x, longitude degrees shrink with latitude', () => {
  const o = { lat: 40, lon: -105 };
  const n = feetToLatLon(o, 0, 364000);
  assert.ok(Math.abs(n.lat - 41) < 1e-9 && n.lon === -105);
  const e = feetToLatLon(o, 1000, 0);
  assert.ok(e.lon > -105 && Math.abs((e.lon + 105) * 364000 * Math.cos((40 * Math.PI) / 180) - 1000) < 1e-6);
});

test('the grid covers the area and widens its spacing to stay under the limit', () => {
  const g = gridPoints({ lat: 40, lon: -105, x0: 0, y0: 0, x1: 100, y1: 60, spacing: 20 });
  assert.equal(g.points.length, 6 * 4);
  assert.deepEqual(g.points[0], { x: 0, y: 0, ...feetToLatLon({ lat: 40, lon: -105 }, 0, 0) });
  const big = gridPoints({ lat: 40, lon: -105, x0: 0, y0: 0, x1: 2000, y1: 2000, spacing: 10, max: 100 });
  assert.ok(big.points.length <= 100 && big.spacing > 10);
  assert.throws(() => gridPoints({ lat: 95, lon: 0, x0: 0, y0: 0, x1: 1, y1: 1 }), /latitude/);
});

test('elevations come back as survey points; no-data answers are left out; a failed request stops it', async () => {
  const g = gridPoints({ lat: 40, lon: -105, x0: 0, y0: 0, x1: 20, y1: 20, spacing: 10 });
  const seen = [];
  const fake = async (url) => {
    seen.push(url);
    const y = Number(new URL(url).searchParams.get('y'));
    const value = y > 40.00004 ? -1000000 : 5000 + (y - 40) * 1e5;
    return { ok: true, json: async () => ({ value }) };
  };
  let progress = 0;
  const r = await fetchElevations(g.points, { fetch: fake, concurrency: 3, onProgress: (d) => (progress = d) });
  assert.equal(seen.length, 9);
  assert.ok(seen[0].startsWith(EPQS + '?x=-105'));
  assert.equal(progress, 9);
  assert.equal(r.missing, 3, 'the top row is outside the data');
  assert.ok(r.points.every((p) => p.z >= 5000));
  await assert.rejects(fetchElevations(g.points, { fetch: async () => ({ ok: false, status: 503 }) }), /answered 503/);
});
