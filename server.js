import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { sourceUrl } from './lib/onthesnow.js';
import { Store } from './lib/store.js';

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '127.0.0.1';
const REFRESH_MS = 30 * 60 * 1000;
const MANUAL_MIN_MS = 5 * 60 * 1000;

const here = (p) => new URL(p, import.meta.url);
const { groups } = JSON.parse(await readFile(here('./resorts.json'), 'utf8'));
const store = new Store({
  resorts: groups.flatMap((g) => g.resorts),
  file: fileURLToPath(here('./data/cache.json')),
});
await store.load();

const refresh = () => store.refresh().catch((err) => console.error(`Refresh failed: ${err.message}`));

const payload = () => ({
  lastRefresh: store.lastRefresh || null,
  refreshing: store.running !== null,
  groups: groups.map((g) => ({
    ...g,
    resorts: g.resorts.map(({ source, ...r }) => ({
      ...r,
      sourceUrl: sourceUrl(source),
      ...(store.reports[r.id] ?? { data: null, fetchedAt: null, error: null }),
    })),
  })),
});

const json = (res, code, body) => {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};

const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'GET' && pathname === '/') {
      const page = await readFile(here('./public/index.html'));
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
      res.end(page);
    } else if (req.method === 'GET' && pathname === '/api/conditions') {
      json(res, 200, payload());
    } else if (req.method === 'POST' && pathname === '/api/refresh') {
      // Don't hammer the source, however often the button is pressed.
      if (Date.now() - store.lastRefresh > MANUAL_MIN_MS) await refresh();
      json(res, 200, payload());
    } else json(res, 404, { error: 'Not found' });
  } catch (err) {
    console.error(err);
    if (!res.headersSent) json(res, 500, { error: 'Server error' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Snow monitor: http://${HOST === '127.0.0.1' ? 'localhost' : HOST}:${PORT}`);
  if (Date.now() - store.lastRefresh > REFRESH_MS) refresh();
  setInterval(refresh, REFRESH_MS);
});
