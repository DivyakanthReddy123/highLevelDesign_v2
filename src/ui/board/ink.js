/** Marker strokes: underlines, loops and strike-throughs drawn over the notes. */
import { gsap } from '../kit/gsap.js';
import { lastLineWidth, moving } from '../kit/dom.js';

const NS = 'http://www.w3.org/2000/svg';

/** A slightly wavy line, `width` pixels long. */
export function wave(width) {
  const a = Math.min(1, width / 150);
  return `M2 ${6 + a}C${width * 0.22} ${6 - 4 * a} ${width * 0.4} ${6 + 4 * a} ${width * 0.62} ${6 - a}S${width * 0.9} ${6 - 2 * a} ${width - 2} ${6 + 2 * a}`;
}

/** A loop around a box, a little more than once around, the way you circle something by hand. */
export function loop(width, height) {
  const points = Array.from({ length: 65 }, (_, i) => {
    const turn = -2.5 + (i / 64) * 7;
    const grow = 1 + 0.018 * (i / 64);
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const x = width / 2 + (width / 2) * grow * Math.sign(c) * Math.abs(c) ** 0.42;
    const y = height / 2 + (height / 2) * grow * Math.sign(s) * Math.abs(s) ** 0.62 + 2 * Math.sin(turn * 1.7);
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  return `M${points.join('L')}`;
}

/** Draws a stroke over `el`. With `quick` it is simply there. */
export function ink(el, d, { color = 'var(--c)', width = 4, x = 0, y = 0, duration = 0.6, delay = 0, quick = false } = {}) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'scr');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = `left:${x}px;top:${y}px;width:1px;height:1px;stroke:${color};stroke-width:${width}`;
  svg.innerHTML = `<path d="${d}"/>`;
  el.append(svg);
  if (!quick && moving()) gsap.from(svg.firstChild, { drawSVG: 0, duration, delay, ease: 'power2.inOut' });
}

/** Underlines the last line of a title. Drawing it again replaces the old line, after fonts or sizes changed. */
export function underline(el, options) {
  if (!el) return;
  el.querySelector('.scr')?.remove();
  ink(el, wave(Math.min(el.offsetWidth, lastLineWidth(el) + 4)), { y: el.offsetHeight + 2, width: 5, duration: 0.7, ...options });
}
