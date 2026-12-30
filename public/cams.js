// Webcams on the cards. A camera loads only when its card comes near the screen and
// stops when it leaves, so the page stays light however many resorts have one.
import { $, esc } from './util.js';

const youtube = (id) => `https://www.youtube.com/embed/${encodeURIComponent(id)}?mute=1&playsinline=1&enablejsapi=1&rel=0&origin=${encodeURIComponent(location.origin)}`;
const SOURCES = {
  youtube,
  wetmet: (id) => `https://api.wetmet.net/widgets/stream/frame.php?uid=${encodeURIComponent(id)}`,
  hdrelay: (id) => `hdrelay.html?id=${encodeURIComponent(id)}`,
};
const typeOf = (cam) => cam.type ?? 'youtube';
const chosen = {}; // resort id -> camera picked in this visit
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export function camBox(r) {
  if (!r.live) return `<div class="cam"><a class="screen away" href="${esc(r.cams)}" target="_blank" rel="noopener">See ${esc(r.name)}’s webcams ↗</a></div>`;
  const still = typeOf(r.live[0]) === 'image';
  const options = r.live.map((c, i) => `<option value="${i}"${i === (chosen[r.id] ?? 0) ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
  return `<div class="cam" data-resort="${esc(r.id)}"><div class="screen ${typeOf(r.live[0])}"></div>
    <label class="small muted">${still ? 'Webcam picture, updated every few minutes' : '<span class="dot"></span>Live cam'} <select>${options}</select></label></div>`;
}

function mount(box, resort) {
  const cam = resort.live[chosen[resort.id] ?? 0];
  const type = typeOf(cam);
  const screen = box.querySelector('.screen');
  const title = `${resort.name} webcam: ${cam.name}`;
  if (type === 'image') {
    // A new address every five minutes, so the browser fetches the new picture.
    const src = `${cam.id}${cam.id.includes('?') ? '&' : '?'}t=${Math.floor(Date.now() / 300_000)}`;
    screen.innerHTML = `<a href="${esc(resort.cams)}" target="_blank" rel="noopener"><img src="${esc(src)}" alt="${esc(title)}"></a>`;
    screen.querySelector('img').onerror = () => { screen.textContent = 'This camera isn’t answering.'; };
    return;
  }
  screen.innerHTML = `<iframe src="${esc(SOURCES[type](cam.id))}" title="${esc(title)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"${type === 'hdrelay' ? ' sandbox="allow-scripts"' : ''}></iframe>`;
  if (type === 'youtube') {
    // The player ignores commands until it is ready, which it isn't yet when the frame loads.
    const frame = screen.firstChild;
    frame.onload = () => { for (const wait of [0, 700, 2000, 4000]) setTimeout(() => { choose(); if (all || frame === playing) tell(frame, 'playVideo'); }, wait); };
  }
}

const tell = (frame, func) => frame.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: [] }), 'https://www.youtube.com');

let playing = null;
let all = false; // the visitor pressed "Play all"

/**
 * YouTube's rules let only one player start by itself, and only while it is on screen,
 * so pick the one nearest the middle. More may play once the visitor asks for it.
 */
function choose() {
  if (all) return;
  const middle = innerHeight / 2;
  const best = calm.matches || document.hidden || document.querySelector('dialog[open]') ? null : [...document.querySelectorAll('.screen.youtube iframe')]
    .map((frame) => ({ frame, box: frame.getBoundingClientRect() }))
    .filter(({ box }) => box.top >= 0 && box.bottom <= innerHeight)
    .sort((a, b) => Math.abs((a.box.top + a.box.bottom) / 2 - middle) - Math.abs((b.box.top + b.box.bottom) / 2 - middle) || a.box.left - b.box.left)[0]?.frame;
  // Leave the current one alone, so a cam the visitor paused stays paused.
  if ((best ?? null) === playing) return;
  if (playing?.isConnected) tell(playing, 'pauseVideo');
  playing = best ?? null;
  if (playing) tell(playing, 'playVideo');
}

const button = $('playall');
function label() {
  const count = document.querySelectorAll('.screen.youtube').length;
  button.hidden = count < 2;
  button.textContent = all ? '❚❚ Pause YouTube cams' : `▶ Play all ${count} YouTube cams`;
}
button.onclick = () => {
  all = !all;
  for (const box of document.querySelectorAll('.cam[data-resort]')) {
    const screen = box.querySelector('.screen.youtube');
    if (!screen) continue;
    if (all && !screen.firstChild) mount(box, find(box));
    else if (screen.firstChild) tell(screen.firstChild, all ? 'playVideo' : 'pauseVideo');
  }
  playing = null;
  label();
};

let settle;
const later = () => { clearTimeout(settle); settle = setTimeout(choose, 250); };
addEventListener('scroll', later, { passive: true });
addEventListener('resize', later);
document.addEventListener('visibilitychange', later);

let watcher;
let known = [];
const find = (box) => known.find((r) => r.id === box.dataset.resort);

/** Call after drawing the cards. */
export function startCams(resorts) {
  watcher?.disconnect();
  known = resorts;
  all = false;
  playing = null;
  watcher = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const screen = target.querySelector('.screen');
      if (isIntersecting && !screen.firstChild) mount(target, find(target));
      else if (!isIntersecting && !(all && screen.matches('.youtube'))) screen.replaceChildren();
    }
    later();
  }, { rootMargin: '150px' });
  for (const box of document.querySelectorAll('.cam[data-resort]')) {
    watcher.observe(box);
    box.querySelector('select').onchange = (e) => { chosen[box.dataset.resort] = Number(e.target.value); mount(box, find(box)); };
  }
  label();
}
export const recheckCams = later;
