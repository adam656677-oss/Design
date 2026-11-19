// The static server's path rules must hold with Windows separators too (it broke on Windows once: a hard-coded "/" refused every file).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { servedPath } from '../serve.mjs';

test('posix: the app, sources, data and three.js are served, other things and the outside are not', () => {
  const root = '/srv/design';
  assert.equal(servedPath('/app/index.html', root), '/srv/design/app/index.html');
  assert.equal(servedPath('/src/cabinets/run.js', root), '/srv/design/src/cabinets/run.js');
  assert.equal(servedPath('/node_modules/three/build/three.module.js', root), '/srv/design/node_modules/three/build/three.module.js');
  for (const bad of ['/package.json', '/node_modules/electron/index.js', '/app/../package.json', '/../etc/passwd', '/', '/e2e/smoke.cjs'])
    assert.equal(servedPath(bad, root), null, bad);
});
test('windows: the same rules with backslash separators and a drive letter', () => {
  const root = 'C:\\Users\\me\\Design',
    w = path.win32;
  assert.equal(servedPath('/app/index.html', root, w), 'C:\\Users\\me\\Design\\app\\index.html');
  assert.equal(servedPath('/node_modules/three/build/three.module.js', root, w), 'C:\\Users\\me\\Design\\node_modules\\three\\build\\three.module.js');
  for (const bad of ['/package.json', '/app/../package.json', '/..\\secret.txt', '/../../Windows/win.ini', '/node_modules/electron/index.js'])
    assert.equal(servedPath(bad, root, w), null, bad);
});
