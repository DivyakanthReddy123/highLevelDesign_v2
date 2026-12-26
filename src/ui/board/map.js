/**
 * The course as a map: every module stands on its own platform, and one road runs through them
 * in learning order. Finished modules are lit, and a marker shows where you are.
 */
import { gsap } from '../kit/gsap.js';
import { $, $$, esc, heading, moving, still, SYMBOL, touch } from '../kit/dom.js';
import { icon } from '../kit/icons.js';
import { lie, PLATFORM, project, SLAB } from './iso.js';
import { key } from './parts.js';

/** Rows of five that turn at each end, on wide screens. */
const wideSpot = (i) => {
  const row = Math.floor(i / 5);
  const place = i % 5;
  return [(row % 2 ? 4 - place : place) * 4, row * 4.45];
};
/** Two columns, so a phone scrolls along the road. */
const tallSpot = (i) => [Math.ceil(i / 2) * 4.5, Math.floor(i / 2) * 4.5];

/** Names written on the ground beside each region: family, words, position. */
const REGIONS = [
  ['blue', 'Start here', [4.4, -4.1]],
  ['red', 'Data', [19.4, 1.4]],
  ['purple', 'Teamwork', [-3.6, 3.1]],
  ['pink', 'Staying up', [13.2, 12.7]],
  ['orange', 'Patterns', [19.5, 6.3]],
];

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function stop(m) {
  const label = `${m.n}. ${m.title}, ${m.done} of ${m.total} cards reviewed`;
  return `<a class="stop ${m.family}" data-i="${m.index}" href="${m.next.href}" aria-label="${esc(label)}">
    <span class="tl">${SLAB}</span><span class="ob">${icon(m.icon, 'map')}</span>
    <span class="nm">${m.finished ? SYMBOL.tick : ''}${esc(m.short)}</span><span class="hit"></span></a>`;
}

/** Days in a row as tally marks: four strokes and one across. */
function tally(days) {
  const strokes = Array.from({ length: Math.min(4, days) }, (_, i) => `<path d="M${11 + i * 11} ${2 + (i % 2)}L${9 + i * 11} 28"/>`);
  return `<svg class="tally" viewBox="0 0 57 30" aria-hidden="true">${strokes.join('')}${days >= 5 ? '<path d="M2 23 55 6"/>' : ''}</svg>`;
}

function facts({ stats, review }) {
  const streak = stats.streak
    ? `${tally(stats.streak)}<span><b>${plural(stats.streak, 'day')}</b> in a row</span>`
    : '<span>Your first review starts a streak</span>';
  return `<div class="side2">
    <div class="days">${streak}</div>
    ${review ? `<a class="due" href="${review.href}"><span><b>${plural(review.count, 'card')}</b> to review, about ${review.minutes} min</span></a>` : ''}
    <div class="known"><span><b>${stats.reviewed} of ${stats.total}</b> cards reviewed${stats.reviewed ? `, ${stats.accuracy}% recall` : ''}</span></div>
    <button type="button" class="show" aria-pressed="false"><i></i>Show the finished map</button>
  </div>`;
}

const LONG_TITLE = 27; // characters; longer ones are set smaller, so the card never grows over the map

export function homeMarkup(page) {
  const { nextUp, modules, current, open, stats } = page;
  const m = modules[current];
  const size = nextUp.title.length > LONG_TITLE ? ' class="long"' : '';
  return `<section class="stage" aria-label="Map of the course">${facts(page)}
    <div class="hud pane ${m.family}"><div><p class="s">${page.fresh ? 'Start here' : 'Next stop'}, ${esc(m.title)}</p><h1${size} tabindex="-1">${heading(nextUp.title)}</h1><p class="d">${esc(nextUp.note)}</p></div>
      ${key(`${page.fresh ? 'Start' : 'Continue'} ${SYMBOL.right}`, m.family, { href: nextUp.href })}
      ${open ? `<a class="open" href="${open.href}">Or go on with ${esc(open.title)}, ${open.place}</a>` : ''}</div>
    <div class="world"><svg aria-hidden="true"></svg>${modules.map(stop).join('')}
      <div class="pinned">${icon('here', 'map')}</div>
      <div class="here"><svg width="60" height="40" aria-hidden="true"><path d="M58 6C34 2 14 12 12 36M2 26 11.5 38 22 27"/></svg><span>you are here</span></div>
      <div class="tip pane"></div></div></section>
    <section class="probs"><h2>Guided designs</h2><p>${stats.designsTotal} interview problems, solved step by step on this board. ${stats.designsDone ? `${stats.designsDone} done.` : 'Each one has a practice set.'}</p>
      <div class="pg">${page.categories
        .map(
          (c) =>
            `<section class="${c.family}"><header>${icon(c.icon)}<h3>${esc(c.title)}</h3></header>${c.designs
              .map(
                (d) =>
                  `<a href="${d.href}"${d.done ? ' class="y"' : ''}>${d.done ? SYMBOL.tick : ''}<b>${esc(d.title)}</b>${d.done ? '<span class="sr-only">done</span>' : ''}<span>${d.difficulty}</span></a>`,
              )
              .join('')}</section>`,
        )
        .join('')}</div></section>`;
}

/** Brings the map in `main` to life. */
export function createMap(main, page) {
  const { modules, current } = page;
  const stage = $('.stage', main);
  const world = $('.world', main);
  const stops = $$('.stop', world);
  const tip = $('.tip', world);
  let finished = false;

  const lit = (m) => finished || m.finished || m.index === current;

  /** Fits the map into the stage and draws ground, roads and names. Runs again after every resize. */
  function place() {
    const width = stage.clientWidth;
    const tall = width < 760;
    const overlay = innerWidth > 1120; // the map fills the stage and the texts float over it
    const spots = modules.map((_, i) => (tall ? tallSpot(i) : wideSpot(i)));
    const flat = spots.map((p) => project(...p));
    const [xs, ys] = [flat.map((p) => p[0]), flat.map((p) => p[1])];
    const box = {
      left: Math.min(...xs) - 1.75,
      right: Math.max(...xs) + 1.75,
      top: Math.min(...ys) - (tall ? 2.6 : 2.75),
      bottom: Math.max(...ys) + 1.45,
    };
    const scale = overlay
      ? Math.min(width * 0.0386, (stage.clientHeight - 8) / (box.bottom - box.top + 0.5))
      : Math.min(tall ? 56 : 90, (width - 16) / (box.right - box.left));
    const height = overlay ? stage.clientHeight : (box.bottom - box.top) * scale;
    const left = overlay ? Math.min(width - 13.95 * scale - 18, width / 2 - 0.6 * scale) : width / 2 - ((box.left + box.right) / 2) * scale;
    const top = (height - (box.top + box.bottom) * scale) / 2;
    const at = (x, z) => {
      const [a, b] = project(x, z);
      return [left + a * scale, top + b * scale];
    };
    world.style.height = overlay ? '' : `${height}px`;

    const [gridX, gridZ] = tall ? [36, 36] : [22, 15];
    const lines = [];
    for (let i = -6; i <= gridX; i += 1) lines.push(`M${i - 0.5} -6V${gridZ}`);
    for (let i = -6; i <= gridZ; i += 1) lines.push(`M-6.5 ${i - 0.5}H${gridX}`);

    // The ground of a region: each platform's patch reaches over to the next one of the same family.
    const pad = 1.85;
    const patch = (m, i) => {
      const [x, z] = spots[i];
      const [x2, z2] = modules[i + 1]?.family === m.family ? spots[i + 1] : [x, z];
      return `<rect x="${Math.min(x, x2) - pad}" y="${Math.min(z, z2) - pad}" width="${Math.abs(x2 - x) + pad * 2}" height="${Math.abs(z2 - z) + pad * 2}" rx=".8"/>`;
    };
    const families = [...new Set(modules.map((m) => m.family))];
    const ground = families.map(
      (family) => `<g class="land ${family}">${modules.map((m, i) => (m.family === family ? patch(m, i) : '')).join('')}</g>`,
    );
    const roads = spots
      .slice(1)
      .map(
        ([x, z], i) =>
          `<path class="road ${modules[i + 1].family} ${i < current ? 'done' : 'todo'}" data-r="${i}" d="M${spots[i][0]} ${spots[i][1]}L${x} ${z}"/>`,
      );
    $(':scope > svg', world).innerHTML =
      `<defs><radialGradient id="fade"><stop offset=".45" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
      <mask id="soft" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="url(#fade)"/></mask></defs>
      <g mask="url(#soft)"><g transform="${lie(scale, left, top)}"><path class="gridl" d="${lines.join('')}"/></g></g>
      <g transform="${lie(scale, left, top)}">${ground.join('')}${roads.join('')}</g>`;

    stops.forEach((el, i) => {
      const [x, y] = at(...spots[i]);
      el.style.cssText = `left:${x}px;top:${y}px;z-index:${Math.round(y)};--z:${PLATFORM * scale}px`;
    });
    $$('.rg', world).forEach((el) => el.remove());
    if (!tall) {
      for (const [family, name, spot] of REGIONS) {
        const [x, y] = at(...spot);
        world.insertAdjacentHTML('beforeend', `<span class="rg ${family}" style="left:${x}px;top:${y}px">${name}</span>`);
        const label = world.lastElementChild;
        label.style.left = `${Math.min(x, width - label.offsetWidth - 12)}px`; // a narrow map has less room beside it
      }
    }

    const [x, y] = at(...spots[current]);
    const size = 1.75 * scale;
    $('.pinned', world).style.cssText =
      `z-index:${Math.round(y) + 1};width:${size}px;left:${x + 1.14 * scale - size / 2}px;top:${y - size * 0.76}px`;
    const here = $('.here', world);
    here.hidden = width <= 1000 || current >= 5; // elsewhere the words would cover a neighbor
    here.style.cssText = `z-index:1500;left:${x + 1.02 * scale}px;top:${y - 2.35 * scale}px`;
  }

  /** Lights the modules that are done, or all of them, one after the other along the road. */
  function light(quick) {
    stops.forEach((el, i) => {
      const on = lit(modules[i]);
      if (quick || !moving()) return el.classList.toggle('lit', on);
      gsap.delayedCall((finished ? i : modules.length - 1 - i) * 0.055, () => {
        if (el.classList.contains('lit') === on) return;
        el.classList.toggle('lit', on);
        if (on) gsap.fromTo($('.ob', el), { y: 0 }, { keyframes: { y: [0, -22, 0] }, duration: 0.55, ease: 'power2.out' });
      });
    });
  }

  function showTip(el) {
    if (touch()) return;
    const m = modules[Number(el.dataset.i)];
    const progress = m.finished ? 'Finished' : m.done ? `${m.done} of ${m.total} cards reviewed` : `${m.total} cards`;
    tip.className = `tip pane ${m.family}`;
    tip.innerHTML = `<b>${esc(m.title)}</b>${esc(m.summary)}<em>${progress}</em>`;
    const x = parseFloat(el.style.left);
    const y = parseFloat(el.style.top);
    const size = parseFloat(el.style.getPropertyValue('--z'));
    const right = x + size * 0.36 + 270 < stage.clientWidth;
    gsap.set(tip, { left: right ? x + size * 0.36 : x - size * 0.36 - 262, top: Math.max(8, y - size * 0.62) });
    gsap.to(tip, { autoAlpha: 1, x: 0, duration: 0.2, startAt: { x: right ? -8 : 8 }, overwrite: true });
  }

  const hideTip = () => gsap.to(tip, { autoAlpha: 0, duration: 0.15, overwrite: true });

  /** The object under the pointer rises from its platform. */
  function raise(el, on) {
    if (on) showTip(el);
    else hideTip();
    if (still()) return;
    const move = on ? { y: -18, duration: 0.45, ease: 'back.out(2.4)' } : { y: 0, duration: 0.6, ease: 'bounce.out' };
    gsap.to($('.ob', el), { ...move, overwrite: true });
  }
  // A map that opens under a resting pointer stays quiet until the pointer moves.
  let pointed = false;
  world.addEventListener(
    'pointermove',
    (event) => {
      pointed = true;
      const el = event.target.closest('a.stop');
      if (el) raise(el, true);
    },
    { once: true },
  );
  for (const [enter, leave] of [
    ['pointerover', 'pointerout'],
    ['focusin', 'focusout'],
  ]) {
    const on = (state) => (event) => {
      const el = event.target.closest('a.stop');
      if (!el || el.contains(event.relatedTarget)) return;
      if (pointed || enter === 'focusin') raise(el, state);
    };
    world.addEventListener(enter, on(true));
    world.addEventListener(leave, on(false));
  }

  $('.show', main).addEventListener('click', (event) => {
    finished = !finished;
    event.currentTarget.setAttribute('aria-pressed', String(finished));
    light();
  });

  /** First visit of the page: the board is set piece by piece. */
  function arrive() {
    if (!moving()) return;
    const part = (selector) => stops.map((el) => $(selector, el));
    const timeline = gsap.timeline();
    const from = (targets, vars, at) => $$(targets, main).length && timeline.from($$(targets, main), vars, at);
    stops.forEach((el) => el.classList.add('lit'));
    from('.land', { opacity: 0, duration: 0.5, stagger: 0.07 }, 0);
    timeline
      .from(part('.tl'), { y: 40, opacity: 0, duration: 0.45, stagger: 0.04, ease: 'power3.out' }, 0.05)
      .from(part('.ob'), { y: -90, opacity: 0, duration: 0.6, stagger: 0.04, ease: 'bounce.out' }, 0.2);
    from('.world .nm, .world .rg', { opacity: 0, duration: 0.4, stagger: 0.015 }, 0.55);
    from('.road.done', { drawSVG: 0, duration: 0.24, stagger: 0.2, ease: 'none' }, 0.8);
    from('.road.todo', { opacity: 0, duration: 0.3, stagger: 0.04 }, 1);
    from('.hud, .side2 > *', { opacity: 0, y: 16, duration: 0.5, stagger: 0.06, ease: 'power3.out', clearProps: 'all' }, 0.5);
    from('.here span', { opacity: 0, x: -10, duration: 0.3 }, 1.6);
    from('.here path', { drawSVG: 0, duration: 0.5, ease: 'power2.out' }, 1.75);
    from('.pinned', { y: -70, opacity: 0, duration: 0.7, ease: 'bounce.out' }, 1.45);
    from('.tally path', { drawSVG: 0, duration: 0.14, stagger: 0.1 }, 1.1);
    timeline.add(() => light(), 1.75);
  }

  /** A module was just finished: it jumps, gets its tick, and the road reaches the next stop. */
  function celebrate(i) {
    const el = stops[i];
    if (!el || !moving()) return;
    const road = $(`.road[data-r="${i}"]`, world);
    el.classList.remove('lit');
    const timeline = gsap
      .timeline({ delay: 0.3 })
      .add(() => el.classList.add('lit'))
      .fromTo($('.ob', el), { y: 0 }, { keyframes: { y: [0, -70, 0], scale: [1, 1.1, 1] }, duration: 0.9, ease: 'power2.inOut' })
      .from($$('.nm path', el), { drawSVG: 0, duration: 0.35 }, '-=.1');
    if (road?.classList.contains('done')) timeline.from(road, { drawSVG: 0, duration: 0.5, ease: 'none' });
    timeline.from('.pinned', { y: -70, opacity: 0, duration: 0.7, ease: 'bounce.out' });
  }

  place();
  light(true);
  return { place, arrive, celebrate };
}
