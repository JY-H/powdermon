// Live webcams: the resorts' own YouTube streams, which YouTube lets other sites show.
// Nothing loads from YouTube until someone opens a camera.
import { $, esc } from './util.js';

export function openCams(resort) {
  const drawer = $('maps');
  drawer.innerHTML = `<div class="maphead"><h2 id="maptitle">${esc(resort.name)} live cams</h2><button data-close>Close</button></div>
    <div class="mapbody">
      <iframe class="player" title="" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
      <div class="camlist" role="group" aria-label="Cameras">${resort.live.map((c) => `<button data-cam="${esc(c.id)}">${esc(c.name)}</button>`).join('')}</div>
      <p class="small muted">Live from ${esc(resort.name)}’s YouTube channel. If a camera is down, try the <a href="${esc(resort.cams)}" target="_blank" rel="noopener">resort’s webcam page</a>.</p>
    </div>`;
  const player = drawer.querySelector('.player');
  const buttons = [...drawer.querySelectorAll('[data-cam]')];
  const show = (button) => {
    player.title = `${button.textContent} live cam`;
    player.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(button.dataset.cam)}?autoplay=1&mute=1&playsinline=1`;
    for (const b of buttons) b.setAttribute('aria-pressed', b === button);
  };
  for (const b of buttons) b.onclick = () => show(b);
  show(buttons[0]);
  drawer.showModal();
}
