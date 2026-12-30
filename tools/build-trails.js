// Downloads ski trail and lift lines from OpenStreetMap into public/trails/.
// Trails rarely move, so run this by hand: node tools/build-trails.js [resort-id...]
import { readFile, writeFile } from 'node:fs/promises';

// Any public Overpass server works; set OVERPASS_URL if this one is busy.
const SERVER = process.env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter';
const here = (p) => new URL(p, import.meta.url);
const only = process.argv.slice(2);
const { groups } = JSON.parse(await readFile(here('../resorts.json'), 'utf8'));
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
    const closed = geometry.length > 3 && geometry[0].lat === geometry.at(-1).lat && geometry[0].lon === geometry.at(-1).lon;
    const area = closed && (tags.area === 'yes' || tags['piste:type'] === 'snow_park' || !tags.oneway);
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
  return { trails, lifts };
}

// One at a time: Overpass is a shared free service that refuses bursts.
for (const r of queue) {
  const map = toMap(await overpass(queryFor(r.osm)));
  if (!map.trails.length) throw new Error(`${r.name}: no trails found`);
  await writeFile(here(`../public/trails/${r.id}.json`), JSON.stringify(map));
  console.log(`${r.name}: ${map.trails.length} trails (${new Set(map.trails.map((t) => t.name)).size} names), ${map.lifts.length} lifts`);
  await new Promise((r) => setTimeout(r, 2000));
}
