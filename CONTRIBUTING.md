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
4. Open the app and look at what you changed, on a desktop width and on a phone width.
5. Commit using [Conventional Commits](https://www.conventionalcommits.org/):
   - `content(<module or design>): …` for learning material
   - `feat: …`, `fix: …`, `refactor: …` for app code
   - `docs: …`, `test: …`, `chore: …`, `ci: …`

## Code conventions

- `src/core` and `src/lib` stay pure (no `window`/`document`) so they run under Node tests.
- Views are functions returning HTML strings. Escape every interpolated value with `esc`.
- Interactions are `<button data-action="…">` handled in `src/ui/app.js`; navigation is a real link.
- Keep the visual language: reuse the tokens in `assets/css/app.css` rather than adding colors or
  fonts.

## Content changes

- Every card and design needs structured references (`{ src, ch, sec }`) to the chapter that covers
  the idea. The validator rejects chapters and sections that do not exist in `content/sources.js`.
- Write in your own words. Short quotations only; never paste passages from the books.
- New concept cards should be linked from at least one design's `concepts` list where they apply.
