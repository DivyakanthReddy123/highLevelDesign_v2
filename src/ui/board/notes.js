/** Every page except the map: notes on the board, with the object they belong to beside them. */
import { esc, heading, SYMBOL } from '../kit/dom.js';
import { coverageLine } from '../model.js';
import { key, place, stand } from './parts.js';

const LETTERS = 'ABCD';
const list = (items) => `<ul>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
const links = (items) => `<div class="links">${items.map((i) => `<a href="${i.href}">${esc(i.title)}</a>`).join('')}</div>`;
const books = (refs) =>
  refs.length
    ? `<section class="refs"><h2>Read more</h2><ul>${refs
        .map(
          (r) =>
            `<li>${r.source ? `<b>${esc(r.source)}</b> ${esc(r.chapter)}${r.section ? `, ${esc(r.section)}` : ''}` : esc(r.text)}</li>`,
        )
        .join('')}</ul></section>`
    : '';
const NOTE = `<p class="fine">The explanations are original. The books cover each idea in depth. <button type="button" data-action="back-top">Back to top</button></p>`;

// ---- a concept card ------------------------------------------------------------------------
export function quizSection({ quiz }) {
  if (!quiz) return '';
  const verdict = !quiz.answered ? `It is ${LETTERS[quiz.answer]}.` : quiz.correct ? 'Right.' : `Not quite, it is ${LETTERS[quiz.answer]}.`;
  const option = (text, i) =>
    `<button type="button" class="opt${quiz.open && i !== quiz.answer ? ' dim' : ''}" data-action="choose" data-index="${i}"${quiz.answered ? ' disabled' : ''}><b>${LETTERS[i]}</b><span>${esc(text)}</span></button>`;
  return `<section class="quiz"><h2>Check yourself</h2><p class="q">${esc(quiz.q)}</p>${quiz.choices.map(option).join('')}
    ${quiz.open ? `<p class="why" role="status" tabindex="-1"><strong>${verdict}</strong> ${esc(quiz.why)}</p>` : '<button type="button" class="text" data-action="reveal-quiz">Show the answer</button>'}</section>`;
}

export function rateSection({ ratings, schedule, quiz, module }) {
  const set = ratings.find((r) => r.chosen);
  const why = set
    ? `${set.label} is set because your answer was ${quiz.correct ? 'right' : 'wrong'}. Press another one if it felt different.`
    : `${schedule}.`;
  return `<section class="known"><h2>How well did you know it?</h2><div class="rate">${ratings
    .map((r) =>
      key(`${r.label}<small>${esc(r.interval)}</small>`, r.chosen ? module.family : 'n', {
        attrs: `data-action="rate" data-rating="${r.id}"`,
      }),
    )
    .join('')}</div><p class="soft">${why}</p></section>`;
}

function cardPage(page, { deeper }) {
  const { module: m, review } = page;
  const stops = review
    ? review.cards.map((c, i) => ({ text: c.title, done: c.reviewed, here: i === review.position }))
    : m.cards.map((c) => ({ text: c.title, href: c.href, done: c.reviewed, here: c.id === page.id }));
  const where = review
    ? `Review ${review.position + 1} of ${review.total}, from ${esc(m.title)}. ${page.difficulty}.`
    : `Card ${page.n} of ${m.total} in ${esc(m.title)}. ${page.difficulty}.`;
  const recall = quizSection(page) + rateSection(page);
  const notes = `<p class="big">${esc(page.meaning)}</p>
    <div class="two"><section><h2>Why it matters</h2><p>${esc(page.why)}</p></section><section><h2>When to use it</h2><p>${esc(page.when)}</p></section></div>
    <section class="box"><h2>Example</h2><p>${esc(page.example)}</p></section>
    <section><h2>Tradeoffs</h2><p>${esc(page.tradeoffs)}</p></section>
    ${page.phrase ? `<section class="say"><h2>Say it in the interview</h2><blockquote>“${esc(page.phrase)}”</blockquote><button type="button" class="text" data-hide>Hide it and say it yourself</button></section>` : ''}
    ${page.hook ? `<div class="hook"><small>Remember it as</small><span><i></i>${esc(page.hook)}</span></div>` : ''}
    ${page.tldr ? `<p class="short"><b>In one line:</b> ${esc(page.tldr)}</p>` : ''}
    ${page.details.length || page.types.length ? `<details${deeper ? ' open' : ''}><summary>Go deeper</summary>${list(page.details)}${page.types.length ? `<h3>Types and variations</h3>${list(page.types)}` : ''}</details>` : ''}`;
  const foot =
    page.previous || page.next
      ? `<nav class="foot" aria-label="Other cards">${page.previous ? key('Previous', 'n', { href: page.previous.href }) : ''}${page.next ? key(`Next card ${SYMBOL.right}`, 'n', { href: page.next.href }) : ''}</nav>`
      : '';
  return `<div class="page ${m.family}">${place({ picture: m.icon, title: review ? 'Your review' : m.title, label: review ? 'Cards to review' : 'Cards in this module', stops })}
    <article class="notes"><p class="where">${where}</p><h1 tabindex="-1">${heading(page.title)}</h1>
    ${review ? `${recall}<hr>${notes}` : `${notes}${recall}`}${foot}
    ${page.applied.length ? `<section><h2>Used in these designs</h2>${links(page.applied)}</section>` : ''}${books(page.refs)}${NOTE}</article></div>`;
}

// ---- guided designs -----------------------------------------------------------------------
function guidedPage(page, { runs }) {
  const { category: c, next } = page;
  const stops = page.steps.map((s) => ({ text: s.name, href: s.href, done: s.n < page.n, here: s.n === page.n }));
  const picture = runs
    ? '<div class="sys"></div>'
    : page.diagram
      ? `<pre tabindex="0" aria-label="Diagram">${esc(page.diagram)}</pre>`
      : '';
  return `<div class="page ${c.family}">${place({ picture: c.icon, title: page.title, label: 'Steps', stops })}
    <article class="notes"><p class="where">Step ${page.n} of ${page.total} in ${esc(page.title)}. ${page.difficulty}${page.done ? ', done before' : ''}.</p><h1 tabindex="-1">${heading(page.name)}</h1>
    ${page.tags.length ? `<p class="tags"><b>${esc(c.title)}:</b> ${page.tags.map(esc).join(', ')}</p>` : ''}
    <ul class="pts">${page.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>${picture}
    ${page.last ? `<section class="box"><h2>The whole answer in 60 seconds</h2><p>${esc(page.summary)}</p></section>` : ''}
    <div class="foot">${page.previous ? key('Back', 'n', { href: page.previous.href }) : ''}${
      next
        ? key(`Next: ${esc(next.name)} ${SYMBOL.right}`, c.family, { href: next.href })
        : key(`${page.finish} ${SYMBOL.right}`, c.family, { attrs: 'data-action="finish-guided"' })
    }</div>
    ${page.practice ? `<section><h2>Answer it yourself</h2>${links([{ title: `Practice with ${page.practice.questions} questions`, href: page.practice.href }])}</section>` : ''}
    ${page.concepts.length ? `<section><h2>Concepts used</h2>${links(page.concepts)}</section>` : ''}${books(page.refs)}${NOTE}</article></div>`;
}

// ---- practice -----------------------------------------------------------------------------
/** Key points stay secret until the answer names them or is checked. */
export const pointItem = (point, checked) =>
  `<li${point.hit ? ' class="y"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path class="bx" d="M4 4.6 19.6 4 20 19.7 4.4 20Z"/>${point.hit ? '<path class="tk" d="M5 12.6 10.4 18 23 2.4"/>' : ''}</svg>${point.hit || checked ? esc(point.label) : 'Key point'}</li>`;

export function answerSection(page) {
  const points = `<ul class="keys" aria-label="Key points">${page.points.map((p) => pointItem(p, page.checked)).join('')}</ul>`;
  if (!page.checked) {
    return `<div class="answer">${points}<p class="soft">Write what you would say out loud: the part, the reason and the tradeoff. Points fill in as you name them.</p>
      <div class="foot">${page.previous ? key('Back', 'n', { href: page.previous.href }) : ''}${key('Check my answer', page.category.family, { attrs: 'data-action="check-answer"' })}</div></div>`;
  }
  const forward = page.next
    ? key(`Next question ${SYMBOL.right}`, page.category.family, { href: page.next.href })
    : key(`Compare with the guided solution ${SYMBOL.right}`, page.category.family, { href: page.guided.href });
  return `<div class="answer">${points}<p class="cover" role="status" tabindex="-1">${esc(coverageLine(page.points))}</p>
    <section class="box"><h2>A strong answer</h2><p>${esc(page.sample)}</p></section>
    ${page.last ? `<section class="box"><h2>The whole answer in 60 seconds</h2><p>${esc(page.summary)}</p></section>` : ''}
    <div class="foot">${page.previous ? key('Back', 'n', { href: page.previous.href }) : ''}${forward}</div></div>`;
}

function practicePage(page) {
  const { category: c } = page;
  const stops = page.questions.map((q) => ({ text: `Question ${q.n}`, href: q.href, done: q.checked, here: q.n === page.n }));
  return `<div class="page ${c.family}">${place({ picture: c.icon, title: page.title, label: 'Questions', stops })}
    <article class="notes"><p class="where">Question ${page.n} of ${page.total} in ${esc(page.title)}</p><h1 class="long" tabindex="-1">${heading(page.question)}</h1>
    <p class="lead">${esc(page.prompt)}</p>
    <textarea aria-label="Your answer" data-input="draft" data-key="${esc(page.key)}" placeholder="Write it on the board">${esc(page.draft)}</textarea>
    ${answerSection(page)}
    <section><h2>Guided solution</h2>${links([{ title: 'Walk through it step by step', href: page.guided.href }])}</section>
    ${page.weak.length ? `<section><h2>Your weak topics</h2><p>${page.weak.map((w) => esc(w.tag)).join(', ')}</p></section>` : ''}${books(page.refs)}${NOTE}</article></div>`;
}

// ---- pages with one thing to say ----------------------------------------------------------
const single = (picture, tone, title, text, keys) =>
  `<div class="alone ${tone}">${stand(picture)}<h1 tabindex="-1">${title}</h1><p class="lead">${text}</p><div class="foot">${keys}</div></div>`;

function caughtUp(page) {
  const done = page.reviewed ? `You reviewed ${page.reviewed} ${page.reviewed === 1 ? 'card' : 'cards'}.` : 'Nothing is due right now.';
  const when = page.upcoming
    ? `The next card comes back ${esc(page.upcoming.toLocaleString([], { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}.`
    : 'Rate a few cards and they will come back here when it is time.';
  return single('timer', 'blue', 'All caught up', `${done} ${when}`, key(`Keep learning ${SYMBOL.right}`, 'blue', { href: page.href }));
}

const missing = () =>
  single(
    'here',
    'pink',
    'Page not found',
    'That link does not match any card or design. It may have been renamed.',
    `${key('Open the map', 'pink', { href: '#/' })}${key('Search', 'n', { attrs: 'data-action="library"' })}`,
  );

/** `options`: deeper = "Go deeper" is open, runs = this step has a diagram that can run. */
export function notes(page, options) {
  if (page.view === 'card') return cardPage(page, options);
  if (page.view === 'guided') return guidedPage(page, options);
  if (page.view === 'practice') return practicePage(page);
  return page.view === 'caught-up' ? caughtUp(page) : missing();
}
