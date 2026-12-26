import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as content from '../content/index.js';
import { buildContentIndex } from '../src/core/content.js';
import { parseHash } from '../src/core/router.js';
import { createStore } from '../src/core/store.js';
import {
  cardPage,
  caughtUpPage,
  coverageLine,
  draftKey,
  guidedPage,
  homePage,
  nextCard,
  practicePage,
  shortTitle,
  stripNumber,
} from '../src/ui/model.js';

const index = buildContentIndex(content);

function learner(now = () => Date.parse('2026-03-10T09:00:00')) {
  const store = createStore({ key: 'k', now });
  return { index, store, session: { quiz: new Map(), drafts: new Map(), feedback: new Map() } };
}

const review = ({ store }, card, rating = 'good') => store.recordReview(`card:${card.id}`, { rating, score: 1, title: card.title });

/** Every link a model holds, however deep. */
function links(value) {
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, v]) => (key === 'href' ? [v] : links(v)));
}

function assertLinksWork(page) {
  for (const link of links(page)) {
    const { section, id, step } = parseHash(link);
    const where = `${page.view} ${page.id ?? ''} → ${link}`;
    if (section === 'home' || section === 'review') continue;
    const item = { learn: index.cardById, guided: index.guidedById, practice: index.practiceById }[section]?.get(id);
    assert.ok(item, where);
    if (section !== 'learn') assert.ok(step <= (item.steps ?? item.stages).length, where);
  }
}

test('home greets a new learner with the first card and nothing to review', () => {
  const page = homePage(learner());
  assert.equal(page.fresh, true);
  assert.equal(page.review, null);
  assert.equal(page.open, null);
  assert.equal(page.current, 0);
  assert.equal(page.nextUp.id, index.cards[0].id);
  assert.equal(page.modules.length, index.modules.length);
  assert.equal(
    page.categories.reduce((sum, c) => sum + c.designs.length, 0),
    index.guided.length,
    'every design is in a category',
  );
  assertLinksWork(page);
});

test('home follows the learner: finished modules, due reviews and the design that is open', () => {
  let now = Date.parse('2026-03-10T09:00:00');
  const ctx = learner(() => now);
  const [first, second] = index.modules;
  for (const card of first.cards) review(ctx, card);
  ctx.store.markVisited('learn', first.cards.at(-1).id);
  ctx.store.markVisited('guided', index.guided[0].id, 3);
  now += 3 * 86_400_000;
  const page = homePage(ctx);
  assert.equal(page.modules[0].finished, true);
  assert.equal(page.modules[1].finished, false);
  assert.equal(page.current, 1);
  assert.equal(page.nextUp.id, second.cards[0].id);
  assert.equal(page.review.count, first.cards.length);
  assert.equal(page.open.place, `step 3 of ${index.guided[0].steps.length}`);
  assertLinksWork(page);
});

test('the next card is the open one, then the first new one after it, then any new one', () => {
  const ctx = learner();
  const [a, b, c] = index.cards;
  assert.equal(nextCard(ctx), a);
  ctx.store.markVisited('learn', b.id);
  assert.equal(nextCard(ctx), b, 'a card that was opened but never reviewed');
  review(ctx, b);
  assert.equal(nextCard(ctx), c);
  ctx.store.markVisited('learn', index.cards.at(-1).id);
  review(ctx, index.cards.at(-1));
  assert.equal(nextCard(ctx), a, 'nothing new after the last card, so it starts over with what was skipped');
  for (const card of index.cards) review(ctx, card);
  assert.equal(nextCard(ctx), index.cards.at(-1));
});

test('every card, step and question has a complete page whose links work', () => {
  const ctx = learner();
  for (const card of index.cards) {
    const page = cardPage(ctx, card);
    for (const part of ['title', 'meaning', 'why', 'when', 'example', 'tradeoffs', 'difficulty'])
      assert.ok(page[part], `${card.id}: ${part}`);
    assert.equal(page.ratings.length, 4);
    assertLinksWork(page);
  }
  for (const design of index.guided) {
    design.steps.forEach((step, i) => {
      const page = guidedPage(ctx, design, i + 1);
      assert.ok(page.points.length, `${design.id} step ${i + 1} says nothing`);
      assert.equal(page.last, i === design.steps.length - 1);
      assertLinksWork(page);
    });
  }
  for (const set of index.practice) {
    set.stages.forEach((stage, i) => {
      const page = practicePage(ctx, set, i + 1);
      assert.ok(page.question && page.sample && page.points.length, `${set.id} question ${i + 1}`);
      assertLinksWork(page);
    });
  }
});

test('a step or question number that is too high shows the last one', () => {
  const ctx = learner();
  assert.equal(guidedPage(ctx, index.guided[0], 99).n, index.guided[0].steps.length);
  assert.equal(practicePage(ctx, index.practice[0], 99).n, index.practice[0].stages.length);
});

test('a quiz stays closed until it is answered or revealed', () => {
  const ctx = learner();
  const card = index.cards.find((c) => c.quiz);
  const quiz = () => cardPage(ctx, card).quiz;
  assert.deepEqual([quiz().open, quiz().answered, quiz().correct], [false, false, false]);
  ctx.session.quiz.set(card.id, { selected: null, revealed: true });
  assert.deepEqual([quiz().open, quiz().answered], [true, false]);
  ctx.session.quiz.set(card.id, { selected: card.quiz.answer, revealed: true });
  assert.deepEqual([quiz().answered, quiz().correct], [true, true]);
});

test('rating buttons keep their intervals after the quiz recorded a first rating', () => {
  const ctx = learner();
  const card = index.cards.find((c) => c.quiz);
  const ratings = () => cardPage(ctx, card).ratings;
  const intervals = () => ratings().map((r) => r.interval);
  const before = intervals();
  ctx.session.quiz.set(card.id, { selected: card.quiz.answer, revealed: true });
  review(ctx, card);
  assert.deepEqual(intervals(), before);
  const chosen = ratings().filter((r) => r.chosen);
  assert.deepEqual(
    chosen.map((r) => r.id),
    ['good'],
  );
});

test('a review has no neighbors, a normal card has', () => {
  const ctx = learner();
  const card = index.cards[1];
  assert.ok(cardPage(ctx, card).previous && cardPage(ctx, card).next);
  const page = cardPage(ctx, card, { position: 0, total: 1, cards: [] });
  assert.deepEqual([page.previous, page.next], [null, null]);
});

test('caught up names the next review that is coming', () => {
  const ctx = learner();
  assert.equal(caughtUpPage(ctx, 0).upcoming, null);
  review(ctx, index.cards[0], 'easy');
  review(ctx, index.cards[1], 'hard');
  assert.equal(caughtUpPage(ctx, 2).upcoming.toISOString(), ctx.store.progressFor(`card:${index.cards[1].id}`).nextReviewAt);
});

test('key points light up while you write and stay as they were checked', () => {
  const ctx = learner();
  const set = index.practice[0];
  const [word] = [set.stages[0].keywords[0]].flat();
  assert.equal(practicePage(ctx, set, 1).points.filter((p) => p.hit).length, 0);
  ctx.session.drafts.set(draftKey(set.id, 1), `I would talk about ${word}.`);
  assert.equal(practicePage(ctx, set, 1).points[0].hit, true);
  assert.equal(practicePage(ctx, set, 1).checked, false);
});

test('texts for people', () => {
  assert.equal(stripNumber('3. API design'), 'API design');
  assert.equal(shortTitle('Design a URL Shortener'), 'URL Shortener');
  const points = [
    { label: 'cache', hit: true },
    { label: 'TTL', hit: false },
    { label: 'eviction', hit: false },
  ];
  assert.equal(coverageLine(points), 'You covered 1 of 3 key points. Still missing: TTL, eviction.');
  assert.equal(coverageLine(points.slice(0, 1)), 'You covered 1 of 1 key points.');
});
