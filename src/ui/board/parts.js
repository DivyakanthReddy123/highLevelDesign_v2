/** Small pieces of markup the map and the notes share. */
import { esc } from '../kit/dom.js';
import { icon } from '../kit/icons.js';
import { SLAB } from './iso.js';

/** A keycap. With `href` it is a link, otherwise a button; `attrs` adds data attributes. `tone` is a color family or "n". */
export function key(label, tone, { href = '', attrs = '' } = {}) {
  const cap = `<span class="cap">${label}</span>`;
  return href
    ? `<a class="k ${tone}" data-btn="key" href="${href}" ${attrs}>${cap}</a>`
    : `<button type="button" class="k ${tone}" data-btn="key" ${attrs}>${cap}</button>`;
}

/** One object on its platform. */
export const stand = (name) => `<div class="pic"><span class="tl">${SLAB}</span><span class="ob">${icon(name, 'map')}</span></div>`;

/** The column beside the notes: where you are, and the stops of this module, design or question set. */
export function place({ picture, title, label, stops }) {
  const row = ({ text, href, done, here }) =>
    href
      ? `<a href="${href}"${done ? ' class="y"' : ''}${here ? ' aria-current="page"' : ''}>${esc(text)}</a>`
      : `<span class="at${done ? ' y' : ''}"${here ? ' aria-current="step"' : ''}>${esc(text)}</span>`;
  return `<aside class="place">${stand(picture)}<div><h2>${esc(title)}</h2>
    <nav aria-label="${label}"><ul class="line">${stops.map((s) => `<li>${row(s)}</li>`).join('')}</ul></nav></div></aside>`;
}
