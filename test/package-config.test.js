// The desktop packaging settings in package.json point at files that exist, and the installer would carry everything the app loads.
import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const at = (p) => new URL(`../${p}`, import.meta.url);

test('main is the Electron shell and the shell files exist', () => {
  assert.equal(pkg.main, 'electron/main.cjs');
  for (const f of ['electron/main.cjs', 'electron/preload.cjs', 'serve.mjs', 'e2e/electron.cjs']) assert.ok(existsSync(at(f)), f);
});
test('the installer file list covers what serve.mjs serves and what the page imports', () => {
  const files = pkg.build.files.join('\n');
  for (const dir of ['app/', 'src/', 'data/', 'electron/', 'node_modules/three/build/', 'node_modules/three/examples/jsm/']) assert.ok(files.includes(dir), `${dir} is packaged`);
  assert.ok(pkg.build.files.includes('serve.mjs'));
  const html = readFileSync(at('app/index.html'), 'utf8');
  assert.ok(html.includes('node_modules/three/build/three.module.js') && html.includes('node_modules/three/examples/jsm/'), 'the import map still points where the installer puts three.js');
});
test('a Windows installer target is set, and electron is a dev dependency not a runtime one', () => {
  assert.equal(pkg.build.win.target[0].target, 'nsis');
  assert.ok(pkg.devDependencies.electron && !pkg.dependencies.electron);
});
