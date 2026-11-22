// The client viewer: one HTML file with the model in metres (y up) and the viewer scripts carried inside it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { viewerModel, clientViewerHtml } from '../src/export/clientViewer.js';

const tri = { name: 'Wall </script> 1', mesh: { positions: [0, 0, 0, 100, 0, 0, 0, 100, 50], indices: [0, 1, 2] }, color: [1, 0, 0, 1] };

test('the model is turned into metres with y up', () => {
  const [m] = viewerModel([tri, { name: 'empty', mesh: { positions: [], indices: [] } }]);
  // 100 in = 2.54 m; plan y becomes -z, height becomes y
  assert.deepEqual(m.p, [0, 0, 0, 2.54, 0, 0, 0, 1.27, -2.54]);
  assert.deepEqual(m.i, [0, 1, 2]);
});

test('the HTML carries the scripts and the model, and a name cannot break out of the data block', () => {
  const html = clientViewerHtml({ name: 'Smith <kitchen>', nodes: [tri], threeSrc: 'export const X = 1;', orbitSrc: 'export class OrbitControls {}' });
  assert.match(html, /<title>Smith &lt;kitchen&gt; - 3D view<\/title>/);
  assert.match(html, /"three":"data:text\/javascript;base64,/);
  const data = html.match(/<script id="model" type="application\/json">([\s\S]*?)<\/script>/)[1];
  assert.equal(JSON.parse(data).model[0].name, 'Wall </script> 1');
  assert.throws(() => clientViewerHtml({ nodes: [], threeSrc: '', orbitSrc: '' }), /nothing to show/);
});

test('the real Three.js build needs nothing else (it imports no other file)', () => {
  const src = readFileSync(new URL('../node_modules/three/build/three.module.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src.slice(0, 5000), /^import .* from /m);
});

test('the job-site version adds the sheets and the comments in tabs', () => {
  const html = clientViewerHtml({
    nodes: [tri],
    threeSrc: '',
    orbitSrc: '',
    sheets: [{ title: 'Floor plan', html: '<section class="sheet">plan</section>' }],
    sheetCss: '.sheet { width: 11in }',
    comments: [{ number: 1, text: 'Check <this> beam', author: 'Site', date: '2026-11-22', status: 'open', replies: [{ text: 'Done', author: 'AB' }] }],
  });
  assert.match(html, /data-tab="sheets">Sheets \(1\)/);
  assert.match(html, /data-tab="comments">Comments \(1 open\)/);
  assert.match(html, /<option value="0">1\. Floor plan<\/option>/);
  assert.match(html, /Check &lt;this&gt; beam/);
  assert.match(html, /\.sheet \{ width: 11in \}/);
  // the plain client version has no tabs
  assert.doesNotMatch(clientViewerHtml({ nodes: [tri], threeSrc: '', orbitSrc: '' }), /id="tabs"/);
});
