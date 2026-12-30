// Reads trail-by-trail status from the resorts that publish it openly.
// Every reader returns [{ name, status }], status being 'open', 'closed' or 'hold'.

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36';

const decode = (s) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&(?:rsquo|lsquo|apos);/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

const clean = (rows) => rows.map(([name, status]) => ({ name: decode(name).replace(/\s+/g, ' ').trim(), status: status.toLowerCase() }));
const matches = (text, re) => [...text.matchAll(re)].map((m) => [m[1], m[2]]);

export const readers = {
  // Copper, Eldora and Snowbird publish the same open JSON.
  powdr: (text) => clean(JSON.parse(text)
    .filter((t) => t.include && t.season !== 'summer' && ['alpine_trail', 'terrain_park_trail'].includes(t.type))
    .map((t) => [t.name, t.status === 'expected' ? 'closed' : t.status])),

  killington: (html) => clean(matches(html, /data-type="(?:alpine|terrain_park)_trail"[^>]*data-trail-status="(\w+)"[^>]*>(?:(?!data-trail-status=).)*?<span class="trail-name">([^<]+)/gs).map(([status, name]) => [name, status])),

  alta: (html) => {
    const rows = [...html.matchAll(/\{"id":\d+,"name":("(?:[^"\\]|\\.)*"),"slug":"[^"]*","open":(true|false),"groomed":/g)];
    return clean(rows.map((m) => [JSON.parse(m[1]), m[2] === 'true' ? 'open' : 'closed']));
  },

  snowbasin: (html) => clean(matches(html, /mc__icon-(?:easy|moderate|difficult|most-difficult|terrain-park)"><\/span>\s*<span>\s*([^<]+?)\s*<\/span>\s*<\/td>\s*<td[^>]*>\s*<span class="mc__icon mc__icon-([\w-]+)"/g)),

  // Lifts come first in the same markup; their names end in a letter code or say what they are.
  windham: (html) => clean(matches(html, /status-name">([^<]+)<\/span>(?:<span[^>]*>[^<]*<\/span>)?<\/div><div class="circle-status (\w+)"/g))
    .filter((t) => !/\([A-Z]+-Lift\)|carpet|handle tow/i.test(t.name)),

  mountainCreek: (html) => clean(matches(html, /<td valign="middle">([^<]+)<!--Trail--><\/td>\s*<td[^>]*><img[^>]*title="(\w+)"/g)),
};

export function parseTrails(reader, text) {
  const seen = new Map();
  for (const t of readers[reader](text)) {
    if (!['open', 'closed', 'hold'].includes(t.status)) continue;
    // Some pages list a trail under more than one lift.
    if (seen.get(t.name) !== 'open') seen.set(t.name, t.status);
  }
  if (!seen.size) throw new Error('No trails on the status page (its layout may have changed)');
  return [...seen].map(([name, status]) => ({ name, status }));
}

export async function fetchTrails({ reader, url }, fetchImpl = fetch) {
  const res = await fetchImpl(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(25_000) });
  if (!res.ok) throw new Error(`Trail status page answered ${res.status}`);
  return parseTrails(reader, await res.text());
}

/** Blue Mountain posts its open trails as a picture with the date in its file name. */
export async function fetchDailySheet(url, fetchImpl = fetch) {
  const res = await fetchImpl(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(25_000) });
  if (!res.ok) throw new Error(`Conditions page answered ${res.status}`);
  const image = (await res.text()).match(/https:\/\/www\.skibluemt\.com\/wp-content\/uploads\/[\w./-]*Conditions-Report[\w./-]*\.jpg/)?.[0];
  if (!image) throw new Error('No conditions picture on the page');
  return image;
}
