/** Deck: one idea at a time. Every module is a room with its own light, and a page is a pile of sheets in it. */
import { href } from '../../core/router.js';
import { gsap } from '../kit/gsap.js';
import { $, $$, moving, still } from '../kit/dom.js';
import { buttons } from '../kit/buttons.js';
import { flatDiagram } from '../kit/diagram.js';
import { diagramFor } from '../kit/flows.js';
import { header, markSection } from '../kit/header.js';
import { icon } from '../kit/icons.js';
import { paintBrowserBar, theme } from '../kit/looks.js';
import { createBackdrop } from './backdrop.js';
import {
  cardFaces,
  cardSheet,
  caughtUpSheet,
  everySheet,
  footLinks,
  missingSheet,
  pointItem,
  questionSheet,
  related,
  scene,
  stepSheet,
} from './faces.js';
import { createHome, homeMarkup } from './home.js';
import { DAY, NIGHT } from './rooms.js';
import { followPointer, glance, spin } from './turn.js';

const AWAY = 420; // ms a finished sheet needs to fly off before the next page comes
const OBJECT = { 'caught-up': 'timer', missing: 'pin' }; // pages without a module or category

const objectOf = (page) => page.module?.icon ?? page.category?.icon ?? OBJECT[page.view];
const element = (html) => document.createRange().createContextualFragment(html);
const pause = (ms) => new Promise((done) => setTimeout(done, still() ? 0 : ms));

export function createDeck({ root, ctx }) {
  const listening = new AbortController();
  const { signal } = listening;
  const colors = document.documentElement.style;
  let main = null;
  let backdrop = null;
  let home = null; // the rooms while home is open
  let shown = null; // the page on screen
  let room = null; // the open room, named like its object
  let press; // where the pointer went down last; the next room floods in from there
  let turn = 0; // counts page changes, so a slower one never overwrites a newer one
  let at = 0; // which sheet of the card is on top
  let aside = false; // the long version lies on it
  let watching = false; // the running system fills the room

  const allOpen = () => shown.view === 'card' && Boolean(ctx.store.get().ui.deckAll);
  const sheet = () => $('.sheet:not(.gone)', main);
  const object = () => $('.obj .icon, .hero .icon:not(.gone)', main);
  const system = (page) => (page.view === 'guided' ? diagramFor(page.id, page.n) : null);

  function mount() {
    root.innerHTML = `<canvas id="back" aria-hidden="true"></canvas>${header({ home: 'Home' })}<main id="main" tabindex="-1"></main>`;
    main = $('#main', root);
    backdrop = createBackdrop($('#back', root));
    main.addEventListener('click', onClick);
    addEventListener('pointerdown', (event) => (press = [event.clientX, event.clientY]), { capture: true, signal });
    followPointer(main, signal);
  }

  /** Changes the light. Everything on the page takes its colors from the room, too. */
  function enterRoom(name, { flood = true } = {}) {
    const night = theme() === 'dark';
    const same = name === room;
    room = name;
    DAY[name].forEach((color, i) => colors.setProperty(`--r${i}`, color));
    NIGHT[name].forEach((color, i) => colors.setProperty(`--n${i}`, color));
    const look = { colors: (night ? NIGHT : DAY)[name], night };
    if (!flood) backdrop.paint(look);
    else if (!same) backdrop.go(look, press);
    press = undefined;
    paintBrowserBar(look.colors[0]);
  }

  // ---- Pages -----------------------------------------------------------------------------
  function sheetOf(page) {
    if (page.view === 'card') return cardSheet(page, at, aside);
    if (page.view === 'guided') return stepSheet(page, Boolean(system(page)));
    if (page.view === 'practice') return questionSheet(page);
    return page.view === 'caught-up' ? caughtUpSheet(page) : missingSheet();
  }

  /** True when no sheet lies under the top one. */
  const isLast = (page) => (page.view === 'card' ? at === cardFaces(page).length - 1 : (page.last ?? true));

  const desk = (page) =>
    `<section class="desk" data-host><div class="obj">${icon(objectOf(page), 'hero')}</div>
      <div class="pile${isLast(page) ? ' end' : ''}">${sheetOf(page)}</div><div class="foot2">${footLinks(page)}</div></section>${related(page)}`;

  function draw(page) {
    const start = home?.at() ?? page.current;
    home = null;
    if (page.view === 'home') main.innerHTML = homeMarkup(page, start);
    else if (watching) main.innerHTML = scene(page);
    else main.innerHTML = allOpen() ? everySheet(page) + related(page) : desk(page);
    gsap.set(main, { clearProps: 'all' });
    if (page.view === 'home') home = createHome(main, page, { at: start, onRoom: enterRoom });
    if (watching) {
      const box = $('.sys', main);
      flatDiagram(box, system(page));
      $('.scene header', main).append($('.dg-tabs', box));
      $('.scene .round', main).after($('.dg-say', box));
    }
    buttons(main);
    enterRoom(page.view === 'home' ? page.modules[start].icon : objectOf(page));
  }

  /** Puts the open page away and draws the next one. */
  async function turnPage({ first = false } = {}) {
    const mine = ++turn;
    if (!first && moving()) {
      await gsap.to(main, { opacity: 0, scale: 0.985, duration: 0.15, ease: 'power1.in' });
      if (mine !== turn) return;
    }
    draw(shown);
    if (!first) {
      scrollTo(0, 0);
      $('h1, h2', main).focus({ preventScroll: true });
    }
    arrive();
  }

  function show(page, { first }) {
    const before = shown;
    // Cards of one module and steps of one design share their room and object, so only the sheet changes.
    const together = before?.view === page.view && (page.module ? page.module.id === before.module.id : page.id === before.id);
    const quiz = page.view === 'card' ? cardFaces(page).findIndex((face) => face.id === 'quiz') : 0;
    if (page.view !== 'home') home = null;
    shown = page;
    watching = false;
    aside = false;
    // A review starts with the question. So does a card whose question was answered in the other design.
    at = page.review || (first && page.quiz?.open) ? Math.max(0, quiz) : 0;
    markSection(root, ctx.session.route.section);
    if (first || !together || page.view === 'home' || allOpen() || !$('.pile', main)) return turnPage({ first });
    turn += 1;
    deal(page.review ? 1 : Math.sign(page.n - before.n));
    $('.foot2', main).innerHTML = footLinks(page);
    $('.more', main).outerHTML = related(page);
  }

  function arrive() {
    if (!moving()) return;
    const from = (targets, vars) => $$(targets, main).length && gsap.from($$(targets, main), vars);
    if (object()) {
      gsap.from(object(), {
        ...{ yPercent: -16, scale: 0.7, rotation: -10, opacity: 0 },
        ...{ duration: 1.05, ease: 'elastic.out(1,.68)', clearProps: 'all' },
      });
      glance(object());
    }
    from('.say1 > *', { y: 34, opacity: 0, duration: 0.6, stagger: 0.06, ease: 'power3.out', clearProps: 'all' });
    from('.dock', { y: 90, duration: 0.7, delay: 0.15, ease: 'back.out(1.5)', clearProps: 'transform' });
    from('.dock .ti', { y: 46, duration: 0.6, stagger: 0.022, delay: 0.3, ease: 'back.out(2)', clearProps: 'transform' });
    from('.pile, .all > .sheet:nth-of-type(-n+2)', {
      ...{ y: 60, opacity: 0, rotation: 1.5 },
      ...{ duration: 0.6, ease: 'back.out(1.4)', clearProps: 'all' },
    });
    from('.scene .dg-n', { y: -40, opacity: 0, duration: 0.6, stagger: 0.04, ease: 'bounce.out', clearProps: 'transform,opacity' });
  }

  // ---- The pile --------------------------------------------------------------------------
  /** Deals the next sheet (direction 1), or lays one on top again (direction -1). */
  function deal(direction) {
    const pile = $('.pile', main);
    const next = element(sheetOf(shown)).firstElementChild;
    $$('.gone', pile).forEach((el) => el.remove());
    let old = sheet();
    if (old.dataset.flown) {
      old.remove();
      old = null;
    }
    pile.classList.toggle('end', isLast(shown));
    if (!moving() || !direction) {
      if (old) old.replaceWith(next);
      else pile.append(next);
      scrollTo(0, 0);
    } else {
      const place = old?.getBoundingClientRect();
      if (old) {
        old.inert = true;
        old.classList.add('gone');
        Object.assign(old.style, { height: `${place.height}px`, zIndex: direction > 0 ? 3 : 1 });
      }
      pile.append(next);
      scrollTo(0, 0);
      // The page may be higher or lower now, but the sheet that leaves starts from where it was.
      if (old) old.style.top = `${place.top - old.getBoundingClientRect().top}px`;
      const away = { xPercent: -118, yPercent: 6, rotation: -13 };
      if (direction > 0) {
        if (old) gsap.to(old, { ...away, opacity: 0, duration: 0.46, ease: 'power2.in', onComplete: () => old.remove() });
        gsap.from(next, { y: 18, scale: 0.962, duration: 0.6, delay: 0.1, ease: 'back.out(1.9)', clearProps: 'transform' });
      } else {
        gsap.from(next, { ...away, duration: 0.52, ease: 'power3.out', clearProps: 'transform' });
        gsap.to(old, { opacity: 0, duration: 0.3, delay: 0.2, onComplete: () => old.remove() });
      }
      gsap.from($$('h1, h2, .body > *', next), {
        ...{ opacity: 0, y: 14, duration: 0.42, stagger: 0.045, delay: 0.16, ease: 'power3.out', clearProps: 'all' },
      });
      glance(object(), direction);
    }
    buttons(next);
    $('h1, h2', next).focus({ preventScroll: true });
  }

  /** Opens another sheet of the card, or the long version on top of the one that is open. */
  function toFace(next, long = false) {
    if (next < 0 || next >= cardFaces(shown).length || (next === at && long === aside)) return;
    // The long version is laid on top, and taken off again whichever way you go on.
    const direction = long ? -1 : aside ? 1 : Math.sign(next - at);
    at = next;
    aside = long;
    deal(direction);
  }

  /** The finished sheet flies off and the object looks around. */
  function sendOff() {
    const done = sheet();
    spin(object());
    if (done && !allOpen() && moving()) {
      done.dataset.flown = 'yes';
      gsap.to(done, { xPercent: 118, rotation: 12, opacity: 0, duration: 0.4, ease: 'power2.in' });
    }
    return pause(AWAY);
  }

  // ---- What the learner does -----------------------------------------------------------------
  function toView(el) {
    const { bottom } = el.getBoundingClientRect();
    if (bottom > innerHeight) el.scrollIntoView({ block: 'end', behavior: still() ? 'auto' : 'smooth' });
  }

  function update(page, what) {
    shown = page;
    if (what === 'draft') return namePoints(page);
    if (allOpen()) {
      const fresh = element(everySheet(page));
      for (const id of ['quiz', 'rate']) $(`[data-id="${id}"]`, main).replaceWith($(`[data-id="${id}"]`, fresh));
    } else sheet().replaceWith(element(sheetOf(page)));
    buttons(main);
    const result = $('.why, .cover', main);
    result.focus({ preventScroll: true });
    toView($('.nav', main) ?? result);
    if (page.quiz?.correct || what === 'check') spin(object());
    if (!moving()) return;
    if (what === 'check') {
      gsap.from($$('.cover, .hook', main), { opacity: 0, y: 16, duration: 0.45, stagger: 0.08, clearProps: 'all' });
      return;
    }
    gsap.from($$('.opt svg path', main), { drawSVG: 0, duration: 0.45, ease: 'power2.out' });
    gsap.from(result, { opacity: 0, y: 12, duration: 0.4 });
    gsap.fromTo($('.opt.good', main), { scale: 0.96 }, { scale: 1, duration: 0.8, ease: 'elastic.out(1,.4)' });
    const wrong = $('.opt.bad', main);
    if (wrong) gsap.fromTo(wrong, { x: -8 }, { x: 0, duration: 0.6, ease: 'elastic.out(1.4,.28)' });
  }

  /** Key points fill in while you write. */
  function namePoints({ points }) {
    $$('.keys li', sheet()).forEach((el, i) => {
      if (points[i].hit === el.classList.contains('y')) return;
      const item = element(pointItem(points[i], false)).firstElementChild;
      el.replaceWith(item);
      if (!points[i].hit) return;
      glance(object());
      if (moving()) gsap.fromTo(item, { scale: 0.7 }, { scale: 1, duration: 0.7, ease: 'elastic.out(1,.4)' });
    });
  }

  function watch(on) {
    watching = on;
    return turnPage();
  }

  function onClick(event) {
    const el = event.target.closest('[data-face], [data-aside], [data-scene], [data-all], [data-more], [data-hide]');
    if (!el) return;
    const { face, aside: long, scene: system2, all, more, hide } = el.dataset;
    if (face !== undefined) toFace(Number(face));
    if (long !== undefined) toFace(at, !aside);
    if (system2 !== undefined) watch(!watching);
    if (all !== undefined) {
      ctx.store.setUi({ deckAll: !allOpen() });
      turnPage();
    }
    if (more !== undefined) $('.more', main).scrollIntoView({ behavior: still() ? 'auto' : 'smooth' });
    if (hide !== undefined) {
      const hidden = el.closest('.body').classList.toggle('hid');
      el.textContent = hidden ? 'Show it again' : 'Hide it and say it yourself';
    }
  }

  /** Arrows walk through rooms and sheets. What is left over, the app uses for the page before or after. */
  function key({ key: name }) {
    const step = name === 'ArrowRight' ? 1 : name === 'ArrowLeft' ? -1 : 0;
    if (home) {
      if (step) home.walk(home.at() + step);
      return Boolean(step);
    }
    if (step && system(shown) && step > 0 !== watching) {
      watch(step > 0);
      return true;
    }
    if (shown.view !== 'card' || allOpen()) return false;
    const faces = cardFaces(shown);
    if (step) {
      const next = aside && step < 0 ? at : at + step;
      if (next < 0 || next >= faces.length) return false;
      toFace(next);
      return true;
    }
    if (!/^[1-4]$/.test(name)) return false;
    const { id } = faces[at];
    if (id === 'rate' && !aside) $$('[data-rating]', sheet())[name - 1].click();
    return id !== 'quiz' || aside; // a question that is not on screen is never answered
  }

  return {
    mount,
    show,
    update,
    key,
    paint: () => enterRoom(room, { flood: false }),
    /** The next card of the module is dealt; after the last one the next room waits at home. */
    async rated({ reviewing, sameModule }) {
      await sendOff();
      return reviewing || sameModule ? null : href('home');
    },
    finished: sendOff,
    unmount() {
      listening.abort();
      backdrop.close();
      for (const i of [0, 1, 2, 3]) {
        colors.removeProperty(`--r${i}`);
        colors.removeProperty(`--n${i}`);
      }
    },
  };
}
