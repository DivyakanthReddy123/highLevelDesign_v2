/**
 * The two designs and the light and dark theme. assets/boot.js applies the saved choice before
 * the first paint; this module changes it later and animates the change.
 */
import { moving } from './dom.js';
import { gsap } from './gsap.js';

export const DESIGNS = Object.freeze([
  { id: 'board', label: 'Board' },
  { id: 'deck', label: 'Deck' },
]);

const root = document.documentElement;
const systemDark = matchMedia('(prefers-color-scheme: dark)');

export const design = () => root.dataset.design;
export const theme = () => root.dataset.theme;
export const applyLook = (ui) => window.hldLook.apply(ui);

const atMost = (limit, promise) => Promise.race([promise, new Promise((done) => setTimeout(done, limit))]).catch(() => {});

/** Resolves when the design's fonts are here, or after `limit` ms so a slow network never holds the page. */
export const fontsReady = (name, limit = 900) => atMost(limit, window.hldLook.fonts(name));

/** Resolves when the design's stylesheet is here. Pages are measured while they are drawn, so nothing is drawn before. */
export function stylesReady(name, limit = 4000) {
  const link = document.querySelector(`link[data-for="${name}"]`);
  return link.sheet ? Promise.resolve() : atMost(limit, new Promise((done) => link.addEventListener('load', done, { once: true })));
}

/** Colors the browser's own bars like the top of the page. */
export const paintBrowserBar = (color) => document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);

/** Runs `then` when the computer changes between light and dark. */
export const onSystemTheme = (then) => systemDark.addEventListener('change', then);

const canBlend = () => Boolean(document.startViewTransition) && moving();

/** One still picture of the page fades into the next one. */
export function fade(change) {
  if (canBlend()) document.startViewTransition(change);
  else change();
}

/** The new page opens as a circle that starts at the switch. */
export function reveal(change, { x, y }) {
  if (!canBlend()) return change();
  root.classList.add('revealing');
  const blend = document.startViewTransition(change);
  const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const circle = (r) => `circle(${Math.round(r)}px at ${Math.round(x)}px ${Math.round(y)}px)`;
  blend.ready
    .then(() =>
      root.animate(
        { clipPath: [circle(0), circle(reach)] },
        { duration: 800, easing: 'cubic-bezier(.6,0,.2,1)', pseudoElement: '::view-transition-new(root)' },
      ),
    )
    .catch(() => {});
  blend.finished.finally(() => root.classList.remove('revealing'));
}

/** Stops every running animation, before one design makes room for the other. */
export const stopMotion = () => gsap.globalTimeline.getChildren(true, true, true).forEach((tween) => tween.kill());
