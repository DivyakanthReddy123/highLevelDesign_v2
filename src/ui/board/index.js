/** Board: the course is a map on a board, and every page is notes on that board. */
import { href } from '../../core/router.js';
import { gsap } from '../kit/gsap.js';
import { $, $$, lastLineWidth, moving, still } from '../kit/dom.js';
import { buttons } from '../kit/buttons.js';
import { flatDiagram } from '../kit/diagram.js';
import { diagramFor } from '../kit/flows.js';
import { header, markSection } from '../kit/header.js';
import { paintBrowserBar, theme } from '../kit/looks.js';
import { ink, loop, underline, wave } from './ink.js';
import { createMap, homeMarkup } from './map.js';
import { answerSection, notes, pointItem, quizSection, rateSection } from './notes.js';
import { standingDiagram } from './system.js';

const BAR = { light: '#f5f6f8', dark: '#2b2d34' };
const KEY_PRESS = 170; // ms, so a pressed key is seen going down before the page changes

const pause = (ms) => new Promise((done) => setTimeout(done, still() ? 0 : ms));

export function createBoard({ root, ctx }) {
  const listening = new AbortController();
  let main = null;
  let map = null; // the map while home is open
  let shown = null; // the page on screen
  let turn = 0; // counts page changes, so a slower one never overwrites a newer one
  let flight = null; // where a map object stood when it was pressed; it flies to its page from there
  let justFinished = null; // index of a module finished a moment ago

  const family = (page) =>
    page.view === 'home' ? page.modules[page.current].family : (page.module?.family ?? page.category?.family ?? 'blue');

  function mount() {
    root.innerHTML = `${header({ home: 'Map', extra: '<svg class="un" aria-hidden="true"><path/></svg>' })}<main id="main" tabindex="-1"></main>`;
    main = $('#main', root);
    main.addEventListener('click', onClick);
    main.addEventListener('toggle', (e) => e.target.matches('details') && ctx.store.setUi({ deeper: e.target.open }), true);
    let timer = 0;
    const settle = () => {
      map?.place();
      markNav(true);
      underline($('.notes h1', main), { quick: true });
    };
    addEventListener(
      'resize',
      () => {
        clearTimeout(timer);
        timer = setTimeout(settle, 80);
      },
      { signal: listening.signal },
    );
    window.hldLook.fonts('board').then(
      () => main.isConnected && settle(),
      () => {},
    ); // late fonts change every width
    paint();
  }

  const paint = () => paintBrowserBar(BAR[theme()]);

  /** The open section gets a stroke under its name, in the color of the page. */
  function markNav(quick) {
    if (!shown) return;
    const link = markSection(root, ctx.session.route.section);
    const svg = $('.un', root);
    svg.style.display = link ? '' : 'none';
    if (!link) return;
    const width = link.offsetWidth - 28;
    const path = $('path', svg);
    svg.style.width = `${width}px`;
    svg.style.setProperty('--mk', `var(--${family(shown)})`);
    gsap.set(svg, { x: link.offsetLeft + 14 });
    path.setAttribute('d', wave(width));
    if (!quick && moving()) gsap.fromTo(path, { drawSVG: '0%' }, { drawSVG: '100%', duration: 0.5, ease: 'power2.out' });
  }

  async function show(page, { first }) {
    const mine = ++turn;
    const same = shown?.view === page.view && shown.id === page.id && page.view !== 'home';
    if (!first && !flight && moving()) {
      await gsap.to(main, { opacity: 0, duration: 0.14 });
      if (mine !== turn) return;
    }
    const sameModule = shown?.view === 'card' && page.view === 'card' && shown.module.id === page.module.id;
    shown = page;
    markNav(first);
    const spec = page.view === 'guided' ? diagramFor(page.id, page.n) : null;
    map = null;
    main.innerHTML = page.view === 'home' ? homeMarkup(page) : notes(page, { deeper: ctx.store.get().ui.deeper, runs: Boolean(spec) });
    gsap.set(main, { clearProps: 'all' });
    if (page.view === 'home') map = createMap(main, page);
    if (spec) (innerWidth < 700 ? flatDiagram : standingDiagram)($('.sys', main), spec);
    buttons(main);
    if (!first) {
      scrollTo(0, 0);
      $('h1', main).focus({ preventScroll: true });
    }
    if (page.view === 'home') {
      if (justFinished === null) map.arrive();
      else map.celebrate(justFinished);
      justFinished = null;
    } else {
      const here = $('.place [aria-current]', main);
      const column = $('.place', main);
      if (here && column.scrollHeight > column.clientHeight) column.scrollTop = here.offsetTop - column.clientHeight / 2;
      underline($('.notes h1, .alone h1', main), { delay: 0.35 });
      if (page.quiz?.open) markAnswer(page, true);
      enter(same || sameModule);
    }
    flight = null;
  }

  /** Notes slide in. The object lands on its platform, or flies there from the map. */
  function enter(keepObject) {
    if (!moving()) return;
    const object = $('.pic .ob', main);
    if (flight) {
      const box = object.getBoundingClientRect();
      gsap.from(object, {
        x: flight.left + flight.width / 2 - box.left - box.width / 2,
        y: flight.top + flight.height / 2 - box.top - box.height / 2,
        scale: flight.width / box.width,
        duration: 0.85,
        ease: 'power3.inOut',
        clearProps: 'all',
      });
      const around = $$('.pic .tl, .place h2, .line li', main);
      gsap.from(around, { opacity: 0, y: 10, duration: 0.4, stagger: 0.03, delay: 0.45, clearProps: 'all' });
    } else if (!keepObject) gsap.from(object, { y: -46, opacity: 0, duration: 0.65, ease: 'bounce.out', clearProps: 'all' });
    const blocks = $$('.notes > *, .alone > :not(.pic)', main).slice(0, 7);
    const delay = flight ? 0.3 : 0;
    gsap.from(blocks, { opacity: 0, y: 18, duration: 0.5, stagger: 0.05, delay, ease: 'power3.out', clearProps: 'opacity,transform' });
    const hook = $('.hook span', main);
    if (!hook) return;
    new IntersectionObserver(
      ([entry], observer) => {
        if (!entry.isIntersecting) return;
        gsap.from($('i', hook), { scaleX: 0, duration: 0.6, ease: 'power2.inOut' });
        observer.disconnect();
      },
      { threshold: 1 },
    ).observe(hook);
  }

  /** Circles the right answer and strikes the wrong one through, like a teacher would. */
  function markAnswer({ quiz }, quick) {
    const options = $$('.opt', main);
    const right = options[quiz.answer];
    const wrong = quiz.answered && !quiz.correct ? options[quiz.selected] : null;
    ink(right, loop(right.offsetWidth + 16, right.offsetHeight + 4), {
      ...{ color: 'var(--yes)', width: 4.5, x: -8, y: -2 },
      ...{ duration: 0.9, delay: wrong ? 0.45 : 0, quick },
    });
    if (!wrong) return;
    const text = $('span', wrong);
    const [w, h] = [wrong.offsetWidth, wrong.offsetHeight / 2];
    const stroke = `M${text.offsetLeft - 6} ${h + 4}C${w * 0.35} ${h - 5} ${w * 0.7} ${h + 7} ${text.offsetLeft + lastLineWidth(text) + 8} ${h - 3}`;
    ink(wrong, stroke, { color: 'var(--red)', duration: 0.4, quick });
  }

  function update(page, what) {
    shown = page;
    if (what === 'answer' || what === 'reveal') {
      $('.quiz', main).outerHTML = quizSection(page);
      $('.known', main).outerHTML = rateSection(page);
      buttons(main);
      markAnswer(page);
      $('.why', main).focus({ preventScroll: true });
      if (moving()) gsap.from('.why', { opacity: 0, y: 10, duration: 0.4, delay: 0.5 });
    }
    if (what === 'draft') {
      $$('.keys li', main).forEach((el, i) => {
        const point = page.points[i];
        if (point.hit === el.classList.contains('y')) return;
        el.outerHTML = pointItem(point, false);
        const tick = $('.tk', $$('.keys li', main)[i]);
        if (tick && moving()) gsap.from(tick, { drawSVG: 0, duration: 0.35, ease: 'power2.out' });
      });
    }
    if (what === 'check') {
      $('.answer', main).outerHTML = answerSection(page);
      buttons(main);
      $('.cover', main).focus({ preventScroll: true });
      if (moving()) gsap.from($$('.answer .box', main), { opacity: 0, y: 14, duration: 0.45, stagger: 0.08, clearProps: 'all' });
    }
  }

  function onClick(event) {
    const stop = event.target.closest('a.stop');
    if (stop && !event.metaKey && !event.ctrlKey && !event.shiftKey && moving()) {
      flight = $('.ob', stop).getBoundingClientRect();
      const others = $$('.stop, .rg, .here, .pinned, .world > svg, .hud, .side2, .probs', main).filter((el) => el !== stop);
      gsap.to(others, { opacity: 0, duration: 0.2 });
      return;
    }
    const hide = event.target.closest('[data-hide]');
    if (hide) {
      const hidden = $('.say', main).classList.toggle('hid');
      hide.textContent = hidden ? 'Show it again' : 'Hide it and say it yourself';
    }
  }

  return {
    mount,
    show,
    update,
    paint,
    /** After the last card of a module the map opens and the module lights up. */
    async rated({ reviewing, finished, module }) {
      await pause(KEY_PRESS);
      if (reviewing || !finished) return null;
      justFinished = module;
      return href('home');
    },
    finished: () => pause(KEY_PRESS),
    unmount: () => listening.abort(),
  };
}
