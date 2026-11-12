// Minimal static file server for running the app locally: `npm start`, then open http://localhost:5173/app/
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };
// startServer(port): serves the app; port 0 picks a free one. Used by `npm start` and by the Electron shell.
export function startServer(port = Number(process.env.PORT ?? 5173)) {
  const server = createServer(async (req, res) => {
    try {
      let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (path === '/') { res.writeHead(302, { location: '/app/' }); return res.end(); }
      if (path.endsWith('/')) path += 'index.html';
      const file = join(root, normalize(path));
      if (!file.startsWith(root + '/')) { res.writeHead(403); return res.end('Forbidden'); }
      // only the app, its sources, data and the three.js package are served
      const rel = file.slice(root.length + 1);
      if (!/^(app|src|data|node_modules\/three)\//.test(rel)) { res.writeHead(404); return res.end('Not found'); }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch { res.writeHead(404); res.end('Not found'); }
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) startServer().then((s) => console.log(`Design app: http://localhost:${s.address().port}/app/`));
