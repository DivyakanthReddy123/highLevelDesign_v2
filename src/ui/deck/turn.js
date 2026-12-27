/**
 * How the objects of the Deck move. At rest an object is one still picture. It looks to the side when the
 * page goes on, looks around when something is done, and follows the pointer.
 */
import { gsap } from '../kit/gsap.js';
import { $, moving, still, touch } from '../kit/dom.js';
import { createTurntable, LAST, MIDDLE, nextFrame } from './turntable.js';

const OBJECT = '[data-turn]:not(.gone)';
const PAUSE = 120; // ms without a move, then the pointer rests
const KEEP = 20_000; // ms without a movement, then the pictures are dropped from memory
const LARGEST = 1440; // px, the size of the pictures
const BACK = { angle: MIDDLE, duration: 1.3, ease: 'elastic.out(1,.55)' };

const pose = { angle: MIDDLE };
let table; // one is enough, because only one object moves at a time
let held = null; // the object on it: { el, size, loaded }. The size is in real pixels, and loaded resolves to true when it can turn
let movement = null;
let wish = null; // the steps that were asked for last
let idle = 0;

/** Half of the angles do on touch screens, which are small, and for learners who want to save data. */
const fine = () => !touch() && !navigator.connection?.saveData;

/** The width of an object in real pixels, also while it is flying in and looks smaller. */
const pixels = (el) => Math.min(LARGEST, Math.round(el.offsetWidth * devicePixelRatio));

/** Gets the pictures of an object and lets the turntable take the place of its still picture. */
async function place(one) {
  await nextFrame(); // the page itself comes first
  if (one !== held) return false;
  table ??= createTurntable(putAway);
  if (!table) return false;
  const before = table.canvas.parentElement;
  one.size = pixels(one.el);
  const there = await table.load(one.el.dataset.turn, one.size);
  // At home, the object before may still be flying off with the canvas.
  while (there && before?.matches('.gone') && before.isConnected) await nextFrame();
  if (!there || one !== held) return false;
  before?.classList.remove('turning');
  one.el.append(table.canvas);
  one.el.classList.add('turning');
  table.show(pose.angle);
  return true;
}

/** Moves an object step by step, as soon as its pictures are there. Only the last wish counts. */
async function turn(el, ...steps) {
  wish = steps;
  clearTimeout(idle);
  idle = setTimeout(rest, KEEP);
  if (el !== held?.el) {
    movement?.kill();
    held = { el, size: 0, loaded: null };
    pose.angle = MIDDLE;
  }
  held.loaded ??= place(held);
  if (!(await held.loaded) || wish !== steps) return;
  movement?.kill();
  movement = gsap.timeline({ onUpdate: () => table.show(pose.angle) });
  for (const step of steps) movement.to(pose, step);
}

/** Drops the pictures from memory. The object stays as it is, and the next movement gets them again. */
function rest() {
  movement?.progress(1);
  movement = null;
  table?.clear();
  if (held) held.loaded = null;
}

/** Goes back to the still picture, which is sharp at every size. The next movement starts from the beginning. */
function putAway() {
  clearTimeout(idle);
  rest();
  held?.el.classList.remove('turning');
  table?.close();
  table = held = null;
}

/** A look to the side and back, when the page goes on. `direction` is 1 or -1. */
export function glance(el, direction = 1) {
  if (!el || !moving()) return;
  turn(el, { angle: direction > 0 ? LAST - 1 : 1, duration: 0.32, ease: 'power2.out' }, BACK);
}

/** A full look around, when something is done. */
export function spin(el) {
  if (!el || !moving()) return;
  turn(
    el,
    { angle: 0, duration: 0.35, ease: 'power2.inOut' },
    { angle: LAST, duration: 0.6, ease: 'power2.inOut' },
    { angle: MIDDLE, duration: 1.2, ease: 'elastic.out(1,.5)' },
  );
}

/** Turns the object inside a [data-host] with the pointer, or with the page as it scrolls on touch screens. */
export function followPointer(root, signal) {
  signal.addEventListener('abort', putAway);
  if (still()) return;
  document.addEventListener('visibilitychange', () => document.hidden && putAway(), { signal });
  addEventListener('resize', () => held?.el.isConnected && pixels(held.el) !== held.size && putAway(), { signal });

  let host = null;
  let stop = NaN; // where the object came to rest
  let timer = 0;

  /** When the pointer rests, the object goes on to the nearest angle it has a picture of: nothing is sharper. */
  function follow(el, to) {
    const goal = Math.min(LAST, Math.max(0, to));
    if (Math.abs(goal - stop) < 0.6) return;
    stop = NaN;
    turn(el, { angle: goal, duration: 0.7, ease: 'power3.out' });
    if (fine()) held.loaded.then((there) => there && table?.refine());
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (el !== held?.el) return; // another object has come since
      stop = fine() ? Math.round(goal) : 2 * Math.round(goal / 2);
      turn(el, { angle: stop, duration: 0.6, ease: 'power3.out' });
    }, PAUSE);
  }
  function leave() {
    clearTimeout(timer);
    stop = NaN;
    const el = host && $(OBJECT, host);
    host = null;
    if (el) turn(el, BACK);
  }

  root.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'touch') return;
      const over = event.target.closest?.('[data-host]') ?? null;
      if (over !== host) leave();
      host = over;
      const el = host && $(OBJECT, host);
      if (!el) return;
      const { left, width } = host.getBoundingClientRect();
      follow(el, LAST * (0.04 + (0.92 * (event.clientX - left)) / width));
    },
    { passive: true, signal },
  );
  root.addEventListener('pointerleave', leave, { signal });
  if (!touch()) return;
  let frame = 0;
  const onScroll = () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      const el = $(`[data-host] ${OBJECT}`, root);
      if (!el) return;
      const { top, bottom } = el.getBoundingClientRect();
      if (bottom > -40 && top < innerHeight + 40) follow(el, MIDDLE + (0.5 - (top + bottom) / 2 / innerHeight) * 16);
    });
  };
  addEventListener('scroll', onScroll, { passive: true, signal });
}
