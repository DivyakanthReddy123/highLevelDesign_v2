/** Home: every module is a room with its own light and one big object. Walk through them, or pick one in the dock. */
import { gsap } from '../kit/gsap.js';
import { $, $$, esc, heading, moving, still, SYMBOL, touch } from '../kit/dom.js';
import { buttons } from '../kit/buttons.js';
import { heroPicture, icon } from '../kit/icons.js';
import { roomVars } from './rooms.js';
import { glance } from './turn.js';

const SWIPE = 50; // px
const DOCK_GROWS_FROM = 900; // px of page width; below, the dock scrolls instead
const loaded = new Set();

/** Gets a big picture before it is needed, so an object never arrives as an empty space. */
function preload(name) {
  if (loaded.has(name)) return;
  loaded.add(name);
  new Image().src = heroPicture(name);
}

function words({ current, nextUp, review, open, stats }, m) {
  // Your module goes on with the card you were at, every other one with its next open card.
  const next = m.index === current ? nextUp : m.next;
  const act = m.finished ? 'Go through it again' : m.done ? 'Continue' : 'Start';
  return `<p class="n">Module ${m.n}, ${m.finished ? 'finished' : `${m.done} of ${m.total} cards reviewed`}</p>
    <h1 tabindex="-1">${heading(m.title)}</h1><p class="d">${esc(m.summary)}</p>
    <div class="pips" aria-hidden="true">${m.cards.map((c) => `<i${c.reviewed ? ' class="y"' : ''}></i>`).join('')}</div>
    <div class="acts"><a class="flip" data-btn="cube" href="${next.href}" aria-label="${act}: ${esc(next.title)}"><span class="cube"><span class="a">${act} ${SYMBOL.right}</span><span class="b">${esc(next.title)}</span></span></a>
      ${review ? `<a class="lite" data-btn="flood" href="${review.href}"><span>Review ${review.count} ${review.count === 1 ? 'card' : 'cards'}</span></a>` : ''}</div>
    <p class="today"><button type="button" data-action="library" data-group="${esc(m.id)}">See all ${m.total} cards</button>${
      open ? `<a href="${open.href}">${esc(open.title)}, ${open.place}</a>` : ''
    }${stats.streak > 1 ? `<span>${stats.streak} days in a row</span>` : ''}</p>`;
}

const tile = (m, here) =>
  `<button type="button" data-room="${m.index}" aria-label="${m.n}. ${esc(m.title)}${m.finished ? ', finished' : ''}"${here ? ' aria-current="true"' : ''} style="${roomVars(m.icon)}"><span class="ti">${icon(m.icon)}${m.finished ? `<i class="ok">${SYMBOL.tick}</i>` : ''}</span></button>`;

const category = (c) =>
  `<section style="${roomVars(c.icon)}"><header><h3>${esc(c.title)}</h3>${icon(c.icon)}</header>${c.designs
    .map(
      (d) =>
        `<a href="${d.href}"><b>${esc(d.title)}${d.done ? ` ${SYMBOL.tick}<span class="sr-only">done</span>` : ''}</b><span>${d.difficulty.toLowerCase()}</span></a>`,
    )
    .join('')}</section>`;

export function homeMarkup(page, at) {
  const m = page.modules[at];
  const designs = page.categories.reduce((sum, c) => sum + c.designs.length, 0);
  return `<section class="show" data-host aria-roledescription="carousel" aria-label="Modules">
      <div class="say1" aria-live="polite">${words(page, m)}</div>
      <div class="hero">${icon(m.icon, 'hero')}</div>
      <div class="dock" role="group" aria-label="Pick a module">${page.modules.map((x) => tile(x, x.index === at)).join('')}<span class="nm" aria-hidden="true"></span></div>
    </section>
    <section class="probs"><h2>Guided designs</h2><p>${designs} interview problems, solved one step at a time.</p><div class="pg">${page.categories.map(category).join('')}</div></section>`;
}

/** Makes the page walk. `onRoom` is told the icon of every room it enters. */
export function createHome(main, page, { at, onRoom }) {
  const { modules } = page;
  const show = $('.show', main);
  const say = $('.say1', main);
  const hero = $('.hero', main);
  const dock = $('.dock', main);
  const tiles = $$('button', dock);

  /** On a narrow page the dock scrolls; the open room stays in its middle. */
  function centerDock(behavior) {
    if (dock.scrollWidth <= dock.clientWidth + 1) return;
    const tileBox = tiles[at];
    dock.scrollTo({ left: tileBox.offsetLeft - (dock.clientWidth - tileBox.offsetWidth) / 2, behavior });
  }

  function walk(to) {
    const next = (to + modules.length) % modules.length;
    if (next === at) return;
    const dir = to > at ? 1 : -1;
    at = next;
    const m = modules[at];
    tiles.forEach((b, i) => (i === at ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
    centerDock(still() ? 'auto' : 'smooth');
    onRoom(m.icon);
    preload(modules[(at + 1) % modules.length].icon);
    if (!moving()) {
      say.innerHTML = words(page, m);
      hero.innerHTML = icon(m.icon, 'hero');
      buttons(say);
      return;
    }
    // The old object leaves to one side while the new one swings in from the other.
    gsap.killTweensOf([say, ...hero.children]);
    $$('.gone', hero).forEach((el) => el.remove());
    const old = hero.lastElementChild;
    old.classList.add('gone');
    hero.insertAdjacentHTML('beforeend', icon(m.icon, 'hero'));
    const now = hero.lastElementChild;
    gsap.to(old, {
      ...{ xPercent: -46 * dir, yPercent: 8, rotation: -16 * dir, scale: 0.6, opacity: 0 },
      ...{ duration: 0.36, ease: 'power2.in', onComplete: () => old.remove() },
    });
    gsap.fromTo(
      now,
      { xPercent: 62 * dir, yPercent: -6, rotation: 18 * dir, scale: 0.72, opacity: 0 },
      { xPercent: 0, yPercent: 0, rotation: 0, scale: 1, opacity: 1, duration: 1.05, ease: 'elastic.out(1,.72)', delay: 0.16 },
    );
    glance(now, dir);
    gsap.to(say, {
      ...{ opacity: 0, x: -26 * dir, duration: 0.16, ease: 'power1.in' },
      onComplete() {
        say.innerHTML = words(page, m);
        buttons(say);
        gsap.set(say, { opacity: 1, x: 0 });
        gsap.from(say.children, { x: 54 * dir, opacity: 0, duration: 0.6, stagger: 0.05, ease: 'power3.out', clearProps: 'all' });
      },
    });
  }

  dock.addEventListener('click', (event) => {
    const button = event.target.closest('[data-room]');
    if (button) walk(Number(button.dataset.room));
  });
  dock.addEventListener('pointerover', (event) => {
    const button = event.target.closest('[data-room]');
    if (button) preload(modules[button.dataset.room].icon);
  });
  let from = null;
  show.addEventListener('pointerdown', (event) => {
    from = event.target.closest('.dock, button, a') ? null : event.clientX;
  });
  show.addEventListener('pointerup', (event) => {
    if (from !== null && Math.abs(event.clientX - from) > SWIPE) walk(at + (event.clientX < from ? 1 : -1));
    from = null;
  });

  centerDock('auto');
  if (!still() && !touch() && innerWidth >= DOCK_GROWS_FROM) growTiles(dock, tiles, modules);
  return { walk, at: () => at };
}

/** Tiles near the pointer grow, and the nearest one shows its name. */
function growTiles(dock, tiles, modules) {
  const name = $('.nm', dock);
  const width = tiles[0].offsetWidth;
  const options = { duration: 0.22, ease: 'power2.out' };
  const grow = tiles.map((b) => {
    const picture = $('.ti', b);
    const [w, x, y] = [
      gsap.quickTo(b, 'width', options),
      gsap.quickTo(picture, 'scaleX', options),
      gsap.quickTo(picture, 'scaleY', options),
    ];
    return (by) => {
      w(width * (1 + by * 0.72));
      x(1 + by);
      y(1 + by);
    };
  });
  dock.addEventListener('pointermove', (event) => {
    const centers = tiles.map((b) => {
      const box = b.getBoundingClientRect();
      return box.left + box.width / 2;
    });
    const distance = centers.map((x) => Math.abs(event.clientX - x));
    distance.forEach((d, i) => grow[i](0.72 * Math.exp(-((d / 78) ** 2))));
    const nearest = distance.indexOf(Math.min(...distance));
    name.textContent = modules[nearest].title;
    gsap.to(name, { left: centers[nearest] - dock.getBoundingClientRect().left, opacity: 1, duration: 0.18, overwrite: true });
  });
  dock.addEventListener('pointerleave', () => {
    grow.forEach((to) => to(0));
    gsap.to(name, { opacity: 0, duration: 0.15, overwrite: true });
  });
}
