// The map drawer: a map with open trails marked, and the resort's own trail map.
// Uses $, esc, ago and state helpers from index.html.

const KIND = { open: 'open', 'partly open': 'partly', hold: 'hold', closed: 'closed' };
const drawer = $('maps');
let mapTab = 'open';

async function openMaps(resort) {
  mapTab = 'open';
  drawer.innerHTML = `<div class="maphead"><h2 id="maptitle">${esc(resort.name)}</h2></div><div class="mapbody">Loading…</div>`;
  drawer.showModal();
  try {
    const res = await fetch(`/api/trails/${encodeURIComponent(resort.id)}`);
    if (!res.ok) throw new Error(res.status);
    drawMaps(resort, await res.json());
  } catch {
    drawer.querySelector('.mapbody').textContent = 'Couldn’t load the trail maps.';
  }
}

drawer.addEventListener('click', (e) => { if (e.target === drawer) drawer.close(); });

function drawMaps(resort, view) {
  const image = resort.data?.mapImage;
  drawer.innerHTML = `<div class="maphead"><h2 id="maptitle">${esc(resort.name)}</h2>
      <button data-tab="open" aria-pressed="${mapTab === 'open'}">${view.trails ? 'Open trails' : 'Trail lines'}</button>
      ${image ? `<button data-tab="resort" aria-pressed="${mapTab === 'resort'}">Resort map</button>` : ''}
      <button data-close>Close</button></div>
    <div class="mapbody"></div>`;
  drawer.querySelector('[data-close]').onclick = () => drawer.close();
  for (const b of drawer.querySelectorAll('[data-tab]')) {
    b.onclick = () => { mapTab = b.dataset.tab; drawMaps(resort, view); drawer.querySelector(`[data-tab=${mapTab}]`).focus(); };
  }
  const body = drawer.querySelector('.mapbody');
  if (mapTab === 'resort') {
    const big = `${image}&width=3200`;
    body.innerHTML = `<a href="${esc(big)}" target="_blank" rel="noopener"><img src="${esc(`${image}&width=1800`)}" alt="${esc(resort.name)} trail map"></a>
      <p class="small muted">The resort’s map, from OnTheSnow. It may be from an earlier season. Click it for the full size. <a href="${esc(resort.report)}" target="_blank" rel="noopener">Resort report</a></p>`;
    return;
  }
  if (!view.map.trails.length) {
    body.innerHTML = `${notice(resort, view)}<p class="muted">There are no trail lines for this resort yet.</p>`;
    return;
  }
  body.innerHTML = `${notice(resort, view)}<div class="plot"><svg role="img" aria-label="Map of ${esc(resort.name)} trails"></svg><div class="zoom"><button data-zoom="1.6" aria-label="Zoom in">+</button><button data-zoom="0.625" aria-label="Zoom out">−</button><button data-zoom="0">Reset</button></div></div>
    <p class="small" id="picked" role="status">${view.trails ? 'Point at a trail to see its name and status.' : 'Point at a trail to see its name.'}</p>
    ${key(view)}${lists(view)}
    <p class="small muted">Trail lines © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>. North is up.</p>`;
  plot(body, view);
}

function notice(resort, view) {
  const link = `<a href="${esc(resort.report)}" target="_blank" rel="noopener">resort report</a>`;
  if (view.dailySheet) {
    return `<p>${esc(resort.name)} posts its open trails as a picture, so they can’t be marked on the map. This is its latest one:</p><a href="${esc(view.dailySheet)}" target="_blank" rel="noopener"><img src="${esc(view.dailySheet)}" alt="${esc(resort.name)} conditions sheet" style="max-width:520px"></a>`;
  }
  if (!view.publishes) {
    const runs = resort.data?.runs;
    const count = runs?.open != null ? `${runs.open} of ${runs.total} trails are reported open, but Powdermon` : 'Powdermon';
    return `<p>${count} can’t read which ones for ${esc(resort.name)}, so none are marked here. The ${link} has them.</p>`;
  }
  if (!view.trails) return `<p class="warn">⚠ Couldn’t load the trail list${view.error ? ` (${esc(view.error)})` : ''}. Try the ${link}.</p>`;
  const open = view.trails.filter((t) => t.status === 'open').length;
  let html = `<p><strong>${open} of ${view.trails.length} trails open</strong> on the resort’s list, checked ${ago(view.fetchedAt)}.</p>`;
  if (view.error) html += `<p class="warn">⚠ The last check failed (${esc(view.error)}), so this is the earlier list.</p>`;
  if (!open && resort.data?.runs.open > 0) {
    html += `<p class="warn">⚠ The resort’s list shows nothing open right now, though its snow report says ${resort.data.runs.open} trails. Some resorts only mark trails open while the lifts are running.</p>`;
  }
  return html;
}

function key(view) {
  const item = (kind, label) => `<span><svg width="30" height="8" aria-hidden="true"><path class="t-${kind}" d="M2 4H28"/></svg>${label}</span>`;
  const used = new Set(Object.values(view.statuses ?? {}));
  const items = view.trails
    ? [item('open', 'Open'), used.has('partly open') && item('partly', 'Partly open'), used.has('hold') && item('hold', 'On hold'), item('closed', 'Closed'), item('none', 'No status')]
    : [item('plain', 'Trail')];
  return `<div class="key small muted">${items.filter(Boolean).join('')}${item('lift', 'Lift')}</div>`;
}

function lists(view) {
  if (!view.trails) return '';
  const missing = new Set(view.unmapped.map((t) => t.name));
  const group = (status, title) => {
    const names = view.trails.filter((t) => t.status === status).map((t) => t.name).sort((a, b) => a.localeCompare(b));
    if (!names.length) return '';
    return `<details ${status === 'open' ? 'open' : ''}><summary>${title} (${names.length})</summary><div class="names">${names.map((n) => `<button data-find="${esc(n)}"${missing.has(n) ? ' disabled title="Not on the map"' : ''}>${esc(n)}</button>`).join('')}</div></details>`;
  };
  return `${group('open', 'Open')}${group('hold', 'On hold')}${group('closed', 'Closed')}${missing.size ? '<p class="small muted">Names with a dashed border couldn’t be found on the map.</p>' : ''}`;
}

function plot(body, view) {
  const svg = body.querySelector('svg');
  const { trails, lifts } = view.map;
  const all = [...trails, ...lifts].flatMap((t) => t.line);
  const lat0 = (Math.min(...all.map((p) => p[1])) + Math.max(...all.map((p) => p[1]))) / 2;
  const lon0 = Math.min(...all.map((p) => p[0]));
  const top = Math.max(...all.map((p) => p[1]));
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const xy = ([lon, lat]) => [(lon - lon0) * kx, (top - lat) * 110570]; // metres
  const pts = all.map(xy);
  const W = Math.max(...pts.map((p) => p[0]));
  const H = Math.max(...pts.map((p) => p[1]));
  const pad = Math.max(W, H) * 0.04;

  const path = (line, close) => `M${line.map((p) => xy(p).map(Math.round).join(' ')).join('L')}${close ? 'Z' : ''}`;
  const status = (t) => (t.name && view.statuses?.[t.name]) || null;
  const kind = (t) => (view.trails ? KIND[status(t)] ?? 'none' : 'plain');
  const order = ['none', 'closed', 'plain', 'hold', 'partly', 'open'];
  const drawn = trails.map((t, i) => ({ t, i })).sort((a, b) => Boolean(b.t.area) - Boolean(a.t.area) || order.indexOf(kind(a.t)) - order.indexOf(kind(b.t)));
  svg.innerHTML = `<g>${drawn.map(({ t, i }) => `<path data-i="${i}" class="t-${kind(t)}${t.area ? ' area' : ''}" d="${path(t.line, t.area)}"/>`).join('')}
    ${lifts.map((l) => `<path class="t-lift" d="${path(l.line)}"/>`).join('')}
    ${drawn.map(({ t, i }) => `<path class="hit" data-hit="${i}" d="${path(t.line, t.area)}"/>`).join('')}</g><g class="labels"></g>`;

  // One label per name, on the longest piece.
  const length = (line) => line.slice(1).reduce((s, p, i) => { const a = xy(line[i]), b = xy(p); return s + Math.hypot(b[0] - a[0], b[1] - a[1]); }, 0);
  const labels = new Map();
  for (const t of trails) {
    if (!t.name) continue;
    const len = length(t.line);
    if (len > (labels.get(t.name)?.len ?? 0)) labels.set(t.name, { len, at: xy(t.line[Math.floor(t.line.length / 2)]), rank: order.indexOf(kind(t)) });
  }
  const ranked = [...labels].sort((a, b) => b[1].rank - a[1].rank || b[1].len - a[1].len);

  const home = { x: -pad, y: -pad, w: W + pad * 2, h: H + pad * 2 };
  let box = { ...home };
  function show() {
    svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`);
    const unit = Math.max(box.w / svg.clientWidth, box.h / svg.clientHeight); // metres per pixel
    const placed = [];
    let html = '';
    for (const [name, l] of ranked) {
      const w = name.length * 6.4 * unit, h = 15 * unit, [x, y] = l.at;
      if (x < box.x || x > box.x + box.w || y < box.y || y > box.y + box.h) continue;
      if (placed.some((p) => Math.abs(p.x - x) < (p.w + w) / 2 && Math.abs(p.y - y) < h)) continue;
      placed.push({ x, y, w });
      html += `<text x="${x}" y="${y}" font-size="${11.5 * unit}" style="stroke-width:${3 * unit}px">${esc(name)}</text>`;
    }
    svg.querySelector('.labels').innerHTML = html;
  }
  function zoom(factor, cx = box.x + box.w / 2, cy = box.y + box.h / 2) {
    const f = Math.min(Math.max(box.w / factor, home.w / 14), home.w) / box.w;
    box = f * box.w >= home.w ? { ...home } : { x: cx - (cx - box.x) * f, y: cy - (cy - box.y) * f, w: box.w * f, h: box.h * f };
    show();
  }
  const at = (e) => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return [p.x, p.y]; };

  function pick(names) {
    for (const p of svg.querySelectorAll('[data-i]')) p.classList.toggle('picked', names.has(trails[p.dataset.i].name));
  }
  function describe(i) {
    const t = trails[i];
    pick(new Set(t.name ? [t.name] : []));
    $('picked').textContent = `${t.name ?? 'Unnamed trail'}${view.trails ? `: ${status(t) ?? 'no status from the resort'}` : ''}`;
  }

  for (const b of body.querySelectorAll('[data-zoom]')) b.onclick = () => (Number(b.dataset.zoom) ? zoom(Number(b.dataset.zoom)) : ((box = { ...home }), show()));
  svg.addEventListener('wheel', (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, ...at(e)); }, { passive: false });

  const fingers = new Map();
  svg.addEventListener('pointerdown', (e) => {
    fingers.set(e.pointerId, e);
    if (e.target.dataset.hit) describe(e.target.dataset.hit);
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove', (e) => {
    const last = fingers.get(e.pointerId);
    if (!last) { if (e.target.dataset.hit) describe(e.target.dataset.hit); return; }
    const unit = Math.max(box.w / svg.clientWidth, box.h / svg.clientHeight);
    if (fingers.size === 1) {
      box.x -= (e.clientX - last.clientX) * unit;
      box.y -= (e.clientY - last.clientY) * unit;
      show();
    } else {
      const other = [...fingers.values()].find((f) => f.pointerId !== e.pointerId);
      const gap = (f) => Math.hypot(f.clientX - other.clientX, f.clientY - other.clientY);
      if (gap(last) > 0) zoom(gap(e) / gap(last), ...at(other));
    }
    fingers.set(e.pointerId, e);
  });
  for (const type of ['pointerup', 'pointercancel']) svg.addEventListener(type, (e) => fingers.delete(e.pointerId));

  // A name in the list belongs to the map names the server matched it to.
  for (const b of body.querySelectorAll('[data-find]')) {
    b.onclick = () => {
      const names = new Set(view.onMap[b.dataset.find]);
      pick(names);
      const found = trails.filter((t) => names.has(t.name)).flatMap((t) => t.line.map(xy));
      const xs = found.map((p) => p[0]), ys = found.map((p) => p[1]);
      box = { ...home };
      zoom(3, (Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2);
      $('picked').textContent = `${b.dataset.find}: ${view.trails.find((t) => t.name === b.dataset.find).status}`;
      body.querySelector('.plot').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
  }
  show();
}
