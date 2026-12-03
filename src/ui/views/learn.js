import { esc, layout, row, refList, sessionBox, titleBlock, nextReviewLine, shortTitle } from '../components.js';
import { href } from '../../core/router.js';
import { progressKey } from '../../core/content.js';
import { previewRatings } from '../../core/scheduler.js';

const LETTERS = ['A', 'B', 'C', 'D'];

function quizBlock(card, quizState) {
  const q = card.quiz;
  if (!q) return '';
  const selected = quizState?.selected ?? null;
  const answered = selected !== null;
  const choices = q.choices
    .map((choice, i) => {
      let cls = 'choice';
      if (answered && i === q.answer) cls += ' selected correct';
      else if (answered && i === selected) cls += ' selected wrong';
      return `<button type="button" class="${cls}" data-action="choose" data-index="${i}"${answered ? ' aria-disabled="true"' : ''}><strong>${LETTERS[i]}</strong>${esc(choice)}</button>`;
    })
    .join('');
  const verdict = answered ? (selected === q.answer ? 'Correct.' : `Not quite — the answer is ${LETTERS[q.answer]}.`) : '';
  return `<section class="recall" aria-labelledby="recall-q">
    <h4>Active recall · answer before you peek</h4>
    <div class="question" id="recall-q">${esc(q.q)}</div>
    <div class="choices">${choices}</div>
    ${answered || quizState?.revealed ? `<div class="answer-box" role="status"><b>${esc(verdict || `Answer: ${LETTERS[q.answer]}.`)}</b> ${esc(q.why)}</div>` : ''}
    ${answered ? '' : '<div class="actions"><button type="button" class="secondary" data-action="reveal-quiz">Show answer</button></div>'}
  </section>`;
}

function ratingBlock(card, store) {
  const pkey = progressKey('card', card.id);
  const p = store.progressFor(pkey);
  const base = p?.prevSched && p.lastRating ? p.prevSched : p;
  const options = previewRatings(base ?? {});
  return `<section class="rating" aria-label="Rate your recall">
    <div class="label">How well did you know it?</div>
    ${options
      .map(
        (r) =>
          `<button type="button" class="rate ${r.tone}${p?.lastRating === r.id ? ' chosen' : ''}" data-action="rate" data-rating="${r.id}">${r.label}<span>${esc(r.interval)}</span></button>`,
      )
      .join('')}
    <span class="rating-note">${nextReviewLine(p)}</span>
  </section>`;
}

export function cardMain(ctx, card, { counter, reviewMode = false }) {
  const { index, session, store } = ctx;
  const module = index.moduleById.get(card.moduleId);
  const done = module.cards.map((c) => Boolean(store.progressFor(progressKey('card', c.id))));
  const details = card.details ?? [];
  const types = card.types ?? [];
  const extras =
    details.length || types.length
      ? `<div class="grid2">
          ${details.length ? `<div class="mini"><b>Deeper notes</b><ul class="detail-list">${details.map((d) => `<li>${esc(d)}</li>`).join('')}</ul></div>` : ''}
          ${types.length ? `<div class="mini"><b>Types and variations</b><ul class="detail-list">${types.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
        </div>`
      : '';
  const nav = reviewMode
    ? ''
    : `<div class="actions card-nav">
        ${card.globalIndex > 0 ? `<a class="ghost" href="${href('learn', index.cards[card.globalIndex - 1].id)}">← Previous</a>` : ''}
        ${card.globalIndex < index.cards.length - 1 ? `<a class="ghost" href="${href('learn', index.cards[card.globalIndex + 1].id)}">Next card →</a>` : ''}
      </div>`;
  return `${titleBlock({ item: card, kicker: card.moduleTitle, counter, dash: { total: module.cards.length, current: card.indexInModule + 1, done } })}
    <section class="definition-list">
      ${row('What it means', esc(card.meaning))}
      ${row('Why it matters', esc(card.why))}
      ${row('When to use it', esc(card.when))}
      ${row('Example', esc(card.example))}
      ${row('Tradeoffs', esc(card.tradeoffs), true)}
      ${row('Say it in the interview', card.phrase ? `“${esc(card.phrase)}”` : '')}
      ${row('Memory hook', esc(card.hook), true)}
    </section>
    ${extras}
    ${card.tldr ? `<div class="sleepy"><b>In one line:</b> ${esc(card.tldr)}</div>` : ''}
    ${quizBlock(card, session.quiz.get(card.id))}
    ${ratingBlock(card, store)}
    ${nav}`;
}

export function cardRight(ctx, card) {
  const { index } = ctx;
  const applied = (index.appliedIn.get(card.id) ?? []).map((id) => index.guidedById.get(id)).filter(Boolean);
  return `${applied.length ? `<h4>Applied in</h4><ul class="link-list">${applied.map((g) => `<li><a href="${href('guided', g.id)}">→ ${esc(shortTitle(g.title))}</a></li>`).join('')}</ul>` : ''}
    ${refList(index, card.refs)}
    ${sessionBox(ctx)}`;
}

export function learnView(ctx, card) {
  const counter = `Card ${card.indexInModule + 1} of ${card.moduleSize} · ${card.globalIndex + 1}/${ctx.index.cards.length} overall`;
  return layout(ctx, { current: card, main: cardMain(ctx, card, { counter }), right: cardRight(ctx, card) });
}

export function reviewView(ctx) {
  const { session, index } = ctx;
  const queue = session.reviewQueue ?? [];
  const position = session.reviewPosition ?? 0;
  const card = index.cardById.get(queue[position]);
  if (!card) {
    const upcoming = index.cards
      .map((c) => ctx.store.progressFor(progressKey('card', c.id))?.nextReviewAt)
      .filter(Boolean)
      .sort()[0];
    const main = `<div class="learn-title"><div><h1 tabindex="-1">All caught up</h1></div></div>
      <p class="copy" style="margin-top:22px">${queue.length ? `You reviewed ${queue.length} card${queue.length === 1 ? '' : 's'}.` : 'Nothing is due right now.'} ${upcoming ? `Next card comes due ${esc(new Date(upcoming).toLocaleString())}.` : 'Review cards in the Learn path to start your schedule.'}</p>
      <div class="actions"><a class="primary" href="${href('learn', ctx.store.get().lastVisited.learn ?? index.cards[0].id)}">Back to the learning path</a></div>`;
    return layout(ctx, { current: null, main, right: sessionBox(ctx) });
  }
  const counter = `Review ${position + 1} of ${queue.length}`;
  return layout(ctx, { current: card, main: cardMain(ctx, card, { counter, reviewMode: true }), right: cardRight(ctx, card) });
}
