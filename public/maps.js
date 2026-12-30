// The trail map drawer. The map always has a light, snowy background, like a
// printed trail map, so that green, blue and black mean what skiers expect.
import { matchTrails } from './match.js';
import { degrees, feet, lineStats } from './slope.js';
import { $, ago, esc } from './util.js';

const LEVELS = {
  green: { name: 'Easiest', mark: '●' },
  blue: { name: 'More difficult', mark: '■' },
  black: { name: 'Most difficult', mark: '◆' },
  double: { name: 'Experts only', mark: '◆◆' },
  unrated: { name: 'Not rated', mark: '' },
};
// OpenStreetMap's piste scale, in the terms North American resorts use.
const LEVEL_OF = { novice: 'green', easy: 'green', intermediate: 'blue', advanced: 'black', expert: 'double', freeride: 'double', extreme: 'double' };
const levelOf = (t) => LEVEL_OF[t.difficulty] ?? 'unrated';
const COLOR = { green: 'Green', blue: 'Blue', black: 'Black', double: 'Double black', unrated: 'Unrated' };

const drawer = $('maps');
// Emptying the drawer also stops a playing webcam.
drawer.addEventListener('close', () => { if (!drawer.open) drawer.innerHTML = ''; });
drawer.addEventListener('click', (e) => { if (e.target === drawer || e.target.closest('[data-close]')) drawer.close(); });

export async function openMaps(resort) {
  drawer.innerHTML = `<div class="maphead"><h2 id="maptitle">${esc(resort.name)}</h2>
    ${resort.map ? `<a class="small" href="${esc(resort.map)}" target="_blank" rel="noopener">Resort’s own map</a>` : ''}
    <button data-close>Close</button></div><div class="mapbody">Loading…</div>`;
  drawer.showModal();
  const body = drawer.querySelector('.mapbody');
  try {
    const res = await fetch(`trails/${encodeURIComponent(resort.id)}.json`);
    if (res.status === 404) {
      body.innerHTML = `<p>There’s no map for ${esc(resort.name)} here yet. Its <a href="${esc(resort.map ?? resort.report)}" target="_blank" rel="noopener">own site</a> has one.</p>`;
      return;
    }
    if (!res.ok) throw new Error(res.status);
    draw(body, resort, await res.json());
  } catch (err) {
    console.error(err);
    body.textContent = 'Couldn’t load the trail map.';
  }
}

function statusNote(resort) {
  const link = `<a href="${esc(resort.report)}" target="_blank" rel="noopener">resort report</a>`;
  const s = resort.status;
  if (!resort.trails) return `<p><a class="live" href="${esc(resort.report)}" target="_blank" rel="noopener">See what’s open today on ${esc(resort.name)}’s site ↗</a></p>`;
  if (!s?.trails) return `<p class="warn">⚠ Couldn’t load which trails are open. Check the ${link}.</p>`;
  const open = s.trails.filter((t) => t.status === 'open').length;
  const old = s.error ? ' <span class="warn">⚠ The latest check failed, so this may be out of date.</span>' : '';
  const none = open ? '' : ` Some resorts only mark trails open while the lifts are running, so check the ${link} too.`;
  return `<p><strong>${open} of ${s.trails.length} trails open</strong>, checked ${ago(s.checkedAt)}.${none}${old}</p>`;
}

function draw(body, resort, map) {
  const list = resort.status?.trails ?? null;
  const { statuses } = list ? matchTrails(map.trails.map((t) => t.name), list) : { statuses: {} };
  const statusOf = (t) => (t.name && statuses[t.name]) || 'unknown';
  const css = { open: 's-open', 'partly open': 's-partly', hold: 's-closed', closed: 's-closed', unknown: list ? 's-unknown' : '' };

  const [west, south, east, north] = map.bounds;
  const kx = 111320 * Math.cos((((south + north) / 2) * Math.PI) / 180);
  const W = (east - west) * kx, H = (north - south) * 110570;
  const xy = ([lon, lat]) => [(lon - west) * kx, (north - lat) * 110570]; // metres
  const path = (t) => `M${t.line.map((p) => xy(p).map(Math.round).join(' ')).join('L')}${t.area ? 'Z' : ''}`;
  const withLine = new Set(map.trails.filter((t) => !t.area && t.name).map((t) => t.name));
  // An outline that repeats a trail's line only adds its shape, not a second trail to click.
  const shape = (t) => t.area && withLine.has(t.name);

  const key = Object.entries(LEVELS).filter(([l]) => map.trails.some((t) => levelOf(t) === l))
    .map(([l]) => `<label class="chip"><input type="checkbox" data-level="${l}" checked><svg width="26" height="8" aria-hidden="true"><path class="l-${l}" d="M4 4H22"/>${l === 'double' ? '<path class="stripe" d="M4 4H22"/>' : ''}</svg>${LEVELS[l].mark} ${COLOR[l]}</label>`).join('');
  body.innerHTML = `${statusNote(resort)}
    <div class="key small">${key}${list ? '<label class="chip"><input type="checkbox" id="openonly">Open only</label>' : ''}</div>
    <div class="plot"><svg class="map" role="group" aria-label="${esc(resort.name)} trail map"></svg>
      <div class="zoom"><button data-zoom="1.6" aria-label="Zoom in">+</button><button data-zoom="0.625" aria-label="Zoom out">−</button><button data-zoom="0">Reset</button></div></div>
    <div id="trail" class="trail" role="status"><p class="muted">Tap or click a trail for its ${list ? 'status and ' : ''}gradient.</p></div>
    ${list ? `<p class="small muted">Solid: open. Faded: closed. Dashed: only part of it is open. Dotted: the resort’s list doesn’t mention it.</p>` : ''}
    <label class="small">Find a trail <select id="find"><option value="">Choose…</option></select></label>
    <p class="small muted">Trails and difficulty © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>, with its ratings converted to the US scale. A resort may rate a trail differently. Gradients are worked out from USGS elevation data. North is up, and contour lines are ${feet(40)} ft apart.</p>`;

  const svg = body.querySelector('.map');
  // Wide mountains get a shorter frame, so phones don't show empty bands.
  svg.style.aspectRatio = Math.max(0.8, W / H);
  const items = map.trails.map((t, i) => ({ t, i })).sort((a, b) => Boolean(b.t.area) - Boolean(a.t.area) || (statusOf(a.t) === 'open') - (statusOf(b.t) === 'open'));
  const cls = (t) => `l-${levelOf(t)} ${css[statusOf(t)]}${t.area ? ' area' : ''}`;
  svg.innerHTML = `<image href="trails/${encodeURIComponent(resort.id)}.png" width="${W}" height="${H}" preserveAspectRatio="none"/>
    ${map.lifts.map((l) => `<path class="lift" d="${path(l)}"/>`).join('')}
    ${items.filter(({ t }) => !t.area).map(({ t, i }) => `<path class="casing ${css[statusOf(t)]}" data-i="${i}" d="${path(t)}"/>`).join('')}
    ${items.map(({ t, i }) => `<path class="${cls(t)}" data-i="${i}" d="${path(t)}"/>${levelOf(t) === 'double' && !t.area && css[statusOf(t)] !== 's-unknown' ? `<path class="stripe ${css[statusOf(t)]}" data-i="${i}" d="${path(t)}"/>` : ''}`).join('')}
    <g id="picked"></g><g id="labels"></g>
    ${items.filter(({ t }) => !shape(t)).map(({ t, i }) => `<path class="hit${t.area ? ' area' : ''}" data-hit="${i}" d="${path(t)}"/>`).join('')}`;

  const size = (t) => t.length ?? (t.line.length ? Math.hypot(...[0, 1].map((k) => Math.max(...t.line.map((p) => xy(p)[k])) - Math.min(...t.line.map((p) => xy(p)[k])))) : 0);
  const biggest = new Map(); // name -> its longest piece
  map.trails.forEach((t, i) => {
    if (!t.name || shape(t)) return;
    if (!biggest.has(t.name) || size(t) > size(map.trails[biggest.get(t.name)])) biggest.set(t.name, i);
  });
  const middle = (t) => {
    if (!t.area) return xy(t.line[Math.floor(t.line.length / 2)]);
    const pts = t.line.map(xy);
    return [0, 1].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length);
  };
  const labels = [...biggest].map(([name, i]) => ({ i, text: `${LEVELS[levelOf(map.trails[i])].mark} ${name}`.trim(), at: middle(map.trails[i]), size: size(map.trails[i]), closed: statusOf(map.trails[i]) === 'closed' }))
    .sort((a, b) => a.closed - b.closed || b.size - a.size);

  const hidden = (t) => {
    const on = body.querySelector(`[data-level="${levelOf(t)}"]`)?.checked ?? true;
    return !on || (body.querySelector('#openonly')?.checked && !['open', 'partly open'].includes(statusOf(t)));
  };

  // The whole mountain, padded to the shape of the frame.
  const frame = () => {
    const ratio = svg.clientWidth / svg.clientHeight || 1.6;
    const w = Math.max(W, H * ratio), h = w / ratio;
    return { x: (W - w) / 2, y: (H - h) / 2, w, h };
  };
  let home = frame();
  let box = { ...home };
  const unit = () => box.w / svg.clientWidth; // metres per pixel
  function show() {
    svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`);
    const u = unit();
    const placed = [];
    let html = '';
    for (const l of labels) {
      const [x, y] = l.at;
      if (hidden(map.trails[l.i]) || x < box.x || x > box.x + box.w || y < box.y || y > box.y + box.h) continue;
      const w = l.text.length * 6.6 * u, h = 16 * u;
      if (placed.some((p) => Math.abs(p.x - x) < (p.w + w) / 2 && Math.abs(p.y - y) < h)) continue;
      placed.push({ x, y, w });
      html += `<text x="${x}" y="${y}" class="${l.closed ? 's-closed' : ''}" font-size="${11.5 * u}" stroke-width="${3 * u}">${esc(l.text)}</text>`;
    }
    svg.querySelector('#labels').innerHTML = html;
  }
  function zoom(factor, cx = box.x + box.w / 2, cy = box.y + box.h / 2) {
    const w = Math.min(Math.max(box.w / factor, home.w / 16), home.w);
    const f = w / box.w;
    box = w >= home.w ? { ...home } : { x: cx - (cx - box.x) * f, y: cy - (cy - box.y) * f, w, h: box.h * f };
    show();
  }

  function pick(i) {
    const t = map.trails[i];
    svg.querySelector('#picked').innerHTML = `<path class="glow" d="${path(t)}"/><path class="${cls(t).replace(/s-\w+/, '')} strong" d="${path(t)}"/>${levelOf(t) === 'double' && !t.area ? `<path class="stripe" d="${path(t)}"/>` : ''}`;
    body.querySelector('#trail').innerHTML = describe(t, list ? statusOf(t) : null, resort);
    body.querySelector('#find').value = biggest.has(t.name) ? String(biggest.get(t.name)) : '';
  }

  const find = body.querySelector('#find');
  find.insertAdjacentHTML('beforeend', [...biggest].sort((a, b) => a[0].localeCompare(b[0])).map(([name, i]) => `<option value="${i}">${esc(name)}</option>`).join(''));
  find.onchange = () => {
    if (!find.value) return;
    const [x, y] = middle(map.trails[find.value]);
    box = { ...home };
    zoom(3, x, y);
    box.x = x - box.w / 2;
    box.y = y - box.h / 2;
    show();
    pick(Number(find.value));
  };
  for (const input of body.querySelectorAll('.key input')) {
    input.onchange = () => {
      for (const p of svg.querySelectorAll('[data-i],[data-hit]')) p.toggleAttribute('hidden', hidden(map.trails[p.dataset.i ?? p.dataset.hit]));
      show();
    };
  }

  const point = (e) => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return [p.x, p.y]; };
  for (const b of body.querySelectorAll('[data-zoom]')) b.onclick = () => (Number(b.dataset.zoom) ? zoom(Number(b.dataset.zoom)) : zoom(0.001));
  svg.addEventListener('wheel', (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, ...point(e)); }, { passive: false });

  // One finger or the mouse drags, two fingers zoom, and a press that doesn't move picks a trail.
  const fingers = new Map();
  let moved = 0;
  svg.addEventListener('pointerdown', (e) => { if (!fingers.size) moved = 0; fingers.set(e.pointerId, e); svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', (e) => {
    const last = fingers.get(e.pointerId);
    if (!last) return;
    const dx = e.clientX - last.clientX, dy = e.clientY - last.clientY;
    moved += Math.hypot(dx, dy);
    if (fingers.size === 1) {
      if (moved < 5) return;
      box.x -= dx * unit();
      box.y -= dy * unit();
      show();
    } else {
      const other = [...fingers.values()].find((f) => f.pointerId !== e.pointerId);
      const gap = (f) => Math.hypot(f.clientX - other.clientX, f.clientY - other.clientY);
      if (gap(last) > 0) zoom(gap(e) / gap(last), ...point(other));
    }
    fingers.set(e.pointerId, e);
  });
  svg.addEventListener('pointerup', (e) => {
    fingers.delete(e.pointerId);
    if (moved >= 5) return;
    const hit = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.dataset?.hit);
    if (hit) pick(Number(hit.dataset.hit));
  });
  svg.addEventListener('pointercancel', (e) => fingers.delete(e.pointerId));
  new ResizeObserver(() => { const whole = box.w === home.w; home = frame(); box = whole ? { ...home } : { ...box, h: box.w * (home.h / home.w) }; show(); }).observe(svg);
}

const STATUS = {
  open: 'Open', closed: 'Closed', hold: 'On hold', 'partly open': 'Partly open: the resort lists it in sections, and only some are open',
  unknown: 'Unknown: the resort’s list doesn’t mention it',
};

function describe(t, status, resort) {
  const level = levelOf(t);
  const head = `<h3>${LEVELS[level].mark} ${esc(t.name ?? 'Unnamed trail')}</h3>
    <p>${COLOR[level]}${level === 'unrated' ? '' : ` (${LEVELS[level].name.toLowerCase()})`}.${status ? ` <strong>${STATUS[status]}</strong>.` : ` <a href="${esc(resort.report)}" target="_blank" rel="noopener">Check if it’s open ↗</a>`}</p>`;
  const stat = (name, value, small) => `<div><dt>${name}</dt><dd>${value}${small ? `<small>${small}</small>` : ''}</dd></div>`;
  const grade = (p) => [`${p}%`, `${degrees(p)}°`];
  if (t.area) {
    if (t.slope === undefined) return head;
    return `${head}<dl class="stats num">${stat('Average gradient', ...grade(Math.round(t.slope * 100)))}${stat('Vertical', `${feet(t.drop).toLocaleString()} ft`)}</dl><p class="small muted">This is an open area, so the gradient is the average of its whole slope.</p>`;
  }
  const s = lineStats(t);
  if (!s) return head;
  return `${head}<dl class="stats num">${stat('Average gradient', ...grade(s.average))}${stat('Steepest stretch', ...grade(s.steepest))}${stat('Vertical', `${s.drop.toLocaleString()} ft`)}${stat('Length', s.length < 2640 ? `${s.length.toLocaleString()} ft` : `${(s.length / 5280).toFixed(1)} mi`)}</dl>${profile(s)}`;
}

function profile({ down, length, drop }) {
  const w = 600, h = 110, low = Math.min(...down), range = Math.max(...down) - low || 1;
  const pts = down.map((v, i) => `${((i / (down.length - 1)) * w).toFixed(1)} ${(h - 4 - ((v - low) / range) * (h - 10)).toFixed(1)}`);
  return `<figure><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Side view of the trail: ${drop} feet down over ${length} feet"><path class="ground" d="M0 ${h}L${pts.join('L')}L${w} ${h}Z"/><path class="surface" d="M${pts.join('L')}"/></svg>
    <figcaption class="small muted"><span>Top, ${feet(Math.max(...down)).toLocaleString()} ft</span><span>Side view, height exaggerated</span><span>Bottom, ${feet(low).toLocaleString()} ft</span></figcaption></figure>`;
}
