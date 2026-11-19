// The desktop packaging settings in package.json point at files that exist, and the installer would carry everything the app loads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const at = (p) => new URL(`../${p}`, import.meta.url);

test('main is the Electron shell and the shell files exist', () => {
  assert.equal(pkg.main, 'electron/main.cjs');
  for (const f of ['electron/main.cjs', 'electron/preload.cjs', 'serve.mjs', 'e2e/electron.cjs', 'app/vendor/OrbitControls.js'])
    assert.ok(existsSync(at(f)), f);
});
test('the installer file list covers what serve.mjs serves and what the page imports', () => {
  const files = pkg.build.files.join('\n');
  for (const dir of ['app/', 'src/', 'data/', 'electron/', 'node_modules/three/build/']) assert.ok(files.includes(dir), `${dir} is packaged`);
  assert.ok(pkg.build.files.includes('serve.mjs'));
  const html = readFileSync(at('app/index.html'), 'utf8');
  assert.ok(
    html.includes('node_modules/three/build/three.module.js') && html.includes('./vendor/OrbitControls.js'),
    'the import map points at three.js and at the vendored OrbitControls (the installer drops three.js example folders)',
  );
});
test('a Windows installer target is set, and electron is a dev dependency not a runtime one', () => {
  assert.equal(pkg.build.win.target[0].target, 'nsis');
  assert.ok(pkg.devDependencies.electron && !pkg.dependencies.electron);
});

test('the Windows workflow tests the shell on Windows and builds the installer', () => {
  const wf = readFileSync(at('.github/workflows/windows.yml'), 'utf8');
  assert.match(wf, /runs-on: windows-latest/);
  assert.match(wf, /node e2e\/electron\.cjs/);
  assert.match(wf, /npm run dist:win/);
  assert.match(wf, /upload-artifact/);
  assert.ok(pkg.devDependencies['electron-builder'] && pkg.devDependencies.electron, 'the build tools are dev dependencies');
  assert.match(wf, /npm install --no-save playwright/, 'the workflow adds the Electron driver itself');
  assert.ok(
    pkg.build.win.target.some((t) => t.target === 'zip'),
    'a plain zip of the Windows app is also built',
  );
});
