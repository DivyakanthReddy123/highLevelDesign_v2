/**
 * Button movements. Each one answers the pointer once and then rests; nothing loops.
 * Markup asks for one with data-btn="key | cube | flood | magnet".
 */
import { gsap } from './gsap.js';
import { $, $$, still } from './dom.js';

const KEY_TRAVEL = 7;

/** Center of an element, for buttons reached with the keyboard instead of the pointer. */
const middle = (el) => {
  const box = el.getBoundingClientRect();
  return { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 };
};

const kinds = {
  /** A real key: it has a side, travels down and springs back. */
  key(el) {
    const cap = $('.cap', el);
    gsap.set(cap, { y: -KEY_TRAVEL });
    const to = (y, duration, ease) => gsap.to(cap, { y, duration, ease, overwrite: true });
    const press = () => to(-1, 0.09, 'power2.out');
    const release = () => to(-KEY_TRAVEL, 0.7, 'elastic.out(1,.38)');
    el.addEventListener('pointerenter', () => to(-KEY_TRAVEL + 2, 0.25, 'power2.out'));
    el.addEventListener('pointerdown', press);
    el.addEventListener('pointerup', release);
    el.addEventListener('pointerleave', release);
    el.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && press());
    el.addEventListener('keyup', release);
  },

  /** Leans toward the pointer and springs home. */
  magnet(el) {
    const label = $('.lb', el);
    const follow = (target, prop, duration) => gsap.quickTo(target, prop, { duration, ease: 'power3' });
    const [x, y] = [follow(el, 'x', 0.5), follow(el, 'y', 0.5)];
    const [labelX, labelY] = [follow(label, 'x', 0.35), follow(label, 'y', 0.35)];
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const at = middle(el);
      const dx = e.clientX - at.clientX;
      const dy = e.clientY - at.clientY;
      x(dx * 0.22);
      y(dy * 0.34);
      labelX(dx * 0.1);
      labelY(dy * 0.16);
    });
    el.addEventListener('pointerleave', () =>
      gsap.to([el, label], { x: 0, y: 0, duration: 0.95, ease: 'elastic.out(1,.36)', overwrite: true }),
    );
    el.addEventListener('pointerdown', () => gsap.fromTo(el, { scale: 0.95 }, { scale: 1, duration: 0.6, ease: 'elastic.out(1,.4)' }));
  },

  /** Color floods in from where the pointer enters and drains where it leaves. */
  flood(el) {
    const water = document.createElement('i');
    water.className = 'fl';
    water.setAttribute('aria-hidden', 'true');
    el.prepend(water);
    gsap.set(water, { scale: 0 });
    const go = ({ clientX, clientY }, scale) => {
      const box = el.getBoundingClientRect();
      const x = clientX - box.left;
      const y = clientY - box.top;
      const reach = 2 * Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y));
      gsap.set(water, { left: x, top: y, width: reach, height: reach, xPercent: -50, yPercent: -50 });
      gsap.to(water, { scale, duration: 0.5, ease: scale ? 'power2.out' : 'power2.in', overwrite: true });
      el.classList.toggle('in', scale > 0);
    };
    el.addEventListener('pointerenter', (e) => e.pointerType !== 'touch' && go(e, 1.04));
    el.addEventListener('pointerleave', (e) => go(e, 0));
    el.addEventListener('focus', () => el.matches(':focus-visible') && go(middle(el), 1.04));
    el.addEventListener('blur', () => go(middle(el), 0));
  },

  /** Turns over to show one more useful thing. */
  cube(el) {
    const cube = $('.cube', el);
    const turn = (rotationX) => gsap.to(cube, { rotationX, duration: 0.6, ease: 'back.out(1.5)', overwrite: true });
    el.addEventListener('pointerenter', (e) => e.pointerType !== 'touch' && turn(90));
    el.addEventListener('pointerleave', () => turn(0));
    el.addEventListener('focus', () => el.matches(':focus-visible') && turn(90));
    el.addEventListener('blur', () => turn(0));
    el.addEventListener('pointerdown', () => gsap.fromTo(el, { scale: 0.96 }, { scale: 1, duration: 0.5, ease: 'back.out(3)' }));
  },
};

const ready = new WeakSet();

/** Brings every new button under `root` to life. With reduced motion they stay plain buttons. */
export function buttons(root) {
  if (still()) return;
  for (const el of $$('[data-btn]', root)) {
    if (ready.has(el)) continue;
    ready.add(el);
    kinds[el.dataset.btn]?.(el);
  }
}
