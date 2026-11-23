// The iPad copy: two-finger gestures on the plan, and the offline copy written by the web build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pinchStep } from '../src/core/pinch.js';
import { serviceWorker } from '../tools/build-web.mjs';

test('pinch: fingers twice as far apart zoom in 2x about where they meet; moving both pans', () => {
  const st = pinchStep({ a: { x: 100, y: 100 }, b: { x: 200, y: 100 } }, { a: { x: 50, y: 100 }, b: { x: 250, y: 100 } });
  assert.equal(st.factor, 2);
  assert.deepEqual(st.at, { x: 150, y: 100 });
  assert.equal(st.dx, 0);
  const pan = pinchStep({ a: { x: 100, y: 100 }, b: { x: 200, y: 100 } }, { a: { x: 130, y: 80 }, b: { x: 230, y: 80 } });
  assert.equal(pan.factor, 1);
  assert.deepEqual([pan.dx, pan.dy], [30, -20]);
  // fingers almost together: no zoom, only a pan
  assert.equal(pinchStep({ a: { x: 0, y: 0 }, b: { x: 2, y: 0 } }, { a: { x: 0, y: 0 }, b: { x: 50, y: 0 } }).factor, 1);
});

test('the offline copy lists the files and is named for the build', () => {
  const sw = serviceWorker('abc123', ['./', './main.js', '../src/core/pinch.js']);
  assert.match(sw, /const CACHE = 'design-abc123';/);
  assert.match(sw, /"\.\.\/src\/core\/pinch\.js"/);
  assert.match(sw, /skipWaiting/);
});

test('the app page is installable: a manifest, a Home Screen icon and the iPad full-screen tags', () => {
  const html = readFileSync(new URL('../app/index.html', import.meta.url), 'utf8'),
    man = JSON.parse(readFileSync(new URL('../app/manifest.webmanifest', import.meta.url), 'utf8'));
  assert.match(html, /<link rel="manifest" href="manifest.webmanifest"/);
  assert.match(html, /<link rel="apple-touch-icon" href="icons\/icon-180.png"/);
  assert.match(html, /apple-mobile-web-app-capable/);
  assert.equal(man.display, 'standalone');
  assert.ok(man.icons.some((i) => i.sizes === '512x512'));
});
