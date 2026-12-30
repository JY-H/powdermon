// The trail map drawer. The map always has a light, snowy background, like a
// printed trail map, so that green, blue and black mean what skiers expect.
import { matchTrails } from './match.js';
import { degrees, feet, lineStats, uphill } from './slope.js';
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
      <div class="zoom"><button data-zoom="1.6" aria-label="Zoom in">+</button><button data-zoom="0.625" aria-label="Zoom out">−</button><button data-zoom="0">Reset</button></div>
      <div class="turn"><button data-turn="-15" aria-label="Turn left">↺</button><button data-north aria-label="Turn north up" title="Turn north up"><svg class="needle" viewBox="-12 -12 24 24" width="22" height="22" aria-hidden="true"><path d="M0 -11L4.5 1H-4.5Z"/><path class="tail" d="M0 11L4.5 1H-4.5Z"/></svg>N</button><button data-turn="15" aria-label="Turn right">↻</button></div></div>
    <div id="trail" class="trail" role="status"><p class="muted">Tap or click a trail for its ${list ? 'status and ' : ''}gradient. Turn the map with ↺ and ↻, ${matchMedia('(pointer: coarse)').matches ? 'or by twisting two fingers' : 'or by holding Shift while you drag'}.</p></div>
    ${list ? `<p class="small muted">Solid: open. Faded: closed. Dashed: only part of it is open. Dotted: the resort’s list doesn’t mention it.</p>` : ''}
    <label class="small">Find a trail <select id="find"><option value="">Choose…</option></select></label>
    <p class="small muted">Trails and difficulty © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>, with its ratings converted to the US scale. A resort may rate a trail differently. Gradients are worked out from USGS elevation data. The map opens with the top of the mountain at the top${uphill(map.trails).share < 0.85 ? ', as near as it can: this one has trails on several sides, so some run across or up the map' : ''}. The red needle points north, and contour lines are ${feet(40)} ft apart.</p>`;

  const svg = body.querySelector('.map');
  const items = map.trails.map((t, i) => ({ t, i })).sort((a, b) => Boolean(b.t.area) - Boolean(a.t.area) || (statusOf(a.t) === 'open') - (statusOf(b.t) === 'open'));
  const cls = (t) => `l-${levelOf(t)} ${css[statusOf(t)]}${t.area ? ' area' : ''}`;
  svg.innerHTML = `<g id="world"><image href="trails/${encodeURIComponent(resort.id)}.png" width="${W}" height="${H}" preserveAspectRatio="none"/>
    ${map.lifts.map((l) => `<path class="lift" d="${path(l)}"/>`).join('')}
    ${items.filter(({ t }) => !t.area).map(({ t, i }) => `<path class="casing ${css[statusOf(t)]}" data-i="${i}" d="${path(t)}"/>`).join('')}
    ${items.map(({ t, i }) => `<path class="${cls(t)}" data-i="${i}" d="${path(t)}"/>${levelOf(t) === 'double' && !t.area && css[statusOf(t)] !== 's-unknown' ? `<path class="stripe ${css[statusOf(t)]}" data-i="${i}" d="${path(t)}"/>` : ''}`).join('')}
    <g id="picked"></g>
    ${items.filter(({ t }) => !shape(t)).map(({ t, i }) => `<path class="hit${t.area ? ' area' : ''}" data-hit="${i}" d="${path(t)}"/>`).join('')}</g><g id="labels"></g>`;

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

  // The ground turns around the middle of the map. Labels are placed at the turned
  // spots instead of turning with it, so they stay upright.
  const up = uphill(map.trails);
  let angle = -up.bearing; // degrees clockwise from north up; starts with the top of the mountain at the top
  const turned = ([x, y], by = angle) => {
    const a = (by * Math.PI) / 180, dx = x - W / 2, dy = y - H / 2;
    return [W / 2 + dx * Math.cos(a) - dy * Math.sin(a), H / 2 + dx * Math.sin(a) + dy * Math.cos(a)];
  };

  // All the trails and lifts as they are turned now, with a margin, padded to the shape of the frame.
  const ground = [...map.trails, ...map.lifts].flatMap((t) => t.line.map(xy));
  const extent = () => {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of ground) {
      const [x, y] = turned(p);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: (x1 - x0) * 1.12, h: (y1 - y0) * 1.12 };
  };
  const frame = () => {
    const ratio = svg.clientWidth / svg.clientHeight || 1.6;
    const e = extent();
    const w = Math.max(e.w, e.h * ratio), h = w / ratio;
    return { x: e.x - w / 2, y: e.y - h / 2, w, h };
  };
  // Wide mountains get a shorter frame, so phones don't show empty bands.
  const first = extent();
  svg.style.aspectRatio = Math.max(0.8, first.w / first.h);
  let home = frame();
  let box = { ...home };
  const unit = () => box.w / svg.clientWidth; // metres per pixel
  function show() {
    svg.querySelector('#world').setAttribute('transform', `rotate(${angle} ${W / 2} ${H / 2})`);
    body.querySelector('.needle').style.transform = `rotate(${angle}deg)`;
    svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`);
    const u = unit();
    const placed = [];
    let html = '';
    for (const l of labels) {
      const [x, y] = turned(l.at);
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
  /** Turn by some degrees, keeping one spot (the middle of the view by default) where it is. */
  function turn(by, cx = box.x + box.w / 2, cy = box.y + box.h / 2) {
    const whole = box.w >= home.w;
    const [x, y] = turned([cx, cy], by);
    angle = (((angle + by) % 360) + 360) % 360;
    home = frame();
    box = whole || box.w >= home.w ? { ...home } : { ...box, x: box.x + x - cx, y: box.y + y - cy };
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
    const [x, y] = turned(middle(map.trails[find.value]));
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
  for (const b of body.querySelectorAll('[data-zoom]')) b.onclick = () => {
    if (Number(b.dataset.zoom)) return zoom(Number(b.dataset.zoom));
    turn(-up.bearing - angle);
    zoom(0.001);
  };
  for (const b of body.querySelectorAll('[data-turn]')) b.onclick = () => turn(Number(b.dataset.turn));
  body.querySelector('[data-north]').onclick = () => turn(-angle);
  svg.addEventListener('wheel', (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, ...point(e)); }, { passive: false });

  // One finger or the mouse drags (with Shift it turns), two fingers zoom and turn, and a press that doesn't move picks a trail.
  const fingers = new Map();
  let moved = 0;
  let twist = 0; // a pinch only starts turning the map after a clear twist
  svg.addEventListener('pointerdown', (e) => { if (!fingers.size) moved = 0; twist = 0; fingers.set(e.pointerId, e); svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', (e) => {
    const last = fingers.get(e.pointerId);
    if (!last) return;
    const dx = e.clientX - last.clientX, dy = e.clientY - last.clientY;
    moved += Math.hypot(dx, dy);
    if (fingers.size === 1) {
      if (moved < 5) return;
      if (e.shiftKey) {
        turn(dx * 0.4);
        fingers.set(e.pointerId, e);
        return;
      }
      box.x -= dx * unit();
      box.y -= dy * unit();
      show();
    } else {
      const other = [...fingers.values()].find((f) => f.pointerId !== e.pointerId);
      const gap = (f) => Math.hypot(f.clientX - other.clientX, f.clientY - other.clientY);
      if (gap(last) > 0) zoom(gap(e) / gap(last), ...point(other));
      const heading = (f) => (Math.atan2(f.clientY - other.clientY, f.clientX - other.clientX) * 180) / Math.PI;
      const by = ((heading(e) - heading(last) + 540) % 360) - 180;
      twist += by;
      if (Math.abs(twist) > 8) turn(by, ...point(other));
    }
    fingers.set(e.pointerId, e);
  });
  svg.addEventListener('pointerup', (e) => {
    fingers.delete(e.pointerId);
    if (moved >= 5) return;
    // Trails run close together, so take the nearest of those under the pointer, and open areas last.
    const spot = turned(point(e), -angle);
    const near = document.elementsFromPoint(e.clientX, e.clientY).filter((el) => el.dataset?.hit).map((el) => Number(el.dataset.hit))
      .map((i) => ({ i, away: map.trails[i].area ? Infinity : distance(spot, map.trails[i].line.map(xy)) }));
    if (near.length) pick(near.reduce((a, b) => (b.away < a.away ? b : a)).i);
  });
  svg.addEventListener('pointercancel', (e) => fingers.delete(e.pointerId));
  show();
  new ResizeObserver(() => { const whole = box.w === home.w; home = frame(); box = whole ? { ...home } : { ...box, h: box.w * (home.h / home.w) }; show(); }).observe(svg);
}

/** How far a point is from a line, in the line's units. */
function distance([x, y], line) {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], dx = line[i][0] - ax, dy = line[i][1] - ay;
    const f = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ax - f * dx, y - ay - f * dy));
  }
  return best;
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
