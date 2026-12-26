/**
 * App controller: resolves the route, builds the page model, and handles what the learner does
 * through one delegated click listener (`data-action` attributes). How a page looks is up to the
 * design that is switched on (board/ or deck/); both get the same models and the same actions.
 *
 * A design is a function `(host) → { mount, show, update, unmount, … }`:
 *   mount()                 writes the header and an empty <main id="main"> into host.root
 *   show(page, { first })   draws a new page
 *   update(page, what)      redraws the open page after 'answer' | 'reveal' | 'check'
 *   rated(result)           optional; plays the end of a card, resolves to the href to open next
 *   finished(page)          optional; plays the end of a guided design
 *   key(event)              optional; returns true when it used the key
 *   paint()                 optional; the theme changed
 *   unmount()               removes everything it added outside host.root
 */
import { parseHash, href } from '../core/router.js';
import { progressKey } from '../core/content.js';
import { ratingFromScore, RATINGS } from '../core/scheduler.js';
import { analyzeAnswer } from '../lib/text.js';
import { cardPage, caughtUpPage, draftKey, guidedPage, homePage, missingPage, practicePage } from './model.js';
import { $, still } from './kit/dom.js';
import { createLibrary } from './kit/library.js';
import { createProgress } from './kit/progress.js';
import { applyLook, design, DESIGNS, fade, fontsReady, onSystemTheme, reveal, stopMotion, stylesReady, theme } from './kit/looks.js';
import { paintThemeButton } from './kit/header.js';
import { createBoard } from './board/index.js';
import { createDeck } from './deck/index.js';

const MAKERS = { board: createBoard, deck: createDeck };

export function createApp({ root, index, store, app, win = window }) {
  const doc = win.document;
  const session = {
    route: parseHash(win.location.hash),
    quiz: new Map(), // cardId -> { selected, revealed }
    drafts: new Map(), // "setId:question" -> text
    feedback: new Map(), // "setId:question" -> analysis
    reviewQueue: null,
    reviewPosition: 0,
  };
  const ctx = { index, store, session };
  const library = createLibrary(ctx);
  const progress = createProgress(ctx);
  let view = null; // the design on screen
  let page = null; // the model it shows
  let busy = false; // true while a card or design is being put away

  // ---- Route resolution ------------------------------------------------------------------
  /** Last visited id for a section if it still exists, otherwise the first item. */
  function fallbackId(section, map, list) {
    const last = store.get().lastVisited[section];
    return last && map.has(last) ? last : list[0].id;
  }

  /** Replace the current history entry; the resulting hashchange renders the target. */
  function redirect(target) {
    win.location.replace(target);
    return null;
  }

  function reviewPage() {
    if (!session.reviewQueue) {
      session.reviewQueue = index.cards.filter((c) => store.isDue(progressKey('card', c.id))).map((c) => c.id);
      session.reviewPosition = 0;
    }
    const { reviewQueue: queue, reviewPosition: position } = session;
    const card = index.cardById.get(queue[position]);
    if (!card) return caughtUpPage(ctx, queue.length);
    const cards = queue.map((id, i) => ({ title: index.cardById.get(id).title, reviewed: i < position }));
    return cardPage(ctx, card, { position, total: queue.length, cards });
  }

  /** The page model for the current route, or null when the route was redirected. */
  function resolve() {
    const { section, id, step } = session.route;
    if (section === 'home') return homePage(ctx);
    if (section === 'review') return reviewPage();
    if (section === 'learn') {
      const card = index.cardById.get(id);
      if (!card) return redirect(href('learn', fallbackId('learn', index.cardById, index.cards)));
      store.markVisited('learn', card.id);
      return cardPage(ctx, card);
    }
    if (section === 'guided' || section === 'practice') {
      const guided = section === 'guided';
      const map = guided ? index.guidedById : index.practiceById;
      const item = map.get(id);
      if (!item) return redirect(href(section, fallbackId(section, map, guided ? index.guided : index.practice)));
      const total = guided ? item.steps.length : item.stages.length;
      if (step > total) return redirect(href(section, item.id, total));
      store.markVisited(section, item.id, step);
      return guided ? guidedPage(ctx, item, step) : practicePage(ctx, item, step);
    }
    return missingPage();
  }

  // ---- Drawing ---------------------------------------------------------------------------
  const nameTab = () => {
    const name = page.view === 'guided' || page.view === 'practice' ? `${page.title}, ${page.n} of ${page.total}` : page.title;
    doc.title = page.view === 'home' ? app.title : `${name} · ${app.name}`;
  };

  function show(options = {}) {
    const next = resolve();
    if (!next) return; // redirected; hashchange will draw
    page = next;
    busy = false;
    nameTab();
    view.show(page, { first: false, ...options });
  }

  /** Something on the open page changed; the design redraws only that part. */
  function update(what) {
    page = resolve();
    if (page) view.update(page, what);
  }

  function mount(name) {
    view?.unmount();
    stopMotion();
    view = MAKERS[name]({ root, ctx, go });
    view.mount();
    paintThemeButton(root);
  }

  function go(target) {
    if (win.location.hash === target) show();
    else win.location.hash = target;
  }

  function onRouteChange() {
    session.route = parseHash(win.location.hash);
    if (session.route.section !== 'review') session.reviewQueue = null;
    show();
  }

  // ---- The two designs, light and dark ------------------------------------------------------
  /** Same page, other design. The new one opens as a circle from the button that was pressed. */
  async function switchDesign(el) {
    const name = el.dataset.design === design() ? DESIGNS.find((d) => d.id !== design()).id : el.dataset.design;
    const box = el.getBoundingClientRect();
    await Promise.all([stylesReady(name), fontsReady(name, 600)]);
    const change = () => {
      store.setUi({ design: name });
      applyLook(store.get().ui);
      mount(name);
      show({ first: true });
      $(`.swap [data-design="${name}"]`, root).focus({ preventScroll: true });
    };
    reveal(change, { x: box.left + box.width / 2, y: box.top + box.height / 2 });
  }

  function setTheme(change) {
    fade(() => {
      change();
      applyLook(store.get().ui);
      paintThemeButton(root);
      view.paint?.();
    });
  }

  // ---- Studying --------------------------------------------------------------------------
  function currentCard() {
    if (session.route.section === 'learn') return index.cardById.get(session.route.id);
    if (session.route.section === 'review') return index.cardById.get(session.reviewQueue?.[session.reviewPosition]);
    return null;
  }

  function choose(choice) {
    const card = currentCard();
    if (!card?.quiz || session.quiz.get(card.id)?.selected != null) return;
    const correct = choice === card.quiz.answer;
    session.quiz.set(card.id, { selected: choice, revealed: true });
    store.recordReview(progressKey('card', card.id), {
      rating: correct ? 'good' : 'again',
      score: correct ? 1 : 0,
      tags: [card.moduleTitle],
      title: card.title,
    });
    update('answer');
  }

  function revealQuiz() {
    const card = currentCard();
    if (!card) return;
    session.quiz.set(card.id, { selected: null, ...session.quiz.get(card.id), revealed: true });
    update('reveal');
  }

  async function rate(ratingId) {
    const card = currentCard();
    if (!card || busy) return;
    busy = true;
    const key = progressKey('card', card.id);
    const module = index.moduleById.get(card.moduleId);
    const isFinished = () => module.cards.every((c) => store.progressFor(progressKey('card', c.id)));
    // Answering the quiz already recorded this review, so the module may have been finished by the answer.
    const answered = session.quiz.get(card.id)?.selected != null;
    const firstTime = answered ? store.progressFor(key)?.seen === 1 : !store.progressFor(key);
    if (answered) store.amendRating(key, ratingId);
    else {
      const score = RATINGS.find((r) => r.id === ratingId)?.score ?? 0.5;
      store.recordReview(key, { rating: ratingId, score, tags: [card.moduleTitle], title: card.title });
    }
    session.quiz.delete(card.id);
    const next = index.cards[card.globalIndex + 1];
    const reviewing = session.route.section === 'review';
    const target = await view.rated?.({
      reviewing,
      module: module.index,
      finished: firstTime && isFinished(),
      sameModule: next?.moduleId === card.moduleId,
      next: next ? href('learn', next.id) : null,
    });
    if (reviewing) {
      session.reviewPosition += 1;
      show();
    } else go(target ?? (next ? href('learn', next.id) : href('home')));
  }

  async function finishGuided() {
    const item = index.guidedById.get(session.route.id);
    if (!item || busy) return;
    busy = true;
    store.recordReview(progressKey('guided', item.id), { rating: 'good', score: 1, tags: item.tags ?? [], title: item.title });
    await view.finished?.(page);
    const next = index.guided[item.index + 1];
    go(index.practiceById.has(item.id) ? href('practice', item.id) : next ? href('guided', next.id) : href('home'));
  }

  function checkAnswer() {
    const set = index.practiceById.get(session.route.id);
    if (!set) return;
    const question = Math.min(session.route.step, set.stages.length);
    const key = draftKey(set.id, question);
    const text = session.drafts.get(key) ?? '';
    const analysis = analyzeAnswer(text, set.stages[question - 1].keywords);
    session.feedback.set(key, analysis);
    const score = text.trim() ? analysis.coverage : 0;
    store.recordReview(progressKey('practice', set.id), { rating: ratingFromScore(score), score, tags: set.tags ?? [], title: set.title });
    update('check');
  }

  // ---- Progress file ---------------------------------------------------------------------
  function exportProgress() {
    const snapshot = store.exportSnapshot(app.version);
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const name = `hld-mastery-progress-${new Date().toISOString().slice(0, 10)}.json`;
    Object.assign(doc.createElement('a'), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    progress.say(`Saved as ${name}.`);
  }

  function importProgress() {
    const input = progress.fileInput();
    input.value = '';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const { design: name, theme: colors } = store.get().ui;
      try {
        store.importSnapshot(JSON.parse(await file.text()));
        store.setUi({ design: name, theme: colors }); // a backup brings progress, not another look
        session.quiz.clear();
        show();
        progress.say('Progress imported.');
      } catch {
        progress.say('That file is not a valid HLD Mastery progress export.');
      }
    };
    input.click();
  }

  function resetProgress() {
    store.resetProgress();
    session.quiz.clear();
    session.reviewQueue = null;
    show();
    progress.say('Progress reset.');
  }

  // ---- Events ----------------------------------------------------------------------------
  const actions = {
    design: switchDesign,
    theme: () => setTheme(() => store.setUi({ theme: theme() === 'dark' ? 'light' : 'dark' })),
    library: (el) => library.open({ group: el.dataset.group }),
    tools: progress.open,
    export: exportProgress,
    import: importProgress,
    reset: () => progress.askReset(true),
    'reset-cancel': () => progress.askReset(false),
    'reset-now': resetProgress,
    choose: (el) => choose(Number(el.dataset.index)),
    'reveal-quiz': revealQuiz,
    rate: (el) => rate(el.dataset.rating),
    'finish-guided': finishGuided,
    'check-answer': checkAnswer,
    skip: (el, event) => {
      event.preventDefault(); // "#main" is not a route
      $('#main').focus();
    },
    'back-top': () => win.scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' }),
  };

  function onClick(event) {
    const el = event.target.closest?.('[data-action]');
    if (el) actions[el.dataset.action]?.(el, event);
  }

  function onInput(event) {
    const el = event.target;
    if (el.dataset?.input !== 'draft') return;
    session.drafts.set(el.dataset.key, el.value);
    if (!session.feedback.has(el.dataset.key)) update('draft');
  }

  function onKey(event) {
    const { key } = event;
    if (key === 'k' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      if (!$('dialog[open]')) library.open();
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey || $('dialog[open]')) return;
    if (/^(input|textarea|select)$/i.test(event.target?.tagName ?? '')) return;
    if (key === '/') {
      event.preventDefault();
      library.open();
      return;
    }
    if (key.startsWith('Arrow') && event.target?.closest?.('pre')) return; // they scroll a wide diagram
    if (view.key?.(event)) return;
    const { section } = session.route;
    const move = key === 'ArrowRight' ? page?.next : key === 'ArrowLeft' ? page?.previous : null;
    if (move?.href) go(move.href);
    else if ((section === 'learn' || section === 'review') && /^[1-4]$/.test(key)) {
      event.preventDefault();
      choose(Number(key) - 1);
    }
  }

  async function start() {
    doc.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    win.addEventListener('keydown', onKey);
    win.addEventListener('hashchange', onRouteChange);
    onSystemTheme(() => !store.get().ui.theme && setTheme(() => {}));
    if (!win.location.hash) win.history.replaceState(null, '', href('home'));
    await Promise.all([stylesReady(design()), fontsReady(design())]);
    session.route = parseHash(win.location.hash);
    mount(design());
    show({ first: true });
    // Get the other design ready while nothing happens, so the switch answers at once.
    setTimeout(() => fontsReady(DESIGNS.find((d) => d.id !== design()).id), 2500);
  }

  return { start };
}
