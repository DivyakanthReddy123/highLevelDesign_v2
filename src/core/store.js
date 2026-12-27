/**
 * Persistent learner state: progress, spaced-repetition schedule, activity days.
 * Storage is injected (localStorage in the browser, a Map-backed stub in tests),
 * and every storage access is guarded so private mode or a full quota never breaks the app.
 */
import { schedule } from './scheduler.js';
import { computeStreak, dayKey } from '../lib/dates.js';

export const STATE_VERSION = 2;
const HISTORY_LIMIT = 120;
const ACTIVE_DAYS_LIMIT = 400;

export function defaultState() {
  return {
    version: STATE_VERSION,
    progress: {},
    weakTags: {},
    history: [],
    activeDays: [],
    lastVisited: { learn: null, guided: null, practice: null, recent: null },
    // Also set later: design, theme, deeper ("Go deeper" stays open), deckAll (all sheets on one page).
    ui: { practiceFilter: 'all' },
  };
}

function sanitize(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== 'object') return base;
  return {
    ...base,
    progress: raw.progress && typeof raw.progress === 'object' ? raw.progress : {},
    weakTags: raw.weakTags && typeof raw.weakTags === 'object' ? raw.weakTags : {},
    history: Array.isArray(raw.history) ? raw.history.slice(0, HISTORY_LIMIT) : [],
    activeDays: Array.isArray(raw.activeDays) ? raw.activeDays.slice(-ACTIVE_DAYS_LIMIT) : [],
    lastVisited: { ...base.lastVisited, ...(raw.lastVisited ?? {}) },
    ui: { ...base.ui, ...(raw.ui ?? {}) },
  };
}

export function createStore({ storage = null, key, now = () => Date.now() } = {}) {
  let state = load();
  const listeners = new Set();

  function load() {
    try {
      const raw = storage?.getItem(key);
      return sanitize(raw ? JSON.parse(raw) : null);
    } catch {
      return defaultState();
    }
  }

  function persist() {
    try {
      storage?.setItem(key, JSON.stringify(state));
    } catch {
      /* Storage unavailable or full: keep working in memory. */
    }
    listeners.forEach((fn) => fn(state));
  }

  const get = () => state;

  function setUi(patch) {
    state = { ...state, ui: { ...state.ui, ...patch } };
    persist();
  }

  function markVisited(section, id, step = 1) {
    const recent = state.lastVisited.recent;
    if (!id || (recent?.section === section && recent?.id === id && recent?.step === step)) return;
    state = { ...state, lastVisited: { ...state.lastVisited, [section]: id, recent: { section, id, step } } };
    persist();
  }

  const progressFor = (pkey) => state.progress[pkey] ?? null;

  /**
   * Record one review of an item.
   * @param {string} pkey     namespaced progress key, e.g. "card:cache-aside"
   * @param {object} review   { rating, score, tags, title }
   */
  function recordReview(pkey, { rating, score, tags = [], title = '' }) {
    const at = now();
    const prev = state.progress[pkey] ?? { seen: 0, meanScore: 0 };
    const seen = (prev.seen ?? 0) + 1;
    const meanScore = ((prev.meanScore ?? 0) * (seen - 1) + score) / seen;
    const weak = score < 0.6 || meanScore < 0.65;
    const next = {
      ...prev,
      ...schedule(prev, rating, at),
      prevSched: { reps: prev.reps ?? 0, ease: prev.ease ?? 2.5, intervalDays: prev.intervalDays ?? 0 },
      lastRating: rating,
      seen,
      meanScore: Math.round(meanScore * 1000) / 1000,
      lastScore: score,
      weak,
      lastReviewedAt: new Date(at).toISOString(),
    };
    const weakTags = { ...state.weakTags };
    if (weak) tags.forEach((t) => (weakTags[t] = (weakTags[t] ?? 0) + 1));
    const today = dayKey(new Date(at));
    const activeDays = state.activeDays.includes(today) ? state.activeDays : [...state.activeDays, today].slice(-ACTIVE_DAYS_LIMIT);
    state = {
      ...state,
      progress: { ...state.progress, [pkey]: next },
      weakTags,
      activeDays,
      history: [{ key: pkey, title, score, rating, at: next.lastReviewedAt }, ...state.history].slice(0, HISTORY_LIMIT),
    };
    persist();
    return next;
  }

  /**
   * Re-rate the most recent review of an item (e.g. the learner answered the quiz, which
   * recorded a provisional rating, then pressed "Easy"). Reschedules from the state before
   * that review without counting a second attempt.
   */
  function amendRating(pkey, rating) {
    const p = state.progress[pkey];
    if (!p?.prevSched || p.lastRating === rating) return p ?? null;
    const next = { ...p, ...schedule(p.prevSched, rating, now()), lastRating: rating };
    state = { ...state, progress: { ...state.progress, [pkey]: next } };
    persist();
    return next;
  }

  const isDue = (pkey, at = now()) => {
    const p = state.progress[pkey];
    return Boolean(p?.nextReviewAt && Date.parse(p.nextReviewAt) <= at);
  };

  /** Aggregate metrics over a set of progress keys (e.g. all concept cards). */
  function metrics(keys = []) {
    const at = now();
    let reviewed = 0;
    let scoreSum = 0;
    let weak = 0;
    let due = 0;
    for (const k of keys) {
      const p = state.progress[k];
      if (!p) continue;
      reviewed += 1;
      scoreSum += p.meanScore ?? 0;
      if (p.weak) weak += 1;
      if (p.nextReviewAt && Date.parse(p.nextReviewAt) <= at) due += 1;
    }
    return {
      total: keys.length,
      reviewed,
      accuracy: reviewed ? Math.round((scoreSum / reviewed) * 100) : 0,
      weak,
      due,
      streak: computeStreak(state.activeDays, new Date(at)),
    };
  }

  function weakTagsSorted(limit = 6) {
    return Object.entries(state.weakTags)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([tag, count]) => ({ tag, count }));
  }

  function exportSnapshot(appVersion) {
    return { app: 'HLD Mastery', version: appVersion, stateVersion: STATE_VERSION, exportedAt: new Date(now()).toISOString(), state };
  }

  function importSnapshot(snapshot) {
    const incoming = snapshot?.state ?? snapshot;
    if (!incoming || typeof incoming !== 'object' || !('progress' in incoming)) throw new Error('Not an HLD Mastery progress file.');
    state = sanitize(incoming);
    persist();
  }

  function resetProgress() {
    state = { ...defaultState(), ui: state.ui };
    persist();
  }

  const subscribe = (fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  };

  return {
    get,
    setUi,
    markVisited,
    progressFor,
    recordReview,
    amendRating,
    isDue,
    metrics,
    weakTagsSorted,
    exportSnapshot,
    importSnapshot,
    resetProgress,
    subscribe,
  };
}
