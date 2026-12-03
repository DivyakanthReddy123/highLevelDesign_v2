/**
 * App controller: resolves the route, renders the current view and handles
 * user intent through one delegated click listener (`data-action` attributes).
 * Navigation uses real links and the hash router, so back/forward, reload and
 * shared URLs all land on the same screen.
 */
import { parseHash, href } from '../core/router.js';
import { progressKey } from '../core/content.js';
import { ratingFromScore, RATINGS } from '../core/scheduler.js';
import { analyzeAnswer } from '../lib/text.js';
import { topbar } from './components.js';
import { homeView } from './views/home.js';
import { learnView, reviewView } from './views/learn.js';
import { guidedView } from './views/guided.js';
import { practiceView } from './views/practice.js';
import { toolsDialog } from './views/tools.js';

export function createApp({ root, index, store, app, win = window }) {
  const session = {
    route: parseHash(win.location.hash),
    quiz: new Map(), // cardId -> { selected, revealed }
    drafts: new Map(), // "setId:q" -> text
    feedback: new Map(), // "setId:q" -> analysis
    reviewQueue: null,
    reviewPosition: 0,
    toolsOpen: false,
    mobilePanelOpen: false,
    flash: '',
  };

  const ctx = () => ({ index, store, session, route: session.route, app });

  // ---- Route resolution ------------------------------------------------------------------
  /** Last visited id for a section if it still exists, otherwise the first item. */
  function fallbackId(section, map, list) {
    const last = store.get().lastVisited[section];
    return last && map.has(last) ? last : list[0].id;
  }

  function resolve() {
    const { section, id } = session.route;
    if (section === 'learn') {
      const card = index.cardById.get(id);
      if (!card) return redirect(href('learn', fallbackId('learn', index.cardById, index.cards)));
      return { view: () => learnView(ctx(), card), visit: ['learn', card.id] };
    }
    if (section === 'review') {
      if (!session.reviewQueue) {
        session.reviewQueue = index.cards.filter((c) => store.isDue(progressKey('card', c.id))).map((c) => c.id);
        session.reviewPosition = 0;
      }
      return { view: () => reviewView(ctx()) };
    }
    if (section === 'guided' || section === 'practice') {
      const map = section === 'guided' ? index.guidedById : index.practiceById;
      const list = section === 'guided' ? index.guided : index.practice;
      const item = map.get(id);
      if (!item) return redirect(href(section, fallbackId(section, map, list)));
      const total = section === 'guided' ? item.steps.length : item.stages.length;
      if (session.route.step > total) return redirect(href(section, item.id, total));
      const view = section === 'guided' ? () => guidedView(ctx(), item) : () => practiceView(ctx(), item);
      return { view, visit: [section, item.id, session.route.step] };
    }
    if (section === 'not-found') return { view: notFound };
    return { view: () => homeView(ctx()) };
  }

  /** Replace the current history entry; the resulting hashchange renders the target. */
  function redirect(target) {
    win.location.replace(target);
    return null;
  }

  function notFound() {
    return `<main id="main" class="learn-main"><div class="learn-title"><div><h1 tabindex="-1">Page not found</h1></div></div>
      <p class="copy" style="margin-top:20px">That link does not match any card or design. It may have been renamed.</p>
      <div class="actions"><a class="primary" href="${href('home')}">Go home</a><a class="ghost" href="${href('learn')}">Open the learning path</a></div></main>`;
  }

  // ---- Rendering -------------------------------------------------------------------------
  function render({ focusHeading = false } = {}) {
    const resolved = resolve();
    if (!resolved) return; // redirected; hashchange will render
    if (resolved.visit) store.markVisited(...resolved.visit);
    root.innerHTML = `<div class="shell">${topbar(ctx())}${toolsDialog(ctx())}${resolved.view()}</div>${session.route.section !== 'home' ? '<button type="button" class="back-top" data-action="back-top" aria-label="Back to top">↑</button>' : ''}`;
    if (focusHeading) root.querySelector('h1')?.focus({ preventScroll: true });
  }

  function onRouteChange() {
    const prev = session.route;
    session.route = parseHash(win.location.hash);
    if (session.route.section !== 'review') session.reviewQueue = null;
    session.mobilePanelOpen = false;
    const sameItem = prev.section === session.route.section && prev.id === session.route.id;
    if (!sameItem || prev.step !== session.route.step) win.scrollTo({ top: 0 });
    render({ focusHeading: !sameItem });
  }

  // ---- Actions ---------------------------------------------------------------------------
  function currentCard() {
    if (session.route.section === 'learn') return index.cardById.get(session.route.id);
    if (session.route.section === 'review') return index.cardById.get(session.reviewQueue?.[session.reviewPosition]);
    return null;
  }

  function choose(choiceIndex) {
    const card = currentCard();
    if (!card?.quiz) return;
    const state = session.quiz.get(card.id) ?? { selected: null, revealed: false };
    if (state.selected !== null) return;
    const correct = choiceIndex === card.quiz.answer;
    session.quiz.set(card.id, { selected: choiceIndex, revealed: true });
    store.recordReview(progressKey('card', card.id), {
      rating: correct ? 'good' : 'again',
      score: correct ? 1 : 0,
      tags: [card.moduleTitle],
      title: card.title,
    });
    render();
  }

  function rate(ratingId) {
    const card = currentCard();
    if (!card) return;
    const pkey = progressKey('card', card.id);
    const answeredNow = session.quiz.get(card.id)?.selected != null;
    if (answeredNow) store.amendRating(pkey, ratingId);
    else {
      const score = RATINGS.find((r) => r.id === ratingId)?.score ?? 0.5;
      store.recordReview(pkey, { rating: ratingId, score, tags: [card.moduleTitle], title: card.title });
    }
    session.quiz.delete(card.id);
    if (session.route.section === 'review') {
      session.reviewPosition += 1;
      win.scrollTo({ top: 0 });
      render({ focusHeading: true });
      return;
    }
    const next = index.cards[card.globalIndex + 1];
    if (next) win.location.hash = href('learn', next.id);
    else render();
  }

  function finishGuided() {
    const design = index.guidedById.get(session.route.id);
    if (!design) return;
    store.recordReview(progressKey('guided', design.id), { rating: 'good', score: 1, tags: design.tags ?? [], title: design.title });
    const practice = index.practiceById.get(design.id);
    const next = index.guided[design.index + 1];
    win.location.hash = practice ? href('practice', design.id) : next ? href('guided', next.id) : href('home');
  }

  function revealPractice() {
    const set = index.practiceById.get(session.route.id);
    if (!set) return;
    const qNo = Math.min(session.route.step, set.stages.length);
    const key = `${set.id}:${qNo}`;
    const text = session.drafts.get(key) ?? '';
    const analysis = analyzeAnswer(text, set.stages[qNo - 1].keywords);
    session.feedback.set(key, analysis);
    const score = text.trim() ? analysis.coverage : 0;
    store.recordReview(progressKey('practice', set.id), { rating: ratingFromScore(score), score, tags: set.tags ?? [], title: set.title });
    render();
  }

  function exportProgress() {
    const snapshot = store.exportSnapshot(app.version);
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), {
      href: url,
      download: `hld-mastery-progress-${new Date().toISOString().slice(0, 10)}.json`,
    });
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function importProgress() {
    const input = root.querySelector('#progress-import-file');
    if (!input) return;
    input.value = '';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        store.importSnapshot(JSON.parse(await file.text()));
        session.flash = 'Progress imported.';
      } catch {
        session.flash = 'That file is not a valid HLD Mastery progress export.';
      }
      render();
    };
    input.click();
  }

  const actions = {
    'toggle-tools': () => {
      session.toolsOpen = !session.toolsOpen;
      session.flash = '';
      render();
    },
    'close-tools-backdrop': (el, event) => {
      if (event.target === el) actions['toggle-tools']();
    },
    export: exportProgress,
    import: importProgress,
    reset: () => {
      if (!win.confirm('Reset all progress in this browser? Export a backup first if you might want it back.')) return;
      store.resetProgress();
      session.quiz.clear();
      session.flash = 'Progress reset.';
      render();
    },
    'toggle-group': (el) => {
      const open = { ...(store.get().ui.openGroups ?? {}) };
      open[el.dataset.group] = !open[el.dataset.group];
      store.setUi({ openGroups: open });
      render();
    },
    'toggle-mobile-panel': () => {
      session.mobilePanelOpen = !session.mobilePanelOpen;
      render();
    },
    'practice-filter': (el) => {
      store.setUi({ practiceFilter: el.dataset.filter });
      render();
    },
    choose: (el) => choose(Number(el.dataset.index)),
    'reveal-quiz': () => {
      const card = currentCard();
      if (!card) return;
      session.quiz.set(card.id, { ...(session.quiz.get(card.id) ?? { selected: null }), revealed: true });
      render();
    },
    rate: (el) => rate(el.dataset.rating),
    'finish-guided': finishGuided,
    'reveal-practice': revealPractice,
    'back-top': () => win.scrollTo({ top: 0, behavior: 'smooth' }),
  };

  function onClick(event) {
    const el = event.target.closest('[data-action]');
    if (!el || !root.contains(el)) return;
    const handler = actions[el.dataset.action];
    if (handler) handler(el, event);
  }

  function onInput(event) {
    const el = event.target;
    if (el.dataset?.input !== 'draft') return;
    session.drafts.set(el.dataset.key, el.value);
    const [setId, q] = el.dataset.key.split(':');
    const set = index.practiceById.get(setId);
    const live = root.querySelector('[data-live="coverage"]');
    if (set && live && !session.feedback.get(el.dataset.key)) {
      live.textContent = `${Math.round(analyzeAnswer(el.value, set.stages[Number(q) - 1].keywords).coverage * 100)}%`;
    }
  }

  function onKey(event) {
    const tag = event.target?.tagName?.toLowerCase();
    if (tag === 'textarea' || tag === 'input' || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Escape') {
      if (session.toolsOpen) actions['toggle-tools']();
      else if (session.mobilePanelOpen) actions['toggle-mobile-panel']();
      return;
    }
    const { section, id, step } = session.route;
    const move = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (move && section === 'learn') {
      const card = index.cardById.get(id);
      const target = card && index.cards[card.globalIndex + move];
      if (target) win.location.hash = href('learn', target.id);
      return;
    }
    if (move && (section === 'guided' || section === 'practice')) {
      const item = (section === 'guided' ? index.guidedById : index.practiceById).get(id);
      const total = item ? (section === 'guided' ? item.steps.length : item.stages.length) : 0;
      const target = step + move;
      if (item && target >= 1 && target <= total) win.location.hash = href(section, id, target);
      return;
    }
    if ((section === 'learn' || section === 'review') && ['1', '2', '3', '4'].includes(event.key)) {
      event.preventDefault();
      choose(Number(event.key) - 1);
    }
  }

  function start() {
    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    win.addEventListener('keydown', onKey);
    win.addEventListener('hashchange', onRouteChange);
    if (!win.location.hash) win.history.replaceState(null, '', href('home'));
    session.route = parseHash(win.location.hash);
    render();
  }

  return { start, render };
}
