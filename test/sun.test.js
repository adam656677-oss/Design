// Sun position: checked against the textbook cases (noon at the solstices and equinoxes, symmetry about noon, below the horizon at night, the southern hemisphere).
import test from 'node:test';
import assert from 'node:assert/strict';
import { sunPosition, dayOfYear } from '../src/core/sun.js';
const near = (a, b, tol = 0.3) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('at solar noon the elevation is 90 minus the latitude plus the declination, due south in the north', () => {
  near(sunPosition({ latitude: 40, month: 6, day: 21, hour: 12 }).elevation, 73.45);
  near(sunPosition({ latitude: 40, month: 12, day: 21, hour: 12 }).elevation, 26.55);
  near(sunPosition({ latitude: 40, month: 3, day: 21, hour: 12 }).elevation, 50, 0.7);
  assert.equal(sunPosition({ latitude: 40, month: 9, day: 21, hour: 12 }).azimuth, 180);
  near(sunPosition({ latitude: 0, month: 3, day: 21, hour: 12 }).elevation, 90, 1);
});
test('the morning sun is in the east and the afternoon sun in the west, mirrored about noon', () => {
  const am = sunPosition({ latitude: 40, month: 3, day: 21, hour: 9 }),
    pm = sunPosition({ latitude: 40, month: 3, day: 21, hour: 15 });
  assert.ok(am.azimuth > 90 && am.azimuth < 180 && pm.azimuth > 180 && pm.azimuth < 270);
  near(am.elevation, pm.elevation, 1e-6);
  near(am.azimuth + pm.azimuth, 360, 1e-6);
  near(sunPosition({ latitude: 40, month: 3, day: 21, hour: 6 }).azimuth, 90, 6);
});
test('night is below the horizon, the southern hemisphere has its noon sun in the north, the poles have a polar day or night', () => {
  const night = sunPosition({ latitude: 40, month: 6, day: 21, hour: 0 });
  assert.equal(night.up, false);
  assert.ok(night.elevation < 0);
  const south = sunPosition({ latitude: -35, month: 12, day: 21, hour: 12 });
  assert.equal(south.azimuth, 0);
  near(south.elevation, 78.45);
  assert.equal(sunPosition({ latitude: 80, month: 12, day: 21, hour: 12 }).up, false);
  assert.equal(sunPosition({ latitude: 80, month: 6, day: 21, hour: 0 }).up, true);
});
test('the day of the year', () => {
  assert.equal(dayOfYear(1, 1), 1);
  assert.equal(dayOfYear(3, 1), 60);
  assert.equal(dayOfYear(12, 31), 365);
});
