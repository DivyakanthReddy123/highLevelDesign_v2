/** App-wide constants. Content lives in /content; nothing here is learner data. */

export const APP = Object.freeze({
  name: 'HLD Mastery',
  title: 'HLD Mastery — System Design Interview Trainer',
  version: '2.0.0',
  storageKey: 'hld-mastery:v2',
});

export const NAV = Object.freeze([
  { section: 'learn', label: 'Learn' },
  { section: 'guided', label: 'Guided' },
  { section: 'practice', label: 'Practice' },
]);

export const DIFFICULTY_LABELS = Object.freeze({ easy: 'Easy', medium: 'Medium', hard: 'Hard' });
