window.HLD_STATE = (() => {
  const { clone, clamp01, unique } = window.HLD_UTILS;
  const config = window.HLD_CONFIG;

  function load() {
    const saved = JSON.parse(localStorage.getItem(config.storageKey) || 'null') || {};
    return {
      ...clone(config.defaultState),
      ...saved,
      progress: { ...(saved.progress || {}) },
      weakTags: { ...(saved.weakTags || {}) },
      answerHistory: Array.isArray(saved.answerHistory) ? saved.answerHistory : []
    };
  }

  let state = load();
  let current = { idx: 0, stage: 0, selected: null, revealed: false, text: '', feedback: null };

  function save() { localStorage.setItem(config.storageKey, JSON.stringify(state)); }
  function getState() { return state; }
  function getCurrent() { return current; }
  function patchState(patch) { state = { ...state, ...patch }; save(); }
  function setCurrent(next) { current = { ...current, ...next }; }
  function resetCurrent(overrides = {}) { current = { idx: 0, stage: 0, selected: null, revealed: false, text: '', feedback: null, ...overrides }; }

  function progressFor(id) {
    return state.progress[id] || { seen: 0, score: 0, done: false, tags: [], nextReviewAt: null, weak: false };
  }

  function nextReviewDate(score) {
    const now = new Date();
    if (score < .5) now.setMinutes(now.getMinutes() + 1);
    else if (score < .75) now.setMinutes(now.getMinutes() + 6);
    else if (score < .95) now.setDate(now.getDate() + 1);
    else now.setDate(now.getDate() + 4);
    return now.toISOString();
  }

  function record(id, score = 1, meta = {}) {
    const prev = progressFor(id);
    const safeScore = clamp01(score);
    const nextSeen = (prev.seen || 0) + 1;
    const oldScore = Number(prev.score || 0);
    const nextScore = prev.seen ? ((oldScore * prev.seen) + safeScore) / nextSeen : safeScore;
    const tags = unique([...(prev.tags || []), ...(meta.tags || [])]);
    const weak = nextScore < .7 || safeScore < .6;
    state.progress[id] = {
      ...prev,
      seen: nextSeen,
      score: nextScore,
      done: true,
      weak,
      tags,
      lastScore: safeScore,
      lastReviewedAt: new Date().toISOString(),
      nextReviewAt: nextReviewDate(safeScore)
    };
    if (weak) {
      tags.forEach(tag => { state.weakTags[tag] = (state.weakTags[tag] || 0) + 1; });
    }
    state.answerHistory = [
      { id, score: safeScore, section: meta.section || state.section, title: meta.title || '', at: new Date().toISOString(), tags },
      ...(state.answerHistory || [])
    ].slice(0, 80);
    state.todayCount = (state.todayCount || 0) + 1;
    save();
  }

  function isWeak(id) { return Boolean(progressFor(id).weak); }
  function isDue(id) {
    const p = progressFor(id);
    return Boolean(p.nextReviewAt && new Date(p.nextReviewAt).getTime() <= Date.now());
  }

  function weakTagsSorted(limit = 8) {
    return Object.entries(state.weakTags || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([tag, count]) => ({ tag, count }));
  }


  function exportSnapshot() {
    return {
      app: 'HLD Mastery Trainer',
      version: config.appVersion || 'unknown',
      exportedAt: new Date().toISOString(),
      storageKey: config.storageKey,
      state: clone(state)
    };
  }

  function downloadExport() {
    const snapshot = exportSnapshot();
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hld-mastery-progress-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function importSnapshot(snapshot) {
    const incoming = snapshot && snapshot.state ? snapshot.state : snapshot;
    if (!incoming || typeof incoming !== 'object') throw new Error('Invalid progress file.');
    state = {
      ...clone(config.defaultState),
      ...incoming,
      progress: { ...(incoming.progress || {}) },
      weakTags: { ...(incoming.weakTags || {}) },
      answerHistory: Array.isArray(incoming.answerHistory) ? incoming.answerHistory.slice(0, 120) : []
    };
    save();
    resetCurrent();
    return state;
  }

  function resetProgressOnly() {
    state = {
      ...clone(config.defaultState),
      section: state.section || config.defaultState.section,
      lastId: state.lastId || config.defaultState.lastId,
      openGroups: { ...(state.openGroups || {}) },
      progress: {},
      weakTags: {},
      answerHistory: [],
      todayCount: 0,
      mobilePanelOpen: false
    };
    save();
    resetCurrent();
  }

  function metrics(totalCards = 0) {
    const entries = Object.values(state.progress || {});
    const reviewed = entries.filter(p => (p.seen || 0) > 0);
    const done = entries.filter(p => p.done).length;
    const attempts = reviewed.reduce((sum, p) => sum + (p.seen || 0), 0);
    const weightedScore = reviewed.reduce((sum, p) => sum + (Number(p.score || 0) * (p.seen || 1)), 0);
    const accuracy = attempts ? Math.round((weightedScore / attempts) * 100) : 0;
    const weak = entries.filter(p => p.weak).length;
    const due = Object.keys(state.progress || {}).filter(isDue).length;
    return { done, attempts, accuracy, totalCards, weak, due };
  }

  return { getState, getCurrent, patchState, setCurrent, resetCurrent, progressFor, record, metrics, save, isWeak, isDue, weakTagsSorted, exportSnapshot, downloadExport, importSnapshot, resetProgressOnly };
})();
