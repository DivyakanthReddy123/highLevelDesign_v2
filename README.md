# HLD Mastery — System Design Interview Trainer

A static web app for learning high-level system design the way interviews test it:

1. **Learn** concepts on cards with active-recall quizzes and spaced repetition.
2. **Guided** walk through complete designs one interview step at a time.
3. **Practice** answer the same questions yourself and see which key points you covered.

The content is distilled from four industry-standard books and every card and design links to the
chapter where the idea is covered in depth:

| Short name | Book                                                                                |
| ---------- | ----------------------------------------------------------------------------------- |
| DDIA       | Martin Kleppmann, _Designing Data-Intensive Applications_ (O'Reilly, 2017)          |
| Xu Vol. 1  | Alex Xu, _System Design Interview – An Insider's Guide_ (2020)                      |
| Xu Vol. 2  | Alex Xu & Sahn Lam, _System Design Interview – An Insider's Guide, Volume 2_ (2022) |
| Acing SDI  | Zhiyong Tan, _Acing the System Design Interview_ (Manning, 2024)                    |

All explanations, examples and diagrams are original summaries written for this app. The books are
cited, not reproduced; read them for the full treatment.

## Quick start

No build step and no runtime dependencies. Any static file server works.

```bash
npm start            # node scripts/serve.js → http://localhost:8080
# or
python -m http.server 8080
```

ES modules do not load from `file://`, so open the app through a server, not by double-clicking
`index.html`.

## Features

- **Learning path** of modules in a deliberate order, each card covering meaning, why it matters,
  when to use it, a concrete example, tradeoffs, an interview phrasing and deeper notes.
- **Spaced repetition** (simplified SM-2): each rating shows the real next interval, and a review
  queue (`#/review`) collects the cards that are due.
- **Guided designs** with a clickable step index, diagrams, a 60-second summary, links to the
  concepts each design applies and to its practice set.
- **Practice sets** that check your free-text answer for the key points a strong answer names
  (with synonyms), then show a model answer.
- **Deep links** for every card, step and question (`#/guided/url-shortener/7`), so back/forward,
  reload and shared links all work.
- **Progress** stays in your browser (`localStorage`); export/import it as JSON from _Tools_.
- **Offline** support via a service worker when served over HTTPS.
- Keyboard: `←`/`→` previous/next card, step or question; `1`–`4` answer a quiz; `Esc` closes dialogs.

## Project structure

```text
├── index.html               App shell (loads src/main.js as an ES module)
├── service-worker.js        Offline cache (shell precache + stale-while-revalidate)
├── manifest.webmanifest     PWA manifest
├── assets/                  Stylesheet and icons
├── src/                     Application code
│   ├── main.js              Entry point: builds the content index, store and app
│   ├── config.js            App constants
│   ├── core/                Pure logic: content index, router, store, scheduler
│   ├── lib/                 Pure helpers: text matching, dates
│   └── ui/                  Controller (app.js), shared components, one file per view
├── content/                 All learning content, as data
│   ├── index.js             Registry: module order, design categories
│   ├── sources.js           Book catalog used to validate every reference
│   ├── fundamentals/        One file per learning-path module
│   └── designs/             One file per design: `guided` walkthrough + `practice` set
├── scripts/                 Content validator and dev server
├── tests/                   Node test runner suites
└── docs/                    Architecture, content guide, curriculum and audit
```

## Scripts

| Command                           | What it does                                                           |
| --------------------------------- | ---------------------------------------------------------------------- |
| `npm start`                       | Serve the app locally                                                  |
| `npm run validate`                | Check every content file against the schema and editorial rules        |
| `npm run validate:strict`         | Same, but quality warnings fail too (release gate)                     |
| `npm test`                        | Unit tests for the router, store, scheduler, text matching and content |
| `npm run lint` / `npm run format` | ESLint and Prettier                                                    |
| `npm run check`                   | Everything CI runs                                                     |

Run `npm install` once to get the dev tools (ESLint, Prettier); the app itself needs none of them.

## Adding or editing content

Content is plain data in `content/`. Read [docs/CONTENT_GUIDE.md](docs/CONTENT_GUIDE.md) for the
schema and the writing rules, edit or add a file, then run `npm run validate` and `npm test`.
CI rejects content with broken links between cards and designs, invalid quiz answers or
references to chapters that do not exist.

## Deployment

The repository root is the site. To publish on GitHub Pages: _Settings → Pages → Build and
deployment → Deploy from a branch → `main` / root_. Any static host (Netlify, Vercel, Cloudflare
Pages, S3) works the same way.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — how the app is put together and why
- [docs/CONTENT_GUIDE.md](docs/CONTENT_GUIDE.md) — content schema and editorial standard
- [docs/GAP_ANALYSIS.md](docs/GAP_ANALYSIS.md) — audit of v1 and the v2 plan
- [docs/CURRICULUM.md](docs/CURRICULUM.md) — every card and design with its book chapters (generated)
- [docs/CHANGES.md](docs/CHANGES.md) — what v2 changed, in plain language, and where the content comes from
- [CHANGELOG.md](CHANGELOG.md)
