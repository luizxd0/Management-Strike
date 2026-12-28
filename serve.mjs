// Serves the built game (the "live" folder) on this PC only, and keeps the maps players publish. Usage: node serve.mjs [folder] [port] [folder for published maps]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { mapApi } from './server/maps.ts';

const root = join(import.meta.dirname, process.argv[2] ?? 'live'), port = Number(process.argv[3] ?? 4320), api = mapApi(join(import.meta.dirname, process.argv[4] ?? 'data'));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
createServer(async (req, res) => {
  if (req.url.startsWith('/api/')) return api(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = normalize(join(root, path === '/' ? 'index.html' : path));
    if (!file.startsWith(root + sep) || !types[extname(file)]) throw 0;
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)], 'cache-control': path.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' }).end(req.method === 'HEAD' ? undefined : body);
  } catch { res.writeHead(404).end('Not found'); }
}).on('error', (e) => { console.error(e.message); process.exit(1); }).listen(port, '127.0.0.1', () => console.log(`Management Strike on http://127.0.0.1:${port} (pid ${process.pid})`));
