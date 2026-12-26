/**
 * Objects that really turn. At rest an icon is one still picture. When it moves, a strip of 21
 * rendered angles takes over, and the two nearest ones are blended.
 */
import { gsap } from '../kit/gsap.js';
import { $$, moving, still, touch } from '../kit/dom.js';
import { turnStrip } from '../kit/icons.js';

const FRAMES = 21;
const MIDDLE = 10;
const [COLUMNS, ROWS] = [7, 3];

/** With this blend mode two frames fade into each other exactly. Without it the first one stays solid below. */
const EXACT = CSS.supports('mix-blend-mode', 'plus-lighter');

const states = new WeakMap(); // icon element → { angle, near, far, ready }

function paint(el, state) {
  if (!state.ready) return;
  const angle = Math.min(FRAMES - 1, Math.max(0, state.angle));
  const resting = Math.abs(angle - MIDDLE) < 0.02;
  el.classList.toggle('turning', !resting);
  if (resting) return;
  const first = Math.floor(angle);
  const cell = (n) => `${((n % COLUMNS) / (COLUMNS - 1)) * 100}% ${(Math.floor(n / COLUMNS) / (ROWS - 1)) * 100}%`;
  state.near.style.backgroundPosition = cell(first);
  state.far.style.backgroundPosition = cell(Math.min(FRAMES - 1, first + 1));
  state.near.style.opacity = EXACT ? 1 - (angle - first) : 1;
  state.far.style.opacity = angle - first;
}

/** The strip is loaded the first time an object moves. Offline without it, the object just stays still. */
function wake(el) {
  if (states.has(el)) return states.get(el);
  const state = { angle: MIDDLE, near: document.createElement('b'), far: document.createElement('b'), ready: false };
  states.set(el, state);
  const strip = new Image();
  strip.onload = () => {
    for (const frame of [state.near, state.far]) {
      frame.className = 'frame';
      frame.style.backgroundImage = `url("${strip.src}")`;
      el.append(frame);
    }
    state.ready = true;
    paint(el, state);
  };
  strip.src = turnStrip(el.dataset.turn);
  return state;
}

function turnTo(el, angle, options = {}) {
  const state = wake(el);
  gsap.to(state, { angle, duration: 0.7, ease: 'power3.out', overwrite: true, onUpdate: () => paint(el, state), ...options });
}

/** A look to the side and back, when the page moves on. `direction` is 1 or -1. */
export function glance(el, direction = 1) {
  if (!el || !moving()) return;
  turnTo(el, direction > 0 ? 19 : 1, { duration: 0.32, ease: 'power2.out' });
  gsap.delayedCall(0.32, () => el.isConnected && turnTo(el, MIDDLE, { duration: 1.3, ease: 'elastic.out(1,.55)' }));
}

/** A full look around, when something is done. */
export function spin(el) {
  if (!el || !moving()) return;
  const state = wake(el);
  gsap
    .timeline({ onUpdate: () => paint(el, state) })
    .to(state, { angle: 0, duration: 0.35, ease: 'power2.inOut', overwrite: true })
    .to(state, { angle: FRAMES - 1, duration: 0.6, ease: 'power2.inOut' })
    .to(state, { angle: MIDDLE, duration: 1.2, ease: 'elastic.out(1,.5)' });
}

/** Turns the object inside a [data-host] with the pointer, or with the page as it scrolls on touch screens. */
export function followPointer(root, signal) {
  if (still()) return;
  const objects = (host) => $$('[data-turn]', host);
  let host = null;
  const rest = () => {
    if (host) objects(host).forEach((el) => turnTo(el, MIDDLE, { duration: 1.3, ease: 'elastic.out(1,.55)' }));
  };
  root.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'touch') return;
      const over = event.target.closest?.('[data-host]') ?? null;
      if (over !== host) {
        rest();
        host = over;
      }
      if (!host) return;
      const box = host.getBoundingClientRect();
      const across = (event.clientX - box.left) / box.width;
      objects(host).forEach((el) => turnTo(el, (FRAMES - 1) * (0.04 + 0.92 * across)));
    },
    { passive: true, signal },
  );
  root.addEventListener(
    'pointerleave',
    () => {
      rest();
      host = null;
    },
    { signal },
  );
  if (!touch()) return;
  let frame = 0;
  const onScroll = () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      for (const el of $$('[data-host] [data-turn]', root)) {
        const box = el.getBoundingClientRect();
        if (box.bottom < -40 || box.top > innerHeight + 40) continue;
        const state = wake(el);
        state.angle = MIDDLE + (0.5 - (box.top + box.height / 2) / innerHeight) * 16;
        paint(el, state);
      }
    });
  };
  addEventListener('scroll', onScroll, { passive: true, signal });
}
