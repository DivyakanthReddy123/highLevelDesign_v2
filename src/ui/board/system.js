/** A system diagram standing on the board. A ball carries the request from part to part. */
import { gsap } from '../kit/gsap.js';
import { $, $$, esc } from '../kit/dom.js';
import { HINT, runner } from '../kit/diagram.js';
import { icon } from '../kit/icons.js';
import { lie, PLATFORM, project, SLAB } from './iso.js';
import { key } from './parts.js';

const GAP = 4.1; // board units between two nodes

export function standingDiagram(el, spec) {
  const spots = Object.fromEntries(Object.entries(spec.nodes).map(([id, [column, row]]) => [id, [column * GAP, row * GAP]]));
  const nodes = Object.entries(spec.nodes).map(
    ([id, [, , picture, name]]) =>
      `<div class="stop lit" data-n="${id}"><span class="tl">${SLAB}</span><span class="ob">${icon(picture, 'map')}</span><span class="nm">${esc(name)}</span></div>`,
  );
  el.innerHTML = `<div class="picks" role="group" aria-label="Pick a request">${spec.flows
    .map((f, i) => key(esc(f.name), 'n', { attrs: `data-flow="${i}" aria-pressed="false"` }))
    .join('')}</div>
    <div class="map3"><svg aria-hidden="true"></svg>${nodes.join('')}<b class="ball" aria-hidden="true"></b></div>
    <p class="out" aria-live="polite">${HINT}</p>`;
  const map = $('.map3', el);
  const ball = $('.ball', el);
  const flat = Object.values(spots).map((p) => project(...p));
  const [xs, ys] = [flat.map((p) => p[0]), flat.map((p) => p[1])];
  const box = { left: Math.min(...xs) - 1.8, right: Math.max(...xs) + 1.8, top: Math.min(...ys) - 2.3, bottom: Math.max(...ys) + 1.7 };
  let at = () => [0, 0];

  /** A line between two platforms with a small arrow at its end, in board units. */
  function road([a, b]) {
    const [x1, z1] = spots[a];
    const [x2, z2] = spots[b];
    const angle = Math.atan2(z2 - z1, x2 - x1);
    const length = Math.hypot(x2 - x1, z2 - z1) - 1.44;
    const end = [x1 + Math.cos(angle) * length, z1 + Math.sin(angle) * length];
    const wing = (d) => `${end[0] - 0.42 * Math.cos(angle + d)} ${end[1] - 0.42 * Math.sin(angle + d)}`;
    const start = `${x1 + Math.cos(angle) * 1.3} ${z1 + Math.sin(angle) * 1.3}`;
    return `<path class="road" data-e="${a} ${b}" d="M${start}L${end}M${wing(0.7)}L${end}L${wing(-0.7)}"/>`;
  }

  function fit() {
    const scale = map.clientWidth / (box.right - box.left);
    map.style.height = `${(box.bottom - box.top) * scale}px`;
    at = (id) => {
      const [x, y] = project(...spots[id]);
      return [(x - box.left) * scale, (y - box.top) * scale];
    };
    const on = new Set($$('.road.on', map).map((r) => r.dataset.e));
    $('svg', map).innerHTML = `<g transform="${lie(scale, -box.left * scale, -box.top * scale)}">${spec.edges.map(road).join('')}</g>`;
    $$('.road', map).forEach((r) => r.classList.toggle('on', on.has(r.dataset.e)));
    for (const n of $$('.stop', map)) {
      const [x, y] = at(n.dataset.n);
      n.style.cssText = `left:${x}px;top:${y}px;z-index:${Math.round(y)};--z:${PLATFORM * scale}px`;
    }
  }
  fit();
  new ResizeObserver(fit).observe(map);

  runner(el, spec, {
    say: $('.out', el),
    start: (id) => {
      const [x, y] = at(id);
      gsap.set(ball, { left: x, top: y - 6, scale: 0, opacity: 1, y: 0 });
      return gsap.to(ball, { scale: 1, duration: 0.3, ease: 'back.out(2.5)' });
    },
    move: (timeline, id) => {
      const [x, y] = at(id);
      timeline
        .to(ball, { left: x, top: y - 6, duration: 0.6, ease: 'power1.inOut' })
        .to(ball, { keyframes: { y: [0, -34, 0] }, duration: 0.6, ease: 'none' }, '<');
    },
    end: () => gsap.to(ball, { scale: 0, duration: 0.25 }),
  });
}
