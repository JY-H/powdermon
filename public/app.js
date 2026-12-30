import { loadSensors, loadWeather, sum } from './conditions.js';
import { openMaps } from './maps.js';
import { camBox, recheckCams, startCams } from './cams.js';
import { $, ago, dayName, esc, inch } from './util.js';

const prefs = { region: 'all', sort: 'list' };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('powdermon') ?? '{}')); } catch { /* private window */ }
const save = () => { try { localStorage.setItem('powdermon', JSON.stringify(prefs)); } catch { /* private window */ } render(); };

let groups = [];
let resorts = [];
const problems = {};
let checkedAt = null;

const score = {
  recent: (r) => (r.weather ? sum(r.weather.past.slice(-2)) : -1),
  forecast: (r) => (r.weather ? sum(r.weather.next) : -1),
  depth: (r) => r.depth?.inches ?? -1,
};
const ranked = (list, by) => [...list].sort((a, b) => score[by](b) - score[by](a));

function bars(r) {
  const days = [...r.weather.past.map((d) => ({ ...d, next: false })), ...r.weather.next.map((d) => ({ ...d, next: true }))];
  // One scale for every resort, so bars compare across cards.
  const top = Math.max(12, ...resorts.flatMap((x) => (x.weather ? [...x.weather.past, ...x.weather.next].map((d) => d.snow ?? 0) : [])));
  const html = days.map((d, i) => {
    const label = `${dayName(d.date)}: ${inch(d.snow)} ${d.next ? 'forecast' : 'estimated'}`;
    const h = d.snow ? Math.max(4, (d.snow / top) * 100) : 0;
    const first = d.next && !days[i - 1]?.next;
    return `<div class="day${d.next ? ' next' : ''}${first ? ' first' : ''}" tabindex="0" role="img" aria-label="${esc(label)}">${h ? `<i style="height:${h}%"></i>` : ''}<span class="tip">${esc(label)}</span></div>`;
  }).join('');
  return `<div><div class="bars">${html}</div><div class="axis small muted"><span>Past 7 days (solid)</span><span>Next 7 days (outlined)</span></div></div>`;
}

function trailLine(r) {
  if (!r.status?.trails) return '';
  const open = r.status.trails.filter((t) => t.status === 'open').length;
  return `${open} of ${r.status.trails.length} trails open, checked ${ago(r.status.checkedAt)}. `;
}

function card(r) {
  const today = r.weather?.next[0];
  const link = (url, text) => (url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${text}</a>` : '');
  const depth = r.depth
    ? `${inch(r.depth.inches)}<small>${esc(r.sensor.name)} sensor, ${r.sensor.miles} mi away</small>`
    : `–<small>${r.sensor ? 'no reading' : 'no sensor nearby'}</small>`;
  return `<article id="${esc(r.id)}">
    <div class="title"><h3>${esc(r.name)}</h3><span class="small muted">${r.ikon ? 'Ikon' : 'Not on Ikon'}</span></div>
    ${camBox(r)}
    <dl class="stats num">
      <div><dt>Last 2 days</dt><dd>${r.weather ? inch(sum(r.weather.past.slice(-2))) : '–'}</dd></div>
      <div><dt>Next 7 days</dt><dd>${r.weather ? inch(sum(r.weather.next)) : '–'}</dd></div>
      <div><dt>Snow depth</dt><dd>${depth}</dd></div>
    </dl>
    ${r.weather ? bars(r) : ''}
    <p class="small muted num">${trailLine(r)}${today ? `Today ${Math.round(today.low)}° to ${Math.round(today.high)}°F near the top.` : ''}</p>
    <div class="links small"><button data-maps="${esc(r.id)}">Trail map</button>${r.cams ? `<a class="live" href="${esc(r.cams)}" target="_blank" rel="noopener">Webcams ↗</a>` : ''}${link(r.report, 'Resort report')}</div></article>`;
}

function leaders() {
  const list = resorts.filter((r) => prefs.region === 'all' || r.group === prefs.region);
  const box = (title, by, empty) => {
    const rows = ranked(list, by).filter((r) => score[by](r) > 0).slice(0, 4)
      .map((r) => `<li><a href="#${esc(r.id)}">${esc(r.name)}</a><span class="num">${inch(score[by](r))}</span></li>`).join('');
    return `<section><h2>${title}</h2>${rows ? `<ol>${rows}</ol>` : `<p class="small muted">${empty}</p>`}</section>`;
  };
  $('leaders').innerHTML = box('Most snow, last 2 days', 'recent', 'No recent snow.') + box('Most forecast, next 7 days', 'forecast', 'No snow in the forecast.') + box('Deepest at a nearby sensor', 'depth', 'No sensors near these resorts.');
}

function render() {
  if (prefs.region !== 'all' && !groups.some((g) => g.id === prefs.region)) prefs.region = 'all';
  $('filters').innerHTML = [{ id: 'all', name: 'All' }, ...groups].map((g) => `<button data-region="${esc(g.id)}" aria-pressed="${g.id === prefs.region}">${esc(g.name)}</button>`).join('');
  $('sort').value = prefs.sort;
  leaders();
  $('groups').innerHTML = groups.filter((g) => prefs.region === 'all' || g.id === prefs.region).map((g) => {
    const list = resorts.filter((r) => r.group === g.id);
    return `<h2>${esc(g.name)}</h2>${g.note ? `<p class="small muted">${esc(g.note)}</p>` : ''}<div class="grid">${(score[prefs.sort] ? ranked(list, prefs.sort) : list).map(card).join('')}</div>`;
  }).join('');
  startCams(resorts);
  notices();
}

function notices() {
  $('problems').innerHTML = Object.values(problems).map((p) => `<p class="warn">⚠ ${esc(p)}</p>`).join('');
  $('updated').textContent = checkedAt ? `Weather checked ${ago(checkedAt)}` : 'Loading…';
}

/** Put new numbers on the cards without touching the webcams, which would restart. */
function update() {
  leaders();
  for (const r of resorts) {
    const old = $(r.id);
    if (!old) continue;
    const fresh = document.createElement('template');
    fresh.innerHTML = card(r);
    const cam = old.querySelector('.cam');
    const parts = [...fresh.content.firstElementChild.children];
    const at = parts.findIndex((p) => p.matches('.cam'));
    for (const child of [...old.children]) if (child !== cam) child.remove();
    cam.before(...parts.slice(0, at));
    cam.after(...parts.slice(at + 1));
  }
  notices();
}

/** Each source fails on its own: the page keeps what it has and says what is missing. */
async function refresh(first = false) {
  const attempt = async (key, what, run) => {
    try { await run(); delete problems[key]; } catch { problems[key] = `Couldn’t load ${what}. Try again in a few minutes.`; }
  };
  await Promise.all([
    attempt('weather', 'the forecast', async () => {
      const weather = await loadWeather(resorts);
      for (const r of resorts) r.weather = weather[r.id];
      checkedAt = new Date().toISOString();
    }),
    attempt('depth', 'snow depths', async () => {
      const sensors = await loadSensors(resorts);
      for (const r of resorts) r.depth = r.sensor ? sensors[r.sensor.id] : undefined;
    }),
    attempt('status', 'trail status', async () => {
      const res = await fetch('status.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(res.status);
      const status = await res.json();
      for (const r of resorts) r.status = status[r.id];
    }),
  ]);
  if (first && prefs.sort !== 'list') render();
  else update();
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b?.dataset.region) {
    prefs.region = b.dataset.region;
    save();
    document.querySelector(`[data-region="${prefs.region}"]`).focus();
  } else if (b?.dataset.maps) {
    openMaps(resorts.find((r) => r.id === b.dataset.maps));
    recheckCams();
  }
});
$('maps').addEventListener('close', recheckCams);
$('sort').addEventListener('change', (e) => { prefs.sort = e.target.value; save(); });

groups = (await (await fetch('resorts.json')).json()).groups;
resorts = groups.flatMap((g) => g.resorts.map((r) => ({ ...r, group: g.id, timezone: g.timezone })));
render();
await refresh(true);
setInterval(() => refresh(), 30 * 60 * 1000);
