// Writes the finished site to dist/: the files in public/ plus today's trail status.
// Everything else on the page is loaded by the visitor's browser.
import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { fetchTrails } from './lib/trails.js';

const here = (p) => new URL(p, import.meta.url);

/** Status per resort. A resort that can't be read keeps its previous list, with the error. */
export async function collectStatus(resorts, previous, fetcher = fetchTrails, now = new Date()) {
  const entries = await Promise.all(resorts.filter((r) => r.trails).map(async (r) => {
    try {
      return [r.id, { trails: await fetcher(r.trails), checkedAt: now.toISOString(), error: null }];
    } catch (err) {
      console.warn(`${r.name}: ${err.message}`);
      return [r.id, { trails: null, checkedAt: null, ...previous[r.id], error: err.message }];
    }
  }));
  return Object.fromEntries(entries);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { groups } = JSON.parse(await readFile(here('./public/resorts.json'), 'utf8'));
  const previous = await fetch('https://jy-h.github.io/powdermon/status.json')
    .then((res) => (res.ok ? res.json() : {})).catch(() => ({}));
  const status = await collectStatus(groups.flatMap((g) => g.resorts), previous);
  await rm(here('./dist'), { recursive: true, force: true });
  await cp(here('./public'), here('./dist'), { recursive: true });
  await writeFile(here('./dist/status.json'), JSON.stringify(status));
  for (const [id, s] of Object.entries(status)) console.log(`${id}: ${s.trails?.filter((t) => t.status === 'open').length ?? '?'} of ${s.trails?.length ?? '?'} open`);
}
