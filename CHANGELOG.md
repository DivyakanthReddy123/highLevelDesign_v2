# Changelog

All notable changes to this project. Format follows [Keep a Changelog](https://keepachangelog.com/);
versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- Restructured the app into ES modules (`src/core`, `src/lib`, `src/ui`) with hash routing, a
  delegated event model and pure, unit-tested core logic.
- Moved all content out of the single 231 KB `data.js` into `content/fundamentals/*` (one file per
  learning-path module) and `content/designs/*` (guided walkthrough and practice set together).
- Replaced fixed review delays with a spaced-repetition scheduler whose buttons show the real next
  interval; added a review queue for due cards.
- Service worker now refreshes content in the background and only clears its own caches.

### Fixed

- New learners no longer see a fake 4-day streak, 7 reviewed cards and a pre-selected "continue" card.
- Duplicate `graceful-degradation` card id removed; progress for the two copies collided.
- Twenty diagrams containing a literal `\n` now render as multi-line diagrams.
- Interview phrases no longer show doubled quotation marks.
- "Types and variations" now shows for every card, not only cards with deeper notes.
- Practice sets had no category or summary; both are now defined.
- The title progress bar always highlighted the 4th dash; it now reflects real progress.
- On phones the section navigation overflowed; all sections now fit.
- On phones a wide diagram stretched the whole page sideways; it now scrolls inside its own box.
- Practice answers that write a number against its unit ("300K", "10GB") now match keywords such
  as "300 k" and "10 gb".
- Practice answers using the past tense or -ing form of a word ending in "e" ("released",
  "charging") now match keywords such as "release" and "charge".

### Content

- Rewrote all 15 modules to the v2 editorial standard (70 → 105 cards), each fact checked
  against the cited chapter of DDIA, Xu Vol. 1–2 or Acing the System Design Interview.
- Rebuilt the URL shortener, rate limiter, web crawler, notification system, news feed, chat,
  search autocomplete, YouTube, Google Drive, photo sharing (now Acing's Flickr design) and
  proximity service designs, and added four new ones: unique ID generator, nearby friends,
  Google Maps and S3-like object storage. Each has 14–16 steps and a six-question practice set.
- Corrected book errors instead of repeating them (see `docs/CHANGES.md`).
- Module 08 merged `consistency` into `consistency-models`; the commit message of `2e597fb` wrongly
  lists `consistency-models` as retired.

### Added

- `docs/CHANGES.md`: plain-language record of the changes and of the sources behind the content.
- `docs/CURRICULUM.md`, generated from the content (`npm run docs`); CI fails if it is stale.
- Content validator (`npm run validate`), unit tests (`npm test`), ESLint, Prettier and GitHub Actions CI.
- Book catalog (`content/sources.js`) so every reference resolves to a real chapter and section;
  it now lists every citable section of Acing's chapters.
- Docs: architecture, contributing guide, changelog.

## [1.0.0] — 2026 (v1, `highLevelDesignPractice@c914157`)

Initial app: 71 concept cards, 23 guided designs, 23 practice sets in one `data.js`.
