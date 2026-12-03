# Architecture

HLD Mastery is a static single-page app: HTML, CSS and native ES modules, no framework and no build
step. That keeps it hostable anywhere, fast to load and easy to audit.

## Layers

```text
content/  (data)      →  src/core/content.js  →  src/ui/*  →  DOM
                              ▲                      │
src/core/store.js  ◄──────────┼──────────────────────┘ (reviews, visits, settings)
src/core/router.js ───────────┘ (hash → { section, id, step })
```

| Layer   | Files                     | Responsibility                                                     | DOM access |
| ------- | ------------------------- | ------------------------------------------------------------------ | ---------- |
| Content | `content/**`              | Learning material as plain objects                                 | none       |
| Core    | `src/core/*`, `src/lib/*` | Indexing, routing, scheduling, persistence, text matching          | none       |
| UI      | `src/ui/*`                | Views as functions `(ctx, item) → html`, one controller for events | yes        |
| Entry   | `src/main.js`             | Wire content, store and app; register the service worker           | yes        |

Core and content modules never touch `window` or `document`, so Node's test runner imports the
same files the browser runs. That is what makes the validator and the unit tests trustworthy.

## Routing

Hash routes keep the app deployable on any static host without server rewrites:

| Route                            | Screen                                   |
| -------------------------------- | ---------------------------------------- |
| `#/`                             | Home                                     |
| `#/learn/:cardId`                | Concept card                             |
| `#/review`                       | Spaced-repetition session over due cards |
| `#/guided/:designId/:step`       | Guided design (1-based step)             |
| `#/practice/:designId/:question` | Practice set (1-based question)          |

Missing or stale ids redirect (with `location.replace`, so history stays clean) to the last visited
item or the first one. Unknown sections render a not-found screen.

## Rendering and events

Each view returns an HTML string; the controller (`src/ui/app.js`) renders the whole shell on every
state change. All interpolated content goes through `escapeHtml`. The UI is small enough that a full
re-render costs well under a frame, and it avoids a whole class of stale-DOM bugs.

Navigation uses real `<a href="#/...">` links (middle-click, copy link and back/forward all work).
Every other interaction is a `<button data-action="…">` handled by one delegated click listener;
there are no inline `onclick` handlers.

## State

`src/core/store.js` owns the persisted learner state (`localStorage` key `hld-mastery:v2`):

- `progress["card:<id>" | "guided:<id>" | "practice:<id>"]` — seen count, mean score, weak flag,
  and the scheduler fields `reps`, `ease`, `intervalDays`, `nextReviewAt`.
- `activeDays` — calendar days with at least one review; the streak is computed from these.
- `lastVisited` — per section plus the most recent item, for "continue where you left off".
- `ui` — open sidebar groups and filters.

Storage is injected and every access is wrapped, so private browsing or a full quota degrades to
in-memory state instead of crashing. Transient view state (selected quiz answer, practice drafts)
lives in the controller's `session` object and is not persisted.

## Spaced repetition

`src/core/scheduler.js` is a simplified SM-2. New cards graduate to 1/2/4 days for
Hard/Good/Easy; after that the interval multiplies by the card's ease (default 2.5, floor 1.3,
cap 180 days). "Again" relearns in 10 minutes and lowers ease. Answering the quiz records a
provisional rating (Good if correct, Again if wrong); pressing a rating button afterwards amends that
review instead of counting a second attempt.

## Offline

`service-worker.js` precaches the shell and serves every other same-origin GET with
stale-while-revalidate, so content edits reach users on their next visit without a manual cache bump.
It only deletes caches with its own prefix, because several GitHub Pages projects share one origin.
It is registered only over HTTPS; on `http://localhost` any old registration is removed so
development never serves stale modules.

## Quality gates

| Gate            | Command                                                      | Enforced in CI |
| --------------- | ------------------------------------------------------------ | -------------- |
| Lint            | `npm run lint` (ESLint 10, recommended + a few strict rules) | yes            |
| Format          | `npm run format:check` (Prettier)                            | yes            |
| Content schema  | `npm run validate`                                           | yes (errors)   |
| Content quality | `npm run validate:strict`                                    | release gate   |
| Unit tests      | `npm test` (`node --test`)                                   | yes            |
