// Browser checks for the iPad copy: a two-finger pinch on the plan, and the built web copy (web-dist/) working offline once installed.
// Called from e2e/smoke.cjs with its browser; on its own: NODE_PATH=$(npm root -g) node e2e/ipad.cjs
const http = require('node:http'),
  fs = require('node:fs'),
  path = require('node:path'),
  { execFileSync } = require('node:child_process');

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

// a plain static server for a folder (as a static host serves web-dist/)
function serveDir(dir, port) {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(dir, path.normalize(p));
    if (!file.startsWith(dir) || !fs.existsSync(file)) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((r) => server.listen(port, () => r(server)));
}

module.exports = async function ipadChecks(b, ok, appUrl) {
  // ---- pinch: two real touches (Chromium's touch input, as an iPad sends them) spread apart over the plan: the plan zooms in
  {
    const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: false });
    const p = await ctx.newPage();
    await p.goto(appUrl + '?catalog=sample');
    await p.waitForFunction(() => window.__app);
    await p.evaluate(() => window.__app.newRoom(16, 12));
    await p.waitForSelector('#body-a svg');
    const r = await p.evaluate(() => {
      const b = document.querySelector('#body-a svg').getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2, z: window.__ui.zoom };
    });
    const cdp = await ctx.newCDPSession(p),
      pts = (d) => [
        { x: r.x - d, y: r.y, id: 1 },
        { x: r.x + d, y: r.y, id: 2 },
      ];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(40) });
    for (let d = 50; d <= 120; d += 10) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d) });
      await p.waitForTimeout(40);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p.waitForTimeout(200);
    const z = await p.evaluate(() => window.__ui.zoom);
    ok(z > r.z * 2, `iPad: pinching two fingers apart zooms the plan in (zoom ${r.z} -> ${Math.round(z * 100) / 100})`);
    await ctx.close();
  }
  // ---- the web copy: built into web-dist/, served as a static host would, the offline copy installed, then the network cut
  {
    const root = path.join(__dirname, '..');
    execFileSync(process.execPath, [path.join(root, 'tools', 'build-web.mjs')], { cwd: root, stdio: 'ignore' });
    const PORT = 5299,
      server = await serveDir(path.join(root, 'web-dist'), PORT),
      ctx = await b.newContext(),
      p = await ctx.newPage(),
      errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    try {
      await p.goto(`http://localhost:${PORT}/`);
      await p.waitForFunction(() => window.__app, null, { timeout: 30000 });
      const man = await p.evaluate(async () => (await (await fetch(document.querySelector('link[rel=manifest]').href)).json()).display);
      // localhost is not https, so the app does not install the offline copy itself: the check installs it the same way
      await p.evaluate(async () => {
        await navigator.serviceWorker.register('sw.js');
        await navigator.serviceWorker.ready;
      });
      await p.reload();
      await p.waitForFunction(() => window.__app && navigator.serviceWorker.controller, null, { timeout: 30000 });
      await ctx.setOffline(true);
      await p.reload();
      const offline = await p
        .waitForFunction(() => window.__app && document.querySelector('#tabs button'), null, { timeout: 30000 })
        .then(() => true)
        .catch(() => false);
      ok(
        man === 'standalone' && offline && !errs.length,
        `iPad: the web copy opens from its own folder, installs, and opens again with no network (${JSON.stringify({ man, offline, errs })})`,
      );
    } finally {
      await ctx.close();
      server.close();
    }
  }
};

if (require.main === module) {
  (async () => {
    const { chromium } = require('playwright'),
      { spawn } = require('node:child_process');
    const server = spawn(process.execPath, ['serve.mjs'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: '5198' }, stdio: 'ignore' });
    await new Promise((r) => setTimeout(r, 700));
    const b = await chromium.launch({
      channel: 'chromium',
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    });
    try {
      await module.exports(
        b,
        (c, m) => {
          console.log((c ? 'PASS ' : 'FAIL ') + m);
          if (!c) process.exitCode = 1;
        },
        'http://localhost:5198/app/',
      );
    } finally {
      await b.close();
      server.kill();
    }
  })().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
