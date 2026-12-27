# Architecture

HLD Mastery is a static single-page app: HTML, CSS and native ES modules, no framework and no build
step. That keeps it hostable anywhere, fast to load and easy to audit. Its one library, GSAP for the
motion, is included as two classic scripts in `assets/vendor/gsap`.

## Layers

```text
content/ (data) → src/core/content.js → src/ui/model.js → src/ui/board/ or src/ui/deck/ → DOM
                                              ▲                                      │
src/core/router.js  (hash → section, id, step)┤                                      │
src/core/store.js   (reviews, visits, look) ──┴──── src/ui/app.js ◄── clicks, keys ──┘
```

| Layer   | Files                     | Responsibility                                                 | DOM access |
| ------- | ------------------------- | -------------------------------------------------------------- | ---------- |
| Content | `content/**`              | Learning material as plain objects                             | none       |
| Core    | `src/core/*`, `src/lib/*` | Indexing, routing, scheduling, persistence, text matching      | none       |
| Models  | `src/ui/model.js`         | What each page shows, without how it looks                     | none       |
| UI      | `src/ui/*`                | One controller, two designs that draw the models, a shared kit | yes        |
| Entry   | `src/main.js`             | Wire content, store and app; register the service worker       | yes        |

Core, content and model modules never touch `window` or `document`, so Node's test runner imports the
same files the browser runs. That is what makes the validator and the unit tests trustworthy.

## Two designs

The app has two designs, Board and Deck, and one button that switches between them. They differ in
layout and motion, never in content or functions, and three rules keep it that way:

1. **One model.** `src/ui/model.js` decides what a page shows: texts, links, whether the quiz is
   open, which rating is chosen. A design only lays that out. `tests/designs.test.js` draws every
   card, step and question in both and fails if a text or a link is missing in one of them.
2. **One controller.** `src/ui/app.js` handles routes, reviews and answers. It never asks which
   design is on; it calls the same few functions of either one (`mount`, `show`, `update`, `key`,
   `rated`, `finished`, `paint`, `unmount`, described at the top of that file).
3. **One kit.** Header, search window, progress window, icons, buttons and diagrams are shared
   (`src/ui/kit`). Each design colors them through custom properties.

| Folder  | Files                                  | What it draws                                                             |
| ------- | -------------------------------------- | ------------------------------------------------------------------------- |
| `board` | `map.js`, `iso.js`                     | Home: 15 platforms on an isometric grid, the road, the marker, tips       |
|         | `notes.js`, `parts.js`                 | Every other page as notes, with the module's object beside them           |
|         | `ink.js`, `system.js`                  | Marker strokes, and the diagram that stands on the board                  |
| `deck`  | `home.js`, `rooms.js`, `backdrop.js`   | Home: one room per module, their colors, and the silk behind them (WebGL) |
|         | `faces.js`                             | The sheets of every page                                                  |
|         | `turn.js`, `turntable.js`              | When the object turns, and how it is drawn from every side (WebGL)        |
| `kit`   | `looks.js`, `header.js`                | The two switches and the header                                           |
|         | `library.js`, `progress.js`            | Search window and progress window                                         |
|         | `icons.js`, `buttons.js`, `diagram.js` | Pictures, button motion, diagrams that run                                |
|         | `flows.js`                             | What those diagrams say                                                   |

**Choosing a look.** `assets/boot.js` runs before the first paint. It reads the saved choice and sets
`data-design` and `data-theme` on `<html>`, turns the design's stylesheet on, and loads its fonts.
Without a choice the Board opens in the theme of the computer. When a switch is pressed, the
controller saves the choice, applies it the same way, and draws the same page again.

**Pictures.** All objects are pictures of rendered metal models. Two sheets hold the small ones
(`small.webp`, seen from the front, and `map.webp`, seen from the board's angle). The Deck adds one
large picture per object (`hero`, 1440 px) and the same object from 20 other angles (`turn`), which
are loaded only when it turns. Fading one angle into the next would show every edge twice. So each
object also has a motion picture that tells how far every point moves per angle, and `turntable.js`
uses it to slide the two nearest pictures to the angle in between. The canvas has exactly as many
pixels as the screen has there, and where the object comes to rest it is always one of the pictures.

**Motion.** GSAP runs it, and `prefers-reduced-motion` turns it off. Nothing moves while the page
rests: no loops, and the silk is drawn once per room.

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

A new route draws the whole page from its model as an HTML string. Smaller changes, such as an answer
or a key point that was named, build the model again and replace only the part they belong to, so
focus and scroll position stay. All interpolated content goes through `escapeHtml`.

Navigation uses real `<a href="#/...">` links (middle-click, copy link and back/forward all work).
Every other interaction is a `<button data-action="…">` handled by one delegated click listener;
there are no inline `onclick` handlers.

## State

`src/core/store.js` owns the persisted learner state (`localStorage` key `hld-mastery:v2`):

- `progress["card:<id>" | "guided:<id>" | "practice:<id>"]` — seen count, mean score, weak flag,
  and the scheduler fields `reps`, `ease`, `intervalDays`, `nextReviewAt`.
- `activeDays` — calendar days with at least one review; the streak is computed from these.
- `lastVisited` — per section plus the most recent item, for "continue where you left off".
- `ui` — the design and the theme (absent until one is chosen), the filter in the search window, and
  whether "Go deeper" is open and all sheets are on one page.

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

`service-worker.js` precaches the page, both stylesheets and the pictures both designs need. When it
takes over the first page, that page lists every file it has loaded (modules, content, fonts) and the
worker keeps those too, so the app works offline after one visit. The other angles of an object (1 MB
each object) are only kept once they were used; without them it simply does not turn.

Every GET is served with stale-while-revalidate, so content edits reach users on their next visit
without a manual cache bump. Changes to code or assets need a new `VERSION`, so old and new modules
never mix; a test compares it with `package.json` and `src/config.js`. The worker only deletes caches
with its own prefix, because several GitHub Pages projects share one origin.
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
