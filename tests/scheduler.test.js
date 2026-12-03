import { test } from 'node:test';
import assert from 'node:assert/strict';
import { schedule, nextIntervalDays, ratingFromScore, previewRatings } from '../src/core/scheduler.js';

const NOW = Date.parse('2026-01-01T12:00:00Z');
const DAY = 86_400_000;

test('new cards get graduated first intervals', () => {
  assert.equal(nextIntervalDays({}, 'hard'), 1);
  assert.equal(nextIntervalDays({}, 'good'), 2);
  assert.equal(nextIntervalDays({}, 'easy'), 4);
  assert.ok(nextIntervalDays({}, 'again') < 1, '"again" relearns within minutes');
});

test('intervals grow geometrically while recall succeeds', () => {
  let s = {};
  const seen = [];
  for (let i = 0; i < 5; i += 1) {
    s = schedule(s, 'good', NOW);
    seen.push(s.intervalDays);
  }
  for (let i = 1; i < seen.length; i += 1) assert.ok(seen[i] > seen[i - 1], `interval ${seen[i]} should exceed ${seen[i - 1]}`);
});

test('"again" resets repetitions and lowers ease, never below the floor', () => {
  let s = schedule({}, 'good', NOW);
  s = schedule(s, 'good', NOW);
  const lapsed = schedule(s, 'again', NOW);
  assert.equal(lapsed.reps, 0);
  assert.ok(lapsed.ease < s.ease);
  let worst = lapsed;
  for (let i = 0; i < 20; i += 1) worst = schedule(worst, 'again', NOW);
  assert.equal(worst.ease, 1.3);
});

test('next review date matches the interval', () => {
  const s = schedule({}, 'easy', NOW);
  assert.equal(Date.parse(s.nextReviewAt) - NOW, 4 * DAY);
});

test('intervals are capped at six months', () => {
  assert.ok(nextIntervalDays({ reps: 10, ease: 3, intervalDays: 170 }, 'easy') <= 180);
});

test('scores map to ratings', () => {
  assert.equal(ratingFromScore(1), 'easy');
  assert.equal(ratingFromScore(0.8), 'good');
  assert.equal(ratingFromScore(0.55), 'hard');
  assert.equal(ratingFromScore(0.1), 'again');
});

test('rating previews show human intervals', () => {
  const labels = previewRatings({}).map((r) => r.interval);
  assert.deepEqual(labels, ['10 min', '1 day', '2 days', '4 days']);
});

test('unknown ratings throw', () => {
  assert.throws(() => nextIntervalDays({}, 'meh'));
});
