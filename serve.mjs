// Minimal static file server for running the app locally: `npm start`, then open http://localhost:5173/app/
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path, { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};
// The file a request may read, or null. Only the app, its sources, data and the three.js package are served, and nothing outside the project folder.
// `p` is the path module to use (node:path, or node:path.win32 in tests), so the same rules hold with Windows separators.
export function servedPath(urlPath, rootDir, p = path) {
  const file = p.join(rootDir, p.normalize(urlPath)),
    rel = p.relative(rootDir, file);
  if (!rel || rel.startsWith('..') || p.isAbsolute(rel)) return null;
  return /^(app|src|data|node_modules\/three)\//.test(rel.split(p.sep).join('/')) ? file : null;
}
// startServer(port): serves the app; port 0 picks a free one. Used by `npm start` and by the Electron shell.
export function startServer(port = Number(process.env.PORT ?? 5173)) {
  const server = createServer(async (req, res) => {
    try {
      let urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (urlPath === '/') {
        res.writeHead(302, { location: '/app/' });
        return res.end();
      }
      if (urlPath.endsWith('/')) urlPath += 'index.html';
      const file = servedPath(urlPath, root);
      if (!file) {
        res.writeHead(404);
        return res.end('Not found');
      }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  startServer().then((s) => console.log(`Design app: http://localhost:${s.address().port}/app/`));
