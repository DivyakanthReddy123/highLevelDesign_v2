/**
 * Spaced-repetition scheduler (a simplified SM-2).
 *
 * Each reviewed item keeps { reps, ease, intervalDays }. A rating moves the item
 * to its next review date; intervals grow geometrically with `ease` while recall
 * succeeds and reset on "again". Pure and deterministic given `now`.
 */
import { DAY_MS, formatInterval } from '../lib/dates.js';

export const RATINGS = Object.freeze([
  { id: 'again', label: 'Again', score: 0.25, tone: 'again' },
  { id: 'hard', label: 'Hard', score: 0.5, tone: '' },
  { id: 'good', label: 'Good', score: 0.8, tone: '' },
  { id: 'easy', label: 'Easy', score: 1, tone: 'easy' },
]);

const START_EASE = 2.5;
const MIN_EASE = 1.3;
const MAX_EASE = 3.0;
const MAX_INTERVAL_DAYS = 180;
const RELEARN_DAYS = 10 / 1440; // 10 minutes

const round2 = (n) => Math.round(n * 100) / 100;

/** Interval in days for a rating, without mutating anything. */
export function nextIntervalDays(prev = {}, rating) {
  const reps = prev.reps ?? 0;
  const ease = prev.ease ?? START_EASE;
  const interval = prev.intervalDays ?? 0;
  let days;
  if (rating === 'again') days = RELEARN_DAYS;
  else if (reps === 0) days = { hard: 1, good: 2, easy: 4 }[rating];
  else if (rating === 'hard') days = Math.max(1, interval * 1.2);
  else if (rating === 'good') days = Math.max(interval + 1, interval * ease);
  else if (rating === 'easy') days = Math.max(interval + 2, interval * ease * 1.3);
  if (days === undefined) throw new Error(`Unknown rating: ${rating}`);
  days = Math.min(days, MAX_INTERVAL_DAYS);
  return days >= 1 ? Math.round(days) : days;
}

/** Apply a rating. Returns the new scheduling fields for the item. */
export function schedule(prev = {}, rating, now = Date.now()) {
  const reps = prev.reps ?? 0;
  let ease = prev.ease ?? START_EASE;
  if (rating === 'again') ease -= 0.2;
  if (rating === 'hard') ease -= 0.15;
  if (rating === 'easy') ease += 0.15;
  ease = Math.min(MAX_EASE, Math.max(MIN_EASE, ease));
  const intervalDays = nextIntervalDays(prev, rating);
  return {
    reps: rating === 'again' ? 0 : reps + 1,
    ease: round2(ease),
    intervalDays,
    nextReviewAt: new Date(now + intervalDays * DAY_MS).toISOString(),
  };
}

/** Map a 0..1 score (quiz correctness, practice coverage) to a rating. */
export function ratingFromScore(score) {
  if (score >= 0.95) return 'easy';
  if (score >= 0.75) return 'good';
  if (score >= 0.5) return 'hard';
  return 'again';
}

/** Button labels with the real next interval for this item, e.g. "Good · 5 days". */
export function previewRatings(prev = {}) {
  return RATINGS.map((r) => ({ ...r, interval: formatInterval(nextIntervalDays(prev, r.id)) }));
}
