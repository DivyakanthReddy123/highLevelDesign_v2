/**
 * Board and Deck lay the same page out differently. These tests make sure that neither one drops
 * a text or a link, and that both keep answers secret until the learner asks for them.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as content from '../content/index.js';
import { buildContentIndex } from '../src/core/content.js';
import { createStore } from '../src/core/store.js';
import { escapeHtml } from '../src/lib/text.js';
import { cardPage, caughtUpPage, draftKey, guidedPage, missingPage, practicePage } from '../src/ui/model.js';
import { notes } from '../src/ui/board/notes.js';
import {
  cardFaces,
  cardSheet,
  caughtUpSheet,
  everySheet,
  footLinks,
  hasDeeper,
  missingSheet,
  questionSheet,
  related,
  stepSheet,
} from '../src/ui/deck/faces.js';

const index = buildContentIndex(content);

function learner() {
  const store = createStore({ key: 'k', now: () => Date.parse('2026-03-10T09:00:00') });
  return { index, store, session: { quiz: new Map(), drafts: new Map(), feedback: new Map() } };
}

const onePile = (page) =>
  cardFaces(page)
    .map((_, i) => cardSheet(page, i, false))
    .join('') + (hasDeeper(page) ? cardSheet(page, 0, true) : '');

/** The whole page in every way it can be shown. */
const DRAWINGS = {
  card: {
    Board: (page) => notes(page, { deeper: false }),
    'Deck, one idea at a time': (page) => onePile(page) + footLinks(page) + related(page),
    'Deck, all on one page': (page) => everySheet(page) + related(page),
  },
  guided: {
    Board: (page) => notes(page, { runs: false }),
    Deck: (page) => stepSheet(page, false) + footLinks(page) + related(page),
  },
  practice: {
    Board: (page) => notes(page, {}),
    Deck: (page) => questionSheet(page) + footLinks(page) + related(page),
  },
};

const plain = (html) => html.replace(/<[^>]*>/g, '');

function assertShows(page, { texts = [], links = [] }) {
  for (const [design, draw] of Object.entries(DRAWINGS[page.view])) {
    const html = draw(page);
    const words = plain(html);
    const where = `${design}: ${page.view} ${page.id}${page.n ? ` ${page.n}` : ''}`;
    for (const t of texts.flat().filter(Boolean)) assert.ok(words.includes(escapeHtml(t)), `${where} leaves out "${t}"`);
    for (const link of links.flat().filter(Boolean))
      assert.ok(html.includes(`href="${link.href}"`), `${where} has no link to ${link.href}`);
  }
}

const books = (refs) => refs.flatMap((r) => (r.source ? [r.source, r.chapter, r.section] : [r.text]));

test('both designs show everything a card has', () => {
  const ctx = learner();
  for (const card of index.cards) {
    if (card.quiz) ctx.session.quiz.set(card.id, { selected: null, revealed: true });
    const page = cardPage(ctx, card);
    assertShows(page, {
      texts: [
        ...[page.title, page.meaning, page.why, page.when, page.example, page.tradeoffs],
        ...[page.phrase, page.hook, page.tldr, page.details, page.types, page.module.title],
        ...[page.quiz?.q, page.quiz?.choices, page.quiz?.why, page.ratings.map((r) => r.interval)],
        ...[page.applied.map((d) => d.title), books(page.refs)],
      ],
      links: [page.previous, page.next, page.applied],
    });
  }
});

test('both designs show everything a step of a guided design has', () => {
  const ctx = learner();
  for (const design of index.guided) {
    design.steps.forEach((_, i) => {
      const page = guidedPage(ctx, design, i + 1);
      assertShows(page, {
        texts: [
          ...[page.title, page.name, page.points, page.diagram, page.tags, page.last && page.summary],
          ...[page.steps.map((s) => s.name), page.concepts.map((c) => c.title), books(page.refs)],
        ],
        links: [page.previous, page.next, page.practice, page.steps, page.concepts],
      });
    });
  }
});

test('both designs show everything a practice question has', () => {
  const ctx = learner();
  ctx.store.recordReview('card:x', { rating: 'again', score: 0, tags: ['Weak <topic>'] });
  for (const set of index.practice) {
    set.stages.forEach((_, i) => {
      ctx.session.drafts.set(draftKey(set.id, i + 1), 'My <b>draft</b>');
      ctx.session.feedback.set(draftKey(set.id, i + 1), { hits: [], coverage: 0 });
      const page = practicePage(ctx, set, i + 1);
      assertShows(page, {
        texts: [
          ...[page.title, page.question, page.prompt, page.draft, page.sample, page.last && page.summary],
          ...[page.points.map((p) => p.label), page.weak.map((w) => w.tag), books(page.refs)],
        ],
        links: [page.previous, page.next, page.questions, page.guided],
      });
    });
  }
});

test('answers stay secret until the learner asks for them', () => {
  const ctx = learner();
  const card = index.cards.find((c) => c.quiz);
  const set = index.practice[0];
  for (const [design, draw] of Object.entries(DRAWINGS.card)) {
    assert.ok(!plain(draw(cardPage(ctx, card))).includes(escapeHtml(card.quiz.why)), `${design} gives the quiz away`);
  }
  for (const [design, draw] of Object.entries(DRAWINGS.practice)) {
    const words = plain(draw(practicePage(ctx, set, 1)));
    assert.ok(!words.includes(escapeHtml(set.stages[0].sample)), `${design} gives the answer away`);
    assert.equal(words.split('Key point').length - 1 >= set.stages[0].keywords.length, true, `${design} names key points too early`);
  }
});

test('a review names its place and keeps the learner in the review', () => {
  const ctx = learner();
  const card = index.cards.find((c) => c.quiz);
  const page = cardPage(ctx, card, {
    position: 1,
    total: 3,
    cards: index.cards.slice(0, 3).map((c) => ({ title: c.title, reviewed: false })),
  });
  for (const [design, draw] of Object.entries(DRAWINGS.card)) {
    const words = plain(draw(page)).toLowerCase();
    assert.ok(words.includes('review 2 of 3'), design);
    assert.ok(!words.includes('next card'), design);
  }
});

test('pages with one thing to say', () => {
  const ctx = learner();
  ctx.store.recordReview(`card:${index.cards[0].id}`, { rating: 'good', score: 1 });
  const done = caughtUpPage(ctx, 1);
  for (const html of [notes(done, {}), caughtUpSheet(done)]) {
    assert.match(plain(html), /All caught up/);
    assert.match(plain(html), /You reviewed 1 card\. The next card comes back /);
    assert.ok(html.includes(`href="${done.href}"`));
  }
  for (const html of [notes(missingPage(), {}), missingSheet()]) {
    assert.match(plain(html), /Page not found/);
    assert.ok(html.includes('href="#/"') && html.includes('data-action="library"'));
  }
});

test('text from the content is never read as markup', () => {
  const ctx = learner();
  const bad = '<img src=x onerror=alert(1)>';
  const card = {
    ...index.cards[0],
    title: bad,
    meaning: bad,
    phrase: bad,
    details: [bad],
    quiz: { q: bad, choices: [bad, bad], answer: 0, why: bad },
  };
  ctx.session.quiz.set(card.id, { selected: 0, revealed: true });
  for (const [design, draw] of Object.entries(DRAWINGS.card)) assert.ok(!draw(cardPage(ctx, card)).includes('<img src=x'), design);
});
