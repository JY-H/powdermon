// Reads trail-by-trail status from resorts whose sites publish it and whose terms
// don't rule out automated reading. Check a resort's terms before adding a reader.
// Every reader returns [{ name, status }], status being 'open', 'closed' or 'hold'.

const UA = 'powdermon/1.0 (+https://github.com/JY-H/powdermon)';

const decode = (s) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&(?:rsquo|lsquo|apos);/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

const clean = (rows) => rows.map(([name, status]) => ({ name: decode(name).replace(/\s+/g, ' ').trim(), status: status.toLowerCase() }));
const pairs = (text, re) => [...text.matchAll(re)].map((m) => [m[1], m[2]]);

const readers = {
  alta: (html) => clean([...html.matchAll(/\{"id":\d+,"name":("(?:[^"\\]|\\.)*"),"slug":"[^"]*","open":(true|false),"groomed":/g)]
    .map((m) => [JSON.parse(m[1]), m[2] === 'true' ? 'open' : 'closed'])),

  camelback: (html) => clean(pairs(html, /<article class="SnowReport-Trail[^>]*><h3[^>]*>([^<]+)<\/h3>.*?-item-status">.*?sr-label">(\w+)</g)),

  snowbasin: (html) => clean(pairs(html, /mc__icon-(?:easy|moderate|difficult|most-difficult|terrain-park)"><\/span>\s*<span>\s*([^<]+?)\s*<\/span>\s*<\/td>\s*<td[^>]*>\s*<span class="mc__icon mc__icon-([\w-]+)"/g)),

  // Lifts share the markup; their names end in a letter code or say what they are.
  windham: (html) => clean(pairs(html, /status-name">([^<]+)<\/span>(?:<span[^>]*>[^<]*<\/span>)?<\/div><div class="circle-status (\w+)"/g))
    .filter((t) => !/\([A-Z]+-Lift\)|carpet|handle tow/i.test(t.name)),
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
