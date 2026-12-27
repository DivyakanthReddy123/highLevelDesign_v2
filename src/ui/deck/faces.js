/**
 * The sheets of the Deck: one idea on each. Every function returns HTML; index.js deals it.
 * Buttons with data-face, data-aside, data-scene, data-all, data-more and data-hide are handled
 * there too, data-action by the app.
 */
import { esc, heading, SYMBOL } from '../kit/dom.js';
import { icon } from '../kit/icons.js';
import { coverageLine } from '../model.js';

const LETTERS = 'ABCD';
const LONG_TEXT = 330; // characters; longer texts and lists are set a little smaller
const LONG_LIST = 430;

const text = (t) => `<p class="x${t.length > LONG_TEXT ? ' s' : ''}">${esc(t)}</p>`;
const points = (items) =>
  `<ul class="pts${items.join('').length > LONG_LIST ? ' s' : ''}">${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
const remember = (label, t) => `<p class="hook"><small>${label}</small>${esc(t)}</p>`;
const longer = (label, t) => `<p class="hook long"><small>${label}</small>${esc(t)}</p>`;

// ---- the row under a sheet: back, where you are, and the one thing to do next -------------------
/** A link when `href` is given, otherwise a button with the attributes in `attrs`. */
const control = (className, body, { href, attrs = '' }) =>
  href
    ? `<a class="${className}" href="${href}" ${attrs}>${body}</a>`
    : `<button type="button" class="${className}" ${attrs}>${body}</button>`;

const back = (to) => control('round', SYMBOL.left, to ?? { attrs: 'aria-label="Back" disabled' });
const forward = (label, to) =>
  control('go', `<span class="lb">${label} ${SYMBOL.right}</span>`, { ...to, attrs: `data-btn="magnet" ${to.attrs ?? ''}` });
const row = (...parts) => `<div class="nav">${parts.join('')}</div>`;

function dots(items, at, label) {
  const dot = ({ name, ...to }, i) => {
    const state = `${i < at ? 'class="y"' : ''}${i === at ? 'aria-current="step"' : ''}`;
    const attrs = `${state} aria-label="${esc(name)}" title="${esc(name)}"`;
    return to.href ? `<a href="${to.href}" ${attrs}></a>` : `<button type="button" data-face="${i}" ${attrs}></button>`;
  };
  return `<div class="steps" role="group" aria-label="${label}">${items.map(dot).join('')}</div>`;
}

const meter = (n, total) =>
  `<div class="prog" role="progressbar" aria-label="Steps" aria-valuemin="1" aria-valuemax="${total}" aria-valuenow="${n}"><i style="width:${(n / total) * 100}%"></i></div>`;

/** `level` is the heading level: 1 on the first sheet of a page. */
const sheet = ({ top, title, level = 1, body, nav = '', id = '' }) =>
  `<article class="sheet"${id ? ` data-id="${id}"` : ''}><p class="t">${top}</p>${title ? `<h${level} tabindex="-1">${heading(title)}</h${level}>` : ''}<div class="body">${body}</div>${nav}</article>`;

// ---- a concept card --------------------------------------------------------------------------
function quizBody({ quiz, review }) {
  const { q, choices, answer, why, selected, answered, open, correct } = quiz;
  const verdict = !answered ? `It is ${LETTERS[answer]}.` : correct ? 'Right.' : `Not quite, it is ${LETTERS[answer]}.`;
  const option = (choice, i) => {
    const mark = open && i === answer ? 'good' : answered && i === selected ? 'bad' : '';
    return `<button type="button" class="opt ${mark}" data-action="choose" data-index="${i}"${open ? ' disabled' : ''}><b>${LETTERS[i]}</b><span>${esc(choice)}</span>${mark ? (mark === 'good' ? SYMBOL.tick : SYMBOL.close) : ''}</button>`;
  };
  const before = `<p class="links"><button type="button" class="link" data-action="reveal-quiz">Show the answer</button>${review ? '<button type="button" class="link" data-face="0">Read the card first</button>' : ''}</p>`;
  return `<h2 class="q" tabindex="-1">${heading(q)}</h2>${choices.map(option).join('')}${
    open ? `<p class="why" role="status" tabindex="-1"><b>${verdict}</b> ${esc(why)}</p>` : before
  }`;
}

function rateBody({ ratings, schedule, quiz, tldr }) {
  const set = ratings.find((r) => r.chosen);
  const note = set
    ? `${set.label} is set because your answer was ${quiz.correct ? 'right' : 'wrong'}. Press another one if it felt different.`
    : `${schedule}. Your answer decides when this card comes back.`;
  const button = (r) =>
    `<button type="button" data-action="rate" data-rating="${r.id}"${r.chosen ? ' class="on"' : ''}>${r.label}<small>${esc(r.interval)}</small></button>`;
  return `<p class="x s">${note}</p><div class="rate">${ratings.map(button).join('')}</div>${tldr ? longer('In one line', tldr) : ''}`;
}

/** The sheets of a card in reading order. `call` is what the button that leads to a sheet says. */
export function cardFaces(page) {
  const say = `${page.phrase ? `<blockquote>“${esc(page.phrase)}”</blockquote><button type="button" class="link" data-hide>Hide it and say it yourself</button>` : ''}${page.hook ? remember('Remember it as', page.hook) : ''}`;
  return [
    { id: 'meaning', name: page.title, body: text(page.meaning), call: 'What it is' },
    { id: 'why', name: 'Why it matters', body: text(page.why), call: 'Why it matters' },
    { id: 'when', name: 'When to use it', body: text(page.when), call: 'When to use it' },
    { id: 'example', name: 'Example', body: text(page.example), call: 'See an example' },
    { id: 'tradeoffs', name: 'Tradeoffs', body: text(page.tradeoffs), call: 'The tradeoffs' },
    say && { id: 'say', name: 'Say it in the interview', body: say, call: 'How to say it' },
    page.quiz && { id: 'quiz', name: 'Check yourself', body: quizBody(page), call: 'Check yourself' },
    { id: 'rate', name: 'How well did you know it?', body: rateBody(page), call: 'Rate it' },
  ].filter(Boolean);
}

/** The long version, one press away from every sheet of the card. */
const deeper = ({ details, types }) => `${points(details)}${types.length ? `<h3>Types and variations</h3>${points(types)}` : ''}`;
export const hasDeeper = ({ details, types }) => details.length + types.length > 0;

const placeOf = ({ review, module: m, n, difficulty }) =>
  `${review ? `Review ${review.position + 1} of ${review.total}, from` : `Card ${n} of ${m.total} in`} ${esc(m.title)}, ${difficulty.toLowerCase()}`;

function topOf(page, face) {
  if (face.id === 'meaning') return placeOf(page);
  const review = page.review ? `, review ${page.review.position + 1} of ${page.review.total}` : '';
  return `<b>${esc(page.title)}</b>${face.id === 'quiz' ? ', check yourself' : ''}${review}`;
}

/** One sheet of a card. With `aside` the long version lies on top of the sheet you were at. */
export function cardSheet(page, at, aside) {
  const faces = cardFaces(page);
  const face = faces[at];
  const next = faces[at + 1];
  const onward = next && (face.id !== 'quiz' || page.quiz.open) ? forward(next.call, { attrs: `data-face="${at + 1}"` }) : '';
  const middle = dots(faces, at, 'Parts of this card');
  if (aside) {
    const nav = row(back({ attrs: `data-face="${at}" aria-label="Back"` }), middle, onward);
    return sheet({ top: `<b>${esc(page.title)}</b>`, title: 'Go deeper', level: 2, body: deeper(page), nav });
  }
  const before = at
    ? { attrs: `data-face="${at - 1}" aria-label="Back"` }
    : page.previous && { href: page.previous.href, attrs: `aria-label="Previous card: ${esc(page.previous.title)}"` };
  const skip = !next && page.next ? `<a class="link skip" href="${page.next.href}">Skip to the next card</a>` : '';
  return sheet({
    top: topOf(page, face),
    title: face.id === 'quiz' ? '' : face.name, // the question is the heading
    level: at ? 2 : 1,
    body: face.body,
    nav: row(back(before), middle, onward || skip),
  });
}

/** Every sheet of a card under each other. A review has the question and the rating first. */
export function everySheet(page) {
  const asks = (face) => face.id === 'quiz' || face.id === 'rate';
  const faces = cardFaces(page);
  const notes = faces.filter((face) => !asks(face));
  if (hasDeeper(page)) notes.push({ id: 'deeper', name: 'Go deeper', body: deeper(page) });
  const recall = faces.filter(asks);
  const parts = (page.review ? [...recall, ...notes] : [...notes, ...recall]).map((face) =>
    sheet({
      id: face.id,
      top: topOf(page, face),
      title: face.id === 'quiz' ? '' : face.name,
      level: face.id === 'meaning' ? 1 : 2,
      body: face.body,
    }),
  );
  const cards = [page.previous && { ...page.previous, name: 'Previous card' }, page.next && { ...page.next, name: 'Next card' }]
    .filter(Boolean)
    .map((c) => `<a class="link" href="${c.href}">${c.name}: ${esc(c.title)}</a>`);
  return `<div class="all"><div class="obj" data-host>${icon(page.module.icon, 'hero')}</div>
    <p class="mode"><button type="button" class="link" data-all>One idea at a time</button></p>${parts.join('')}
    ${cards.length ? `<nav class="mode" aria-label="Other cards">${cards.join('')}</nav>` : ''}</div>`;
}

// ---- guided designs -----------------------------------------------------------------------
/** `runs`: this step has a system that can be watched, which takes the place of the text diagram. */
export function stepSheet(page, runs) {
  const { next, previous, category } = page;
  const onward = runs
    ? forward('Watch it run', { attrs: 'data-scene' })
    : next
      ? forward('Next', { href: next.href, attrs: `aria-label="Next: ${esc(next.name)}"` })
      : forward(page.finish, { attrs: 'data-action="finish-guided"' });
  const tags = page.tags.length ? `<p class="tags"><b>${esc(category.title)}:</b> ${page.tags.map(esc).join(', ')}</p>` : '';
  const diagram = page.diagram && !runs ? `<div class="draw"><pre tabindex="0" aria-label="Diagram">${esc(page.diagram)}</pre></div>` : '';
  return sheet({
    top: `<b>${esc(page.title)}</b>, step ${page.n} of ${page.total}, ${page.difficulty.toLowerCase()}${page.done ? ', done before' : ''}`,
    title: page.name,
    body: `${tags}${points(page.points)}${diagram}${page.last ? longer('The whole answer in 60 seconds', page.summary) : ''}`,
    nav: row(back(previous && { href: previous.href, attrs: 'aria-label="Back"' }), meter(page.n, page.total), onward),
  });
}

/** The system fills the room. index.js draws it into .sys. */
export const scene = ({ next }) =>
  `<section class="scene"><header><h1 tabindex="-1">Follow a request</h1></header><div class="sys"></div>${row(
    back({ attrs: 'data-scene aria-label="Back"' }),
    next ? forward(`Next: ${esc(next.name)}`, { href: next.href }) : '',
  )}</section>`;

// ---- practice -----------------------------------------------------------------------------
/** Key points stay secret until the answer names them or is checked. */
export const pointItem = (point, checked) =>
  `<li${point.hit ? ' class="y"' : ''}>${point.hit || checked ? esc(point.label) : 'Key point'}</li>`;

export function questionSheet(page) {
  const { checked, next, previous, last } = page;
  const answer = checked
    ? `<p class="cover" role="status" tabindex="-1">${esc(coverageLine(page.points))}</p>${longer('A strong answer', page.sample)}${last ? longer('The whole answer in 60 seconds', page.summary) : ''}`
    : '<p class="tip">Say the part, the reason and the tradeoff. Points fill in as you name them.</p>';
  const onward = !checked
    ? forward('Check it', { attrs: 'data-action="check-answer"' })
    : next
      ? forward('Next question', { href: next.href })
      : forward('Guided solution', { href: page.guided.href });
  const questions = page.questions.map((q) => ({ name: `Question ${q.n}`, href: q.href }));
  return sheet({
    top: `<b>${esc(page.title)}</b>, question ${page.n} of ${page.total}`,
    title: page.question,
    body: `<p class="prompt">${esc(page.prompt)}</p>
      <textarea aria-label="Your answer" data-input="draft" data-key="${esc(page.key)}" placeholder="Write what you would say out loud">${esc(page.draft)}</textarea>
      <ul class="keys" aria-label="Key points">${page.points.map((p) => pointItem(p, checked)).join('')}</ul>${answer}`,
    nav: row(back(previous && { href: previous.href, attrs: 'aria-label="Back"' }), dots(questions, page.n - 1, 'Questions'), onward),
  });
}

// ---- pages with one thing to say ----------------------------------------------------------
export function caughtUpSheet({ reviewed, upcoming, href }) {
  const day = { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' };
  const when = upcoming
    ? `The next card comes back ${upcoming.toLocaleString([], day)}.`
    : 'Rate a few cards and they will come back here when it is time.';
  return sheet({
    top: 'Review',
    title: 'All caught up',
    body: text(`${reviewed ? `You reviewed ${reviewed} ${reviewed === 1 ? 'card' : 'cards'}.` : 'Nothing is due right now.'} ${when}`),
    nav: row(forward('Keep learning', { href })),
  });
}

export const missingSheet = () =>
  sheet({
    top: 'This link leads nowhere',
    title: 'Page not found',
    body: text('It does not match any card or design. It may have been renamed.'),
    nav: row('<button type="button" class="link" data-action="library">Search</button>', forward('Go home', { href: '#/' })),
  });

// ---- beside and below the pile --------------------------------------------------------------
/** Quiet links under the object. */
export function footLinks(page) {
  const more = `<button type="button" data-more>More on this ${SYMBOL.down}</button>`;
  if (page.view === 'card') {
    return `<button type="button" data-all>All on one page</button>${hasDeeper(page) ? '<button type="button" data-aside>Go deeper</button>' : ''}${more}`;
  }
  if (page.view === 'guided') return more;
  if (page.view === 'practice') return `<a href="${page.guided.href}">Guided solution</a>${more}`;
  return '';
}

const linkList = (title, items) =>
  items.length
    ? `<section><h2>${title}</h2><p class="chips">${items.map((i) => `<a href="${i.href}">${esc(i.title)}</a>`).join('')}</p></section>`
    : '';

const books = (refs) => {
  const book = (r) => (r.source ? `<b>${esc(r.source)}</b> ${esc(r.chapter)}${r.section ? `, ${esc(r.section)}` : ''}` : esc(r.text));
  return refs.length ? `<section class="refs"><h2>Read more</h2><ul>${refs.map((r) => `<li>${book(r)}</li>`).join('')}</ul></section>` : '';
};

const outline = (steps, n) =>
  `<section><h2>Steps</h2><ol class="outline">${steps
    .map((s) => `<li><a href="${s.href}"${s.n === n ? ' aria-current="step"' : ''}>${esc(s.name)}</a></li>`)
    .join('')}</ol></section>`;

/** Everything that belongs to the page but not on a sheet, in two columns: designs, concepts, steps, books. */
export function related(page) {
  const columns = {
    card: () => [linkList('Used in these designs', page.applied), books(page.refs)],
    guided: () => [
      outline(page.steps, page.n),
      `${page.practice ? linkList('Answer it yourself', [{ title: `Practice with ${page.practice.questions} questions`, href: page.practice.href }]) : ''}${linkList('Concepts used', page.concepts)}${books(page.refs)}`,
    ],
    practice: () => [
      `${linkList('Guided solution', [{ title: 'Walk through it step by step', href: page.guided.href }])}${page.weak.length ? `<section><h2>Your weak topics</h2><p>${page.weak.map((w) => esc(w.tag)).join(', ')}</p></section>` : ''}`,
      books(page.refs),
    ],
  }[page.view];
  if (!columns) return '';
  return `<section class="more" aria-label="More on this">${columns()
    .filter(Boolean)
    .map((column) => `<div>${column}</div>`)
    .join('')}
    <p class="fine">The explanations are original. The books cover each idea in depth. <button type="button" data-action="back-top">Back to top</button></p></section>`;
}
