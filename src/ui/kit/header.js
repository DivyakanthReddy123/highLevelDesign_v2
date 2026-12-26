/** The header both designs share: brand, sections, search, the design switch, theme and progress. */
import { NAV } from '../../config.js';
import { href } from '../../core/router.js';
import { $, $$, SYMBOL } from './dom.js';
import { icon } from './icons.js';
import { DESIGNS, design, theme } from './looks.js';

/** `home` names the first section, `extra` is markup inside the navigation. */
export function header({ home, extra = '' }) {
  const link = (section, label) => `<a href="${href(section)}" data-section="${section}">${label}</a>`;
  return `<header class="bar">
    <a class="brand" href="${href('home')}" aria-label="HLD Mastery, home">${icon('mark')}<span>HLD Mastery</span></a>
    <nav class="tabs" aria-label="Sections">${link('home', home)}${NAV.map((n) => link(n.section, n.label)).join('')}${extra}</nav>
    <div class="tools">
      <button type="button" class="ib" data-action="library" aria-label="Search and browse" title="Search and browse ( / )">${SYMBOL.find}</button>
      <div class="swap" role="group" aria-label="Design">${DESIGNS.map(
        (d) =>
          `<button type="button" data-action="design" data-design="${d.id}" aria-pressed="${d.id === design()}" aria-label="${d.label} design" title="${d.label} design">${SYMBOL[d.id]}<span>${d.label}</span></button>`,
      ).join('')}</div>
      <button type="button" class="ib" data-action="theme"></button>
      <button type="button" class="ib" data-action="tools" aria-label="Your progress" title="Your progress">${SYMBOL.tools}</button>
    </div>
  </header>`;
}

/** Marks the open section. A review belongs to Learn. */
export function markSection(root, section) {
  const active = section === 'review' ? 'learn' : section;
  for (const a of $$('.tabs a', root)) {
    if (a.dataset.section === active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  return $(`.tabs [data-section="${active}"]`, root);
}

/** The theme button shows what a press gives you. */
export function paintThemeButton(root) {
  const button = $('[data-action="theme"]', root);
  const next = theme() === 'dark' ? 'light' : 'dark';
  button.innerHTML = next === 'light' ? SYMBOL.sun : SYMBOL.moon;
  button.setAttribute('aria-label', `Switch to ${next}`);
  button.title = `Switch to ${next}`;
}
