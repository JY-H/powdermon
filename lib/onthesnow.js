// Reads one resort's report from its OnTheSnow page. The page embeds its data
// as JSON inside Next.js "flight" script chunks; all lengths are cm, temps °C.

const SITE = 'https://www.onthesnow.com';
const CAM_HOST = 'https://ots-webcams.s3.amazonaws.com/';
const MAP_HOST = 'https://cdn.bfldr.com/';
const CAM_MAX_AGE_MS = 24 * 3600 * 1000;

export const sourceUrl = (source) => `${SITE}/${source}/skireport`;

const inches = (cm) => (typeof cm === 'number' ? Math.round((cm / 2.54) * 10) / 10 : null);
const fahrenheit = (c) => (typeof c === 'number' ? Math.round(c * 1.8 + 32) : null);
const num = (v) => (typeof v === 'number' ? v : null);

/** Return the JSON object that starts at `start` in `text`. */
function objectAt(text, start) {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return JSON.parse(text.slice(start, i + 1));
  }
  throw new Error('Resort data was cut off');
}

export function extractResort(html) {
  let flight = '';
  for (const m of html.matchAll(/self\.__next_f\.push\((\[1,"(?:[^"\\]|\\.)*"\])\)/gs)) {
    flight += JSON.parse(m[1])[1];
  }
  const key = '"fullResort":{';
  const at = flight.indexOf(key);
  if (at < 0) throw new Error('No resort data on the page (its layout may have changed)');
  return objectAt(flight, at + key.length - 1);
}

const STATUS = { 1: 'open', 2: 'closed', 3: 'temporarily closed' };

/** Convert OnTheSnow's resort object to the fields the page shows. */
export function normalize(raw, now = Date.now()) {
  if (!raw.snow || !raw.updatedAt) throw new Error('Report is missing its snow data');

  // Some resorts report 0 for a level they don't measure while another level has
  // snow. A lone 0 is a real reading, so only drop zeros next to a positive one.
  const levels = ['summit', 'middle', 'base'].map((k) => [k, inches(raw.snow[k])]).filter(([, v]) => v !== null);
  const anySnow = levels.some(([, v]) => v > 0);
  const depth = Object.fromEntries(levels.filter(([, v]) => v > 0 || !anySnow));

  const days = (list) => (list ?? []).map((d) => ({ date: d.date, inches: inches(d.snow) }));
  const weather = raw.currentWeather;
  const place = weather?.summit ?? weather?.mid ?? weather?.base;

  return {
    status: STATUS[raw.status?.openFlag] ?? 'unknown',
    opens: raw.status?.openFlag === 2 ? raw.status.openingDate ?? null : null,
    updatedAt: raw.updatedAt,
    new24: inches(raw.snow.last24),
    new48: inches(raw.snow.last48),
    new72: inches(raw.snow.last72),
    depth,
    lifts: { open: num(raw.lifts?.open), total: num(raw.lifts?.total) },
    runs: { open: num(raw.runs?.open), total: num(raw.runs?.total) },
    summitTemp: place ? { low: fahrenheit(place.min), high: fahrenheit(place.max) } : null,
    recent: days(raw.recent),
    forecast: days(raw.forecast),
    mapImage: raw.trailMap?.image?.startsWith(MAP_HOST) ? raw.trailMap.image : null,
    cams: (raw.webcams ?? [])
      .filter((c) => c.image?.startsWith(CAM_HOST) && now - Date.parse(c.date) < CAM_MAX_AGE_MS)
      .map((c) => ({ title: c.title.trim(), takenAt: c.date, image: c.image })),
  };
}

export async function fetchResort(source, fetchImpl = fetch) {
  const res = await fetchImpl(sourceUrl(source), {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; powdermon/1.0; personal use)' },
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`OnTheSnow answered ${res.status}`);
  return normalize(extractResort(await res.text()));
}
