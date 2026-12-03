import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as content from '../content/index.js';
import { validateContent } from '../scripts/lib/validate-content.js';
import { buildContentIndex, progressKey } from '../src/core/content.js';

test('content passes validation with zero errors', () => {
  const { errors } = validateContent(content);
  assert.deepEqual(errors, [], `\n${errors.join('\n')}`);
});

test('content index resolves every card, design and practice set', () => {
  const index = buildContentIndex(content);
  assert.ok(index.cards.length > 0);
  for (const card of index.cards) assert.equal(index.cardById.get(card.id), card);
  for (const g of index.guided) assert.equal(index.guidedById.get(g.id), g);
  for (const p of index.practice) {
    assert.ok(index.guidedById.has(p.guidedId), `practice ${p.id} has no guided design`);
  }
});

test('global card order is contiguous and matches module order', () => {
  const index = buildContentIndex(content);
  index.cards.forEach((card, i) => assert.equal(card.globalIndex, i));
  const flattened = index.modules.flatMap((m) => m.cards.map((c) => c.id));
  assert.deepEqual(
    flattened,
    index.cards.map((c) => c.id),
  );
});

test('every structured reference formats to a readable label', () => {
  const index = buildContentIndex(content);
  const all = [...index.cards, ...index.guided].flatMap((item) => item.refs ?? []);
  for (const ref of all) assert.ok(index.formatRef(ref).text.length > 3, JSON.stringify(ref));
});

test('progress keys are namespaced by kind', () => {
  assert.equal(progressKey('card', 'cache-aside'), 'card:cache-aside');
  assert.notEqual(progressKey('guided', 'x'), progressKey('practice', 'x'));
});

test('validator catches broken content', () => {
  const broken = {
    modules: [
      {
        id: 'm',
        title: 'M',
        summary: 'S',
        cards: [
          { id: 'Bad Id', title: 'T', quiz: { q: 'Q', choices: ['a', 'a', 'b'], answer: 5, why: '' }, refs: [{ src: 'ddia', ch: 99 }] },
        ],
      },
    ],
    designs: [
      {
        guided: {
          id: 'g',
          title: 'G',
          category: 'nope',
          difficulty: 'medium',
          concepts: ['missing'],
          refs: [],
          steps: [{ name: '1. Step', points: [] }],
          summary: '',
        },
      },
    ],
    categories: [],
    sources: content.sources,
  };
  const { errors } = validateContent(broken);
  const text = errors.join('\n');
  for (const expected of [
    'invalid id',
    'exactly 4 choices',
    'no chapter 99',
    'unknown category',
    'is not a card id',
    'must not be numbered',
    'needs points',
    'missing summary',
  ]) {
    assert.match(text, new RegExp(expected), `expected an error containing "${expected}"`);
  }
});
