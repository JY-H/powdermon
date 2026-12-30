// Builds the trail maps in public/trails/ from OpenStreetMap lines and open elevation data.
// Trails rarely move, so run this by hand: node tools/build-trails.js [--terrain-only] [resort-id...]
// --terrain-only keeps the downloaded lines and redoes the slopes and background.
import { readFile, writeFile } from 'node:fs/promises';
import { addTerrain } from './terrain.js';

// Any public Overpass server works; set OVERPASS_URL if this one is busy.
const SERVER = process.env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter';
const here = (p) => new URL(p, import.meta.url);
const terrainOnly = process.argv.includes('--terrain-only');
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const { groups } = JSON.parse(await readFile(here('../public/resorts.json'), 'utf8'));
const queue = groups.flatMap((g) => g.resorts).filter((r) => r.osm && (!only.length || only.includes(r.id)));

// An area is a mapped resort boundary ("way/1", "relation/1"), or "bbox/south,west,north,east"
// where OpenStreetMap has no usable one.
function queryFor(areas) {
  const [kind, box] = areas[0].split('/');
  const pick = areas.map((a) => { const [type, id] = a.split('/'); return `${type}(${id});`; }).join('');
  const within = kind === 'bbox' ? `(${box})` : '(area.a)';
  return `[out:json][timeout:60];${kind === 'bbox' ? '' : `(${pick});map_to_area->.a;`}(
    way${within}["piste:type"~"downhill|snow_park"];
    relation${within}["piste:type"~"downhill|snow_park"];
    way${within}["aerialway"~"cable_car|gondola|mixed_lift|chair_lift|drag_lift|t-bar|j-bar|platter|rope_tow|magic_carpet"];
  );out geom;`;
}

async function overpass(query) {
  for (let attempt = 1; ; attempt++) {
    let problem;
    try {
      const res = await fetch(SERVER, {
        method: 'POST',
        headers: { 'user-agent': 'powdermon/1.0' },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(90_000),
      });
      if (res.ok) return (await res.json()).elements;
      problem = `answered ${res.status}`;
    } catch (err) {
      problem = err.cause?.code ?? err.message;
    }
    if (attempt === 5) throw new Error(`Overpass: ${problem}`);
    await new Promise((r) => setTimeout(r, attempt * 10_000));
  }
}

const line = (geometry) => geometry.map((p) => [Number(p.lon.toFixed(5)), Number(p.lat.toFixed(5))]);

const isLoop = (l) => l.length > 3 && String(l[0]) === String(l.at(-1));

/** OpenStreetMap cuts a trail wherever a tag changes; join the pieces that meet end to end. */
function joinPieces(trails) {
  const done = trails.filter((t) => t.area || !t.name);
  const open = trails.filter((t) => !t.area && t.name);
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  while (open.length) {
    const t = open.shift();
    for (let i = 0; i < open.length; i++) {
      const o = open[i];
      if (o.name !== t.name || o.difficulty !== t.difficulty) continue;
      if (same(t.line.at(-1), o.line[0])) t.line = [...t.line, ...o.line.slice(1)];
      else if (same(o.line.at(-1), t.line[0])) t.line = [...o.line, ...t.line.slice(1)];
      else continue;
      open.splice(i, 1);
      i = -1;
    }
    done.push(t);
  }
  return done;
}

function toMap(elements) {
  const lifts = [];
  const trails = [];
  // A route relation repeats ways that are listed on their own; keep the way but
  // let it inherit the relation's name.
  const inherited = new Map();
  for (const e of elements) {
    if (e.type !== 'relation') continue;
    for (const m of e.members) if (m.type === 'way') inherited.set(m.ref, e.tags);
  }
  const seen = new Set();
  const add = (id, tags, geometry) => {
    if (seen.has(id) || !geometry?.length) return;
    seen.add(id);
    const from = inherited.get(id) ?? {};
    const name = tags['piste:name'] ?? tags.name ?? from['piste:name'] ?? from.name ?? null;
    const difficulty = tags['piste:difficulty'] ?? from['piste:difficulty'] ?? null;
    // A line that ends where it starts is the outline of a slope, not a route down it.
    const area = isLoop(line(geometry));
    trails.push({ name, difficulty, ...(area ? { area: true } : {}), line: line(geometry) });
  };
  for (const e of elements) {
    if (e.type === 'way' && e.tags.aerialway) lifts.push({ name: e.tags.name ?? null, line: line(e.geometry) });
    else if (e.type === 'way') add(e.id, e.tags, e.geometry);
  }
  for (const e of elements) {
    if (e.type !== 'relation') continue;
    for (const m of e.members) if (m.type === 'way' && m.role !== 'inner') add(m.ref, e.tags, m.geometry);
  }
  return { trails: joinPieces(trails), lifts };
}

// One at a time: Overpass is a shared free service that refuses bursts.
for (const r of queue) {
  const file = here(`../public/trails/${r.id}.json`);
  const map = terrainOnly ? JSON.parse(await readFile(file, 'utf8')) : toMap(await overpass(queryFor(r.osm)));
  if (terrainOnly) map.trails = joinPieces(map.trails.map(({ name, difficulty, line }) => ({ name, difficulty, ...(isLoop(line) ? { area: true } : {}), line })));
  // `rename` fixes names misspelled on OpenStreetMap, so they match the resort's list.
  for (const t of map.trails) t.name = r.rename?.[t.name] ?? t.name;
  if (!map.trails.length) throw new Error(`${r.name}: no trails found`);
  const picture = await addTerrain(map);
  await writeFile(file, JSON.stringify(map));
  await writeFile(here(`../public/trails/${r.id}.png`), picture);
  console.log(`${r.name}: ${map.trails.length} trails, ${map.lifts.length} lifts, ${map.bottom} to ${map.top} m, picture ${Math.round(picture.length / 1024)} KB`);
  if (!terrainOnly) await new Promise((r) => setTimeout(r, 8000));
}
