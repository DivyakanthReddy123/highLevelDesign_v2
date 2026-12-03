import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHash, href } from '../src/core/router.js';
import { createStore } from '../src/core/store.js';
import { computeStreak, dayKey, formatInterval } from '../src/lib/dates.js';

function memoryStorage() {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}

test('router parses and formats every route shape', () => {
  assert.deepEqual(parseHash(''), { section: 'home', id: null, step: 1 });
  assert.deepEqual(parseHash('#/learn/cache-aside'), { section: 'learn', id: 'cache-aside', step: 1 });
  assert.deepEqual(parseHash('#/guided/url-shortener/7'), { section: 'guided', id: 'url-shortener', step: 7 });
  assert.deepEqual(parseHash('#/practice/x/0'), { section: 'practice', id: 'x', step: 1 });
  assert.equal(parseHash('#/nope').section, 'not-found');
  assert.equal(href('guided', 'url-shortener', 3), '#/guided/url-shortener/3');
  assert.equal(href('guided', 'url-shortener', 1), '#/guided/url-shortener');
  assert.equal(href('home'), '#/');
  for (const h of ['#/learn/a-b', '#/guided/x/4', '#/practice/y/2']) assert.equal(href(...Object.values(parseHash(h))), h);
});

test('streak counts consecutive days and survives an inactive today', () => {
  const today = new Date('2026-03-10T09:00:00');
  const d = (offset) => dayKey(new Date(today.getTime() - offset * 86_400_000));
  assert.equal(computeStreak([d(0), d(1), d(2)], today), 3);
  assert.equal(computeStreak([d(1), d(2)], today), 2, 'yesterday keeps the streak alive');
  assert.equal(computeStreak([d(2), d(3)], today), 0);
  assert.equal(computeStreak([], today), 0);
});

test('formatInterval produces compact labels', () => {
  assert.equal(formatInterval(10 / 1440), '10 min');
  assert.equal(formatInterval(1), '1 day');
  assert.equal(formatInterval(21), '3 wk');
  assert.equal(formatInterval(90), '3 mo');
});

test('a fresh store starts empty — no fake streaks or progress', () => {
  const store = createStore({ storage: memoryStorage(), key: 'k' });
  const m = store.metrics(['card:a', 'card:b']);
  assert.deepEqual(
    { reviewed: m.reviewed, accuracy: m.accuracy, streak: m.streak, due: m.due },
    { reviewed: 0, accuracy: 0, streak: 0, due: 0 },
  );
  assert.equal(store.get().lastVisited.recent, null);
});

test('reviews update progress, schedule, weak tags and persist', () => {
  let now = Date.parse('2026-03-10T09:00:00');
  const storage = memoryStorage();
  const store = createStore({ storage, key: 'k', now: () => now });
  store.recordReview('card:a', { rating: 'again', score: 0, tags: ['Caching'], title: 'A' });
  let p = store.progressFor('card:a');
  assert.equal(p.seen, 1);
  assert.equal(p.weak, true);
  assert.equal(store.weakTagsSorted()[0].tag, 'Caching');
  now += 11 * 60_000;
  assert.equal(store.isDue('card:a'), true, '"again" is due within minutes');
  store.recordReview('card:a', { rating: 'good', score: 1, tags: ['Caching'] });
  p = store.progressFor('card:a');
  assert.equal(p.seen, 2);
  assert.equal(store.isDue('card:a'), false);
  const reloaded = createStore({ storage, key: 'k', now: () => now });
  assert.equal(reloaded.progressFor('card:a').seen, 2);
  assert.equal(reloaded.metrics(['card:a']).streak, 1);
});

test('amending a rating reschedules without counting a second attempt', () => {
  const now = Date.parse('2026-03-10T09:00:00');
  const store = createStore({ storage: memoryStorage(), key: 'k', now: () => now });
  store.recordReview('card:a', { rating: 'good', score: 1 });
  const before = store.progressFor('card:a');
  store.amendRating('card:a', 'easy');
  const after = store.progressFor('card:a');
  assert.equal(after.seen, before.seen);
  assert.ok(after.intervalDays > before.intervalDays);
});

test('import rejects foreign files and export round-trips', () => {
  const store = createStore({ storage: memoryStorage(), key: 'k' });
  assert.throws(() => store.importSnapshot({ hello: 'world' }));
  store.recordReview('card:a', { rating: 'good', score: 1 });
  const snapshot = store.exportSnapshot('2.0.0');
  const other = createStore({ storage: memoryStorage(), key: 'k2' });
  other.importSnapshot(JSON.parse(JSON.stringify(snapshot)));
  assert.equal(other.progressFor('card:a').seen, 1);
});

test('storage failures never crash the store', () => {
  const broken = {
    getItem: () => {
      throw new Error('denied');
    },
    setItem: () => {
      throw new Error('quota');
    },
  };
  const store = createStore({ storage: broken, key: 'k' });
  assert.doesNotThrow(() => store.recordReview('card:a', { rating: 'good', score: 1 }));
  assert.equal(store.progressFor('card:a').seen, 1);
});
