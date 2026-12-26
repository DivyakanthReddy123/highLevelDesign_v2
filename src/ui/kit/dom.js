/** Small DOM helpers shared by both designs. */
import { escapeHtml } from '../../lib/text.js';

export const esc = escapeHtml;
export const $ = (selector, el = document) => el.querySelector(selector);
export const $$ = (selector, el = document) => [...el.querySelectorAll(selector)];

/** True when the learner asked their system for less motion. Every animation checks this first. */
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** True when a page change may be animated: motion is welcome and the page is really on screen. */
export const moving = () => !still() && document.visibilityState === 'visible';

/** Touch screens have no hover, so tips and pointer effects stay off there. */
export const touch = () => matchMedia('(hover: none)').matches;

/** Escaped text whose short hyphenated words ("cache-aside") never break across lines. For headings. */
export const heading = (text) =>
  esc(text).replace(/[\w’']+(?:-[\w’']+)+/g, (word) => (word.length < 22 ? `<span class="nb">${word}</span>` : word));

/** Width of the last line of text in an element, so a stroke can end where the words end. */
export function lastLineWidth(el) {
  const range = document.createRange();
  range.selectNodeContents(el);
  const rects = [...range.getClientRects()].filter((r) => r.width > 1);
  if (!rects.length) return el.offsetWidth;
  const bottom = Math.max(...rects.map((r) => r.bottom));
  const last = rects.filter((r) => r.bottom > bottom - 8);
  return Math.max(...last.map((r) => r.right)) - Math.min(...last.map((r) => r.left));
}

const svg = (body, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true"${extra}>${body}</svg>`;

/** Line symbols for controls. Pictures of topics live in icons.js. */
export const SYMBOL = Object.freeze({
  find: svg('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>'),
  sun: svg(
    '<circle cx="12" cy="12" r="4.2"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
  ),
  moon: svg('<path d="M20 14.2A8.2 8.2 0 0 1 9.8 4 8.2 8.2 0 1 0 20 14.2Z"/>'),
  tools: svg('<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>'),
  board: svg('<path d="m12 4 9 5-9 5-9-5Z"/><path d="m3 14 9 5 9-5"/>'),
  deck: svg('<rect x="8" y="4" width="12" height="15" rx="2.6"/><path d="M5 7.4 4.2 8a2 2 0 0 0-.7 1.8l1.2 8.8a2 2 0 0 0 2.2 1.7l1-.1"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  right: svg('<path d="M4 12h15M13 6l6 6-6 6"/>'),
  left: svg('<path d="M20 12H5M11 6l-6 6 6 6"/>'),
  up: svg('<path d="M12 20V5M6 11l6-6 6 6"/>'),
  down: svg('<path d="M12 4v15M6 13l6 6 6-6"/>'),
  tick: svg('<path class="tk" d="M4 13.2 9.6 18.6 20.5 5.4"/>'),
});
