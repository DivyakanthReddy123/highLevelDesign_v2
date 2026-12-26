# Contributing

## Setup

```bash
npm install     # dev tools only: ESLint, Prettier
npm start       # http://localhost:8080
```

## Workflow

1. Create a branch.
2. Make the change. For content, follow [docs/CONTENT_GUIDE.md](docs/CONTENT_GUIDE.md).
3. Run `npm run check` (lint, format check, content validation, tests). Run `npm run format` to fix
   formatting.
4. Open the app and look at what you changed, in both designs, on a desktop width and on a phone
   width.
5. Commit using [Conventional Commits](https://www.conventionalcommits.org/):
   - `content(<module or design>): …` for learning material
   - `feat: …`, `fix: …`, `refactor: …` for app code
   - `docs: …`, `test: …`, `chore: …`, `ci: …`

## Code conventions

- `src/core` and `src/lib` stay pure (no `window`/`document`) so they run under Node tests.
- What a page shows belongs in `src/ui/model.js`; how it looks belongs in `src/ui/board` and
  `src/ui/deck`. A new piece of content must appear in both designs (`tests/designs.test.js` checks).
- Pages are functions returning HTML strings. Escape every interpolated value with `esc`.
- Interactions are `<button data-action="…">` handled in `src/ui/app.js`; navigation is a real link.
- Keep the visual language: reuse the custom properties at the top of `assets/css/board.css` and
  `deck.css` rather than adding colors or fonts, and check light and dark.
- Every animation asks `moving()` first, so it stays off for people who want less motion. Nothing
  moves while the learner reads.
- After changing code or assets, raise the version in `package.json`, `src/config.js` and
  `service-worker.js`, so nobody runs a mix of old and new files.

## Content changes

- Every card and design needs structured references (`{ src, ch, sec }`) to the chapter that covers
  the idea. The validator rejects chapters and sections that do not exist in `content/sources.js`.
- Write in your own words. Short quotations only; never paste passages from the books.
- New concept cards should be linked from at least one design's `concepts` list where they apply.
