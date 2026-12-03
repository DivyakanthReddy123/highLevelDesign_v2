/**
 * Shared view fragments. Every function returns an HTML string; all content
 * is escaped with `esc` at the point of interpolation.
 */
import { escapeHtml as esc } from '../lib/text.js';
import { href } from '../core/router.js';
import { progressKey } from '../core/content.js';
import { NAV, DIFFICULTY_LABELS } from '../config.js';
import { formatDue } from '../lib/dates.js';

export { esc };

const pad2 = (n) => String(n).padStart(2, '0');

export function topbar({ route, store, index }) {
  const m = store.metrics(index.cards.map((c) => progressKey('card', c.id)));
  const active = route.section === 'review' ? 'learn' : route.section;
  return `<header class="topbar">
    <div class="brand"><a class="brand-link" href="${href('home')}" aria-label="HLD Mastery home"><span class="logo" aria-hidden="true">✦</span><span>HLD Mastery</span></a></div>
    <nav class="nav" aria-label="Sections">
      ${NAV.map((n) => `<a class="nav-link${active === n.section ? ' active' : ''}" href="${href(n.section)}"${active === n.section ? ' aria-current="page"' : ''}>${n.label}</a>`).join('')}
      <button type="button" class="nav-link" data-action="toggle-tools" aria-haspopup="dialog">Tools</button>
      <div class="streak" aria-label="Your progress"><span class="flame" aria-hidden="true">●</span><span>${m.streak}-day streak</span><span>${m.accuracy}% recall</span><span>${m.reviewed} / ${m.total} cards</span></div>
    </nav>
  </header>`;
}

export function badges(item, extra = '') {
  const difficulty = item.difficulty ?? 'medium';
  return `<div class="badges"><span class="badge ${esc(difficulty)}">${esc(DIFFICULTY_LABELS[difficulty] ?? difficulty)}</span>${extra}</div>`;
}

/** Title block with a dash strip. `dash` = { total, current, done[] } (1-based current). */
export function titleBlock({ item, kicker, counter, dash }) {
  const total = Math.max(1, dash?.total ?? 1);
  const bars = Array.from({ length: total }, (_, i) => {
    const cls = i + 1 === dash?.current ? 'hot' : dash?.done?.[i] ? 'done' : '';
    return `<i class="${cls}"></i>`;
  }).join('');
  return `<div class="learn-title">
    <div>
      ${badges(item, kicker ? `<span class="badge blue">${esc(kicker)}</span>` : '')}
      <h1 tabindex="-1">${esc(item.title)}</h1>
      <div class="title-dash progress-dash" aria-hidden="true">${bars}</div>
    </div>
    <div class="card-count">${esc(counter)}</div>
  </div>`;
}

export function row(label, html, accent = false) {
  if (!html) return '';
  return `<div class="row"><div class="label${accent ? ' orange' : ''}">${label}</div><p class="copy">${html}</p></div>`;
}

export function refList(index, refs = []) {
  if (!refs.length) return '';
  return `<h4>Read more</h4><ul class="ref-list">${index
    .sortedRefs(refs)
    .map((r) => {
      const f = index.formatRef(r);
      if (!f.source) return `<li>${esc(f.text)}</li>`;
      return `<li><b>${esc(f.source)}</b> ${esc(f.chapter)}${f.section ? `<span class="ref-sec">${esc(f.section)}</span>` : ''}</li>`;
    })
    .join('')}</ul>`;
}

export function sessionBox({ store, index }) {
  const m = store.metrics(index.cards.map((c) => progressKey('card', c.id)));
  return `<h4>Session</h4><p>Cards reviewed · ${m.reviewed} / ${m.total}<br>Recall · ${m.accuracy}%<br>Due now · ${m.due}<br>Streak · ${m.streak} day${m.streak === 1 ? '' : 's'}</p>`;
}

export function nextReviewLine(progress) {
  return progress?.nextReviewAt ? `Next review ${esc(formatDue(progress.nextReviewAt))}` : 'Not reviewed yet';
}

// ---- Left navigation panels -------------------------------------------------------------

function learnPanel({ index, store, current }) {
  const openGroups = store.get().ui.openGroups ?? {};
  const groups = index.modules
    .map((module, i) => {
      const active = current?.moduleId === module.id;
      const open = active || Boolean(openGroups[module.id]);
      const done = module.cards.filter((c) => store.progressFor(progressKey('card', c.id))).length;
      const children = open
        ? `<div class="topic-cards">${module.cards
            .map((card, ci) => {
              const isActive = current?.id === card.id;
              const reviewed = Boolean(store.progressFor(progressKey('card', card.id)));
              return `<a class="path-child${isActive ? ' active' : ''}" href="${href('learn', card.id)}"${isActive ? ' aria-current="page"' : ''}><span>${pad2(ci + 1)}</span><span>${esc(card.title)}</span><span>${reviewed ? '<b class="check" aria-label="reviewed">✓</b>' : isActive ? '<i class="current-dot"></i>' : ''}</span></a>`;
            })
            .join('')}</div>`
        : '';
      return `<div class="topic-group${active ? ' active' : ''}">
        <button type="button" class="topic-group-head" data-action="toggle-group" data-group="${esc(module.id)}" aria-expanded="${open}">
          <span class="topic-num">${pad2(i + 1)}</span><span class="topic-name">${esc(module.title)}</span><span class="topic-progress">${done}/${module.cards.length}</span><span class="topic-caret" aria-hidden="true">${open ? '⌄' : '›'}</span>
        </button>${children}</div>`;
    })
    .join('');
  const due = store.metrics(index.cards.map((c) => progressKey('card', c.id))).due;
  return `<div class="path-head"><h4>Learning path</h4><span>${index.cards.length} cards</span></div>
    ${due ? `<a class="review-link" href="${href('review')}">Review ${due} due card${due === 1 ? '' : 's'} →</a>` : ''}
    <div class="path-list">${groups}</div>`;
}

function designPanel({ index, store, current, section, route }) {
  const items = section === 'guided' ? index.guided : index.practice;
  const filter = section === 'practice' ? (store.get().ui.practiceFilter ?? 'all') : 'all';
  const kind = section;
  const visible = items.filter((item) => {
    if (filter === 'all') return true;
    const p = store.progressFor(progressKey(kind, item.id));
    if (filter === 'weak') return p?.weak;
    if (filter === 'due') return store.isDue(progressKey(kind, item.id));
    return true;
  });
  const filters =
    section === 'practice'
      ? `<div class="practice-tools" role="group" aria-label="Filter practice sets">${['all', 'weak', 'due']
          .map(
            (f) =>
              `<button type="button" class="mini-filter${filter === f ? ' active' : ''}" data-action="practice-filter" data-filter="${f}" aria-pressed="${filter === f}">${f[0].toUpperCase() + f.slice(1)}</button>`,
          )
          .join('')}</div>`
      : '';
  const groups = index.categories
    .map((cat) => {
      const inCat = visible.filter((d) => d.category === cat.id);
      if (!inCat.length) return '';
      return `<div class="design-group"><div class="design-group-title">${esc(cat.title)}</div>${inCat
        .map((item) => {
          const isActive = current?.id === item.id;
          const p = store.progressFor(progressKey(kind, item.id));
          const steps =
            isActive && section === 'guided'
              ? `<ol class="step-index">${item.steps
                  .map(
                    (s, si) =>
                      `<li><a class="${route.step === si + 1 ? 'active' : ''}" href="${href('guided', item.id, si + 1)}">${esc(stripNumber(s.name))}</a></li>`,
                  )
                  .join('')}</ol>`
              : '';
          return `<a class="path-item${isActive ? ' active' : ''}" href="${href(section, item.id)}"${isActive ? ' aria-current="page"' : ''}><span>${pad2(item.index + 1)}</span><span>${esc(shortTitle(item.title))}</span><span>${p ? '<b class="check" aria-label="done">✓</b>' : isActive ? '<i class="current-dot"></i>' : ''}</span></a>${steps}`;
        })
        .join('')}</div>`;
    })
    .join('');
  const label = section === 'guided' ? 'Guided designs' : 'Practice sets';
  return `<div class="path-head"><h4>${label}</h4><span>${items.length}</span></div>${filters}<div class="path-list">${groups || '<p class="copy small">Nothing matches this filter yet.</p>'}</div>`;
}

export const stripNumber = (name) => String(name ?? '').replace(/^\s*\d+\.\s*/, '');
export const shortTitle = (title) => String(title ?? '').replace(/^Design (an? )?/i, '');

export function pathPanel(ctx, current) {
  const { route } = ctx;
  if (route.section === 'learn' || route.section === 'review') return learnPanel({ ...ctx, current });
  return designPanel({ ...ctx, current, section: route.section });
}

export function mobilePath(ctx, current) {
  const open = Boolean(ctx.session.mobilePanelOpen);
  const label = { learn: 'Learning path', review: 'Learning path', guided: 'Guided designs', practice: 'Practice sets' }[ctx.route.section];
  return `<div class="mobile-menu${open ? ' open' : ''}">
    <button type="button" class="mobile-toggle" data-action="toggle-mobile-panel" aria-expanded="${open}"><span>${esc(label)}</span><span>${open ? 'Hide' : 'Show'}</span></button>
    ${open ? `<div class="mobile-path">${pathPanel(ctx, current)}</div>` : ''}
  </div>`;
}

export function layout(ctx, { current, main, right }) {
  return `<div class="learn-layout">
    <aside class="side" aria-label="Navigation">${pathPanel(ctx, current)}</aside>
    <main class="learn-main" id="main">${mobilePath(ctx, current)}${main}
      <div class="footer-note">Original explanations and diagrams. Book references point to the chapter where each idea is covered in depth.</div>
    </main>
    <aside class="side right" aria-label="Related"><div class="session">${right}</div></aside>
  </div>`;
}
