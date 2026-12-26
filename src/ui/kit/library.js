/**
 * Search and browse. Every card, guided design and practice set in one window, with progress
 * marks and the all / weak / due filter. Opens from the header, with "/" and with Cmd or Ctrl + K.
 */
import { progressKey } from '../../core/content.js';
import { href } from '../../core/router.js';
import { shortTitle, stripNumber } from '../model.js';
import { $, $$, esc, SYMBOL, touch } from './dom.js';
import { categoryLook, icon, moduleLook } from './icons.js';

const TABS = [
  { id: 'cards', label: 'Cards', kind: 'card', section: 'learn' },
  { id: 'guided', label: 'Guided', kind: 'guided', section: 'guided' },
  { id: 'practice', label: 'Practice', kind: 'practice', section: 'practice' },
];
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'weak', label: 'Weak' },
  { id: 'due', label: 'Due' },
];
const TAB_OF_SECTION = { learn: 'cards', review: 'cards', guided: 'guided', practice: 'practice' };

export function createLibrary({ index, store, session }) {
  const state = { tab: 'cards', query: '' };
  const entries = {
    cards: index.cards.map((c) => ({
      id: c.id,
      group: c.moduleId,
      title: c.title,
      words: `${c.moduleTitle} ${c.tldr ?? ''} ${c.hook ?? ''}`,
    })),
    guided: index.guided.map(designEntry),
    practice: index.practice.map(designEntry),
  };
  const groups = {
    cards: index.modules.map((m) => ({ id: m.id, title: m.title, icon: moduleLook(m.id).icon })),
    guided: index.categories.map((c) => ({ id: c.id, title: c.title, icon: categoryLook(c.id).icon })),
  };
  groups.practice = groups.guided;

  function designEntry(d) {
    const words = `${index.categoryById.get(d.category)?.title ?? ''} ${(d.tags ?? []).join(' ')}`;
    return { id: d.id, group: d.category, title: shortTitle(d.title), words };
  }

  const dialog = document.createElement('dialog');
  dialog.className = 'dialog library';
  dialog.setAttribute('aria-label', 'Search and browse');
  dialog.innerHTML = `<div class="lib-top">
      <label class="lib-find">${SYMBOL.find}<input type="search" autocomplete="off" spellcheck="false" aria-label="Search cards and designs"
        placeholder="Search ${index.cards.length} cards and ${index.guided.length} designs"></label>
      <button type="button" class="ib" data-close aria-label="Close">${SYMBOL.close}</button>
    </div>
    <div class="lib-bar">
      <div class="seg" role="group" aria-label="What to show">${TABS.map((t) => `<button type="button" data-tab="${t.id}">${t.label} <small></small></button>`).join('')}</div>
      <div class="seg" role="group" aria-label="Filter">${FILTERS.map((f) => `<button type="button" data-filter="${f.id}">${f.label}</button>`).join('')}</div>
    </div>
    <div class="lib-list" tabindex="-1"></div>`;
  document.body.append(dialog);
  const input = $('input', dialog);
  const list = $('.lib-list', dialog);

  const filter = () => store.get().ui.practiceFilter ?? 'all';

  /** Entries of a tab that pass the filter and the search, best match first. */
  function matches(tab) {
    const { kind } = TABS.find((t) => t.id === tab);
    const words = state.query.toLowerCase().split(/\s+/).filter(Boolean);
    const rank = (e) => {
      const title = e.title.toLowerCase();
      if (words.every((w) => title.includes(w))) return title.startsWith(words[0]) ? 0 : 1;
      return words.every((w) => `${title} ${e.words.toLowerCase()}`.includes(w)) ? 2 : -1;
    };
    const kept = entries[tab].filter((e) => {
      if (filter() === 'weak') return store.progressFor(progressKey(kind, e.id))?.weak;
      if (filter() === 'due') return store.isDue(progressKey(kind, e.id));
      return true;
    });
    if (!words.length) return kept;
    return kept
      .map((e) => ({ e, r: rank(e) }))
      .filter(({ r }) => r >= 0)
      .sort((a, b) => a.r - b.r)
      .map(({ e }) => e);
  }

  function row(entry, tab, note = '') {
    const { kind, section } = TABS.find((t) => t.id === tab);
    const key = progressKey(kind, entry.id);
    const progress = store.progressFor(key);
    const flag = store.isDue(key) ? 'Due' : progress?.weak ? 'Weak' : '';
    const here = TAB_OF_SECTION[session.route.section] === tab && session.route.id === entry.id;
    const steps =
      here && tab === 'guided'
        ? `<ol class="lib-steps">${index.guidedById
            .get(entry.id)
            .steps.map(
              (s, i) =>
                `<li><a href="${href('guided', entry.id, i + 1)}"${session.route.step === i + 1 ? ' aria-current="step"' : ''}>${esc(stripNumber(s.name))}</a></li>`,
            )
            .join('')}</ol>`
        : '';
    return `<li><a class="lib-row${progress ? ' y' : ''}" href="${href(section, entry.id)}"${here ? ' aria-current="page"' : ''}>
      <i aria-hidden="true">${progress ? SYMBOL.tick : ''}</i><span>${esc(entry.title)}${note ? `<small>${esc(note)}</small>` : ''}</span>
      ${progress ? '<span class="sr-only">reviewed</span>' : ''}${flag ? `<em>${flag}</em>` : ''}</a>${steps}</li>`;
  }

  function draw() {
    const found = Object.fromEntries(TABS.map((t) => [t.id, matches(t.id)]));
    // A search that only matches elsewhere moves to where its results are.
    if (state.query && !found[state.tab].length) state.tab = TABS.find((t) => found[t.id].length)?.id ?? state.tab;
    const { tab } = state;
    for (const b of $$('[data-tab]', dialog)) {
      b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
      $('small', b).textContent = found[b.dataset.tab].length;
    }
    for (const b of $$('[data-filter]', dialog)) b.setAttribute('aria-pressed', String(b.dataset.filter === filter()));
    const titleOf = new Map(groups[tab].map((g) => [g.id, g.title]));
    if (!found[tab].length) {
      const empty = state.query ? 'Nothing matches. Try a shorter word.' : `Nothing here is ${filter()} right now.`;
      list.innerHTML = `<p class="lib-none">${empty}</p>`;
    } else if (state.query) {
      list.innerHTML = `<ul>${found[tab].map((e) => row(e, tab, titleOf.get(e.group))).join('')}</ul>`;
    } else {
      list.innerHTML = groups[tab]
        .map((g) => {
          const items = found[tab].filter((e) => e.group === g.id);
          return items.length
            ? `<section data-group="${esc(g.id)}"><h3>${icon(g.icon)}${esc(g.title)}</h3><ul>${items.map((e) => row(e, tab)).join('')}</ul></section>`
            : '';
        })
        .join('');
    }
  }

  /** `group` scrolls to a module or category; without it the open item comes into view. */
  function open({ group } = {}) {
    if (dialog.open) return;
    state.tab = TAB_OF_SECTION[session.route.section] ?? 'cards';
    state.query = input.value = '';
    draw();
    dialog.showModal();
    const target = (group && $(`[data-group="${CSS.escape(group)}"]`, list)) || $('[aria-current="page"]', list);
    if (target) list.scrollTop = target.offsetTop - list.offsetTop - (group ? 0 : 90);
    else list.scrollTop = 0;
    (touch() ? list : input).focus();
  }

  input.addEventListener('input', () => {
    state.query = input.value.trim();
    draw();
    list.scrollTop = 0;
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('[data-close], .lib-list a')) return dialog.close();
    const button = event.target.closest('[data-tab], [data-filter]');
    if (!button) return;
    if (button.dataset.tab) state.tab = button.dataset.tab;
    else store.setUi({ practiceFilter: button.dataset.filter });
    draw();
    list.scrollTop = 0;
  });
  dialog.addEventListener('keydown', (event) => {
    const links = $$('.lib-list a', dialog);
    const at = links.indexOf(document.activeElement);
    if (event.key === 'Enter' && document.activeElement === input && links.length) {
      event.preventDefault();
      links[0].click();
    } else if (event.key === 'ArrowDown' && links.length) {
      event.preventDefault();
      links[Math.min(at + 1, links.length - 1)].focus();
    } else if (event.key === 'ArrowUp' && links.length) {
      event.preventDefault();
      (at > 0 ? links[at - 1] : input).focus();
    }
  });

  return { open, close: () => dialog.close() };
}
