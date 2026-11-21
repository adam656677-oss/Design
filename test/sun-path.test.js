// Sun path diagram: solstice and equinox arcs at a latitude, turned with true north.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sunPath, planDirection } from '../src/site/sunPath.js';
import { sunPosition } from '../src/core/sun.js';

test('at 40 degrees north the summer arc is higher than the equinox arc, which is higher than the winter one; noon is due south', () => {
  const p = sunPath({ lat: 40 });
  const noon = (d) => d.points.find((q) => q.hour === 12);
  const [jun, eq, dec] = p.days;
  assert.ok(noon(jun).elevation > noon(eq).elevation && noon(eq).elevation > noon(dec).elevation);
  assert.ok(Math.abs(noon(eq).elevation - 50) < 2, 'equinox noon is about 90 - latitude');
  assert.ok(Math.abs(noon(eq).x) < 0.02 && noon(eq).y < 0, 'due south is plan -y');
  assert.ok(jun.points.length > dec.points.length, 'longer days in June');
  assert.equal(sunPosition({ latitude: 40, month: 6, day: 21, hour: 12 }).up, true);
});

test('true north turned on the plan turns the whole diagram', () => {
  const a = sunPath({ lat: 40, north: 0 }),
    b = sunPath({ lat: 40, north: 90 });
  const n0 = a.days[1].points.find((q) => q.hour === 12),
    n1 = b.days[1].points.find((q) => q.hour === 12);
  // with north pointing plan right (+x), south points plan left (-x)
  assert.ok(n1.x < 0 && Math.abs(n1.y) < 0.02 && Math.abs(Math.hypot(n1.x, n1.y) - Math.hypot(n0.x, n0.y)) < 1e-3);
  assert.deepEqual(b.north, planDirection(0, 90));
  assert.ok(Math.abs(b.north.x - 1) < 1e-9);
});
