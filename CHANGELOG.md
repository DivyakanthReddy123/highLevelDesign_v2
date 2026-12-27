# Changelog

All notable changes to this project. Format follows [Keep a Changelog](https://keepachangelog.com/);
versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Look and feel (2.1.0)

- Added two designs, Board and Deck, with a switch in the header that keeps the open page, answers and
  drafts. Both come in light and dark; the first visit follows the system setting.
- Added a set of 25 metal 3D icons, one object per module and design category.
- Added objects in the Deck that turn with the pointer and stay sharp from every side: 21 pictures of
  1440 px each, and WebGL for the angles in between.
- Added page models (`src/ui/model.js`) that both designs draw from, and a shared kit (`src/ui/kit`).
- Added a search window for cards, designs and practice sets with filters for weak and due ones
  (`/` or `Ctrl`/`⌘` + `K`), replacing the side list.
- Added a diagram that runs for step 6 of the URL shortener.
- Added new app icons (PNG, also for iOS and as a maskable icon).
- Changed the service worker: one visit is now enough to use the app offline, and the fonts are kept.
- Fixed "Skip to content", which led to the not-found screen.
- Fixed the rating buttons after a quiz, which showed the intervals that follow the review just
  recorded instead of the ones the buttons would set.
- Fixed the MIME type of `.webp` and `.avif` files in the dev server.
- Removed the previous single design (`src/ui/views`, `src/ui/components.js`, `assets/css/app.css`).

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
- Rebuilt 22 of v1's 23 designs and added 8 new ones (unique ID generator, nearby friends, Google
  Maps, S3-like object storage, a top-10 products dashboard, a CDN, Craigslist and a database batch
  auditing service), 30 in all. Each has 14–16
  steps and a six-question practice set, and its facts were checked against the cited chapters.
- Merged the ticket booking design into hotel reservation, whose inventory-hold deep dive now covers
  it; photo sharing is now Acing's Flickr design.
- Linked designs to the concept cards they apply: 102 of the 105 cards are used by at least one
  design.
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
