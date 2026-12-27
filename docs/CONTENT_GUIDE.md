# Content guide

The bar for every card, step and practice question: **a strong senior engineer would nod, and a
learner could say it in an interview tomorrow.** Content is checked by `npm run validate`; the
finished curriculum must also pass `npm run validate:strict`.

## Editorial standard

1. **Specific over general.** Name the mechanism, the number, the component, the failure.
   "Followers apply the leader's log asynchronously, so a read routed to a follower can miss a write
   from 200 ms ago" teaches; "replication can cause consistency issues" does not.
2. **Every sentence earns its place.** No warm-up sentences, no restating the title, no
   "it is important to note", "plays a crucial role", "seamless", "robust and scalable", "delve".
   The validator flags these.
3. **Tradeoffs are stated as costs.** "X buys Y and costs Z." Never present an option without its price.
4. **Numbers come with units and assumptions.** "100 M DAU × 10 reads/day ÷ 86,400 s ≈ 12 K QPS
   average; ×3 for peak ≈ 35 K QPS." Round to one or two significant figures.
5. **Correct vocabulary.** Use the term the books use (linearizability, snapshot isolation, fencing
   token, hinted handoff) and define it once on its own card.
6. **Own words.** Summarize and explain; never paste passages from the books. Cite the chapter.
7. **American English, sentence case** for titles and step names. Product and technology names keep
   their casing (PostgreSQL, Kafka, DynamoDB, S3).

## Concept cards — `content/fundamentals/NN-module.js`

```js
export default {
  id: 'caching', // kebab-case, unique
  title: 'Caching & CDN',
  summary: 'One sentence: what the learner can do after this module.',
  cards: [/* cards in teaching order */],
};
```

A new module also needs a picture and a color: add its id to `MODULE_LOOK` in `src/ui/kit/icons.js`
(categories of designs: `CATEGORY_LOOK`). A test reminds you if it is missing.

| Field        | Rule                                                                                         |
| ------------ | -------------------------------------------------------------------------------------------- |
| `id`         | kebab-case, unique across all cards; never rename once published (progress is keyed on it)   |
| `title`      | the concept's common name, sentence case                                                     |
| `difficulty` | `easy` (everyone must know), `medium` (expected at mid/senior), `hard` (senior/staff depth)  |
| `meaning`    | a precise definition in 1–2 sentences                                                        |
| `why`        | the problem it solves or the failure it prevents                                             |
| `when`       | concrete triggers: workloads, symptoms, requirements                                         |
| `example`    | one realistic scenario with numbers or named components                                      |
| `tradeoffs`  | what it costs: latency, consistency, complexity, money, operability                          |
| `phrase`     | what you would actually say in an interview, first person, ≤ 35 words, no surrounding quotes |
| `hook`       | a memorable 2–8 word handle                                                                  |
| `tldr`       | one-line summary                                                                             |
| `types`      | 2–6 named variants or options                                                                |
| `details`    | 3–5 deeper notes: mechanisms, numbers, failure modes, common mistakes, "how it works"        |
| `quiz`       | see below                                                                                    |
| `refs`       | 1–4 structured references, most specific section first                                       |

### Quizzes

- Exactly 4 choices; `answer` is the 0-based index.
- Every distractor is a **plausible misconception** a real candidate holds, not a joke option.
  Wrong: "Faster CSS loading". Right: "Add more read replicas" for a write-bound problem.
- Choices are similar in length and style so the answer is not guessable from shape.
- Ask about application or reasoning ("which change fixes this?"), not trivia ("what does the R stand for?").
- `why` explains why the answer is right **and** why the most tempting wrong choice is wrong.
- Vary the correct position across a module; the validator warns when positions are skewed.

## Designs — `content/designs/<id>.js`

Each file exports `guided` and `practice`.

```js
export const guided = {
  id: 'url-shortener',
  title: 'Design a URL Shortener',
  category: 'web-social', // see content/index.js
  difficulty: 'medium',
  tags: ['read-heavy', 'cache', 'base62'],
  concepts: ['back-of-envelope', 'cache-aside', 'unique-id-generation'], // card ids, ≥ 3
  refs: [{ src: 'xu1', ch: 8 }],
  steps: [{ name: 'Clarify scope', points: ['…', '…'], diagram: `…` }],
  summary: 'The 60-second answer.',
};
```

### Step sequence

Use these steps, in this order, merging or splitting where the problem demands (10–18 steps total):

1. **Clarify scope** — core features in, explicitly out of scope, who the users are.
2. **Non-functional requirements** — scale, latency targets, availability, consistency, durability.
3. **Back-of-the-envelope** — QPS (average and peak), storage over N years, bandwidth, memory;
   show the arithmetic.
4. **API** — endpoints or RPCs with methods, key parameters and responses.
5. **Data model** — entities, keys, indexes, which store and why, partition key.
6. **High-level design** — components and the main request flows, with a diagram.
7. **Deep dives** (2–5 steps) — the hard parts of this specific problem, each comparing options and
   ending with a decision and its cost.
8. **Scaling and bottlenecks** — what breaks first at 10× and how to fix it.
9. **Failure handling** — what happens when each critical dependency fails.
10. **Observability** — the few metrics and alerts that would page someone.
11. **Wrap-up** — tradeoffs made, what you would do next.

### Points and diagrams

- `points` is an array of short statements, one idea each, usually 2–6 per step.
- Diagrams are plain text (box-drawing or arrows), ≤ 76 characters wide, using real line breaks.
  Label arrows with the operation (`write`, `read`, `event`).
- A step can also get a diagram that runs, where the learner picks a request and follows it from part
  to part. Add it to `src/ui/kit/flows.js` under `'design-id/step'`. The app then shows it in place
  of the text diagram, which stays in the content file.

## Practice sets

```js
export const practice = {
  prompt: 'Design a URL shortener like bit.ly that handles 100 M new links per day.',
  stages: [{ q: '…', sample: '…', keywords: ['redirect', ['301', '302'], 'base62'] }],
  summary: 'A complete 60-second answer.',
};
```

- 5–7 questions following the interview flow: scope, estimation, API/data, architecture, one or two
  deep dives, failure handling.
- `sample` is a model answer of 2–5 sentences that a strong candidate would say.
- `keywords` lists 3–7 key points. A keyword can be an array of synonyms; the first entry is shown
  to the learner. Matching ignores case, hyphens and simple plurals.

## References

```js
{ src: 'ddia', ch: 5, sec: 'Problems with Replication Lag' }   // DDIA: section title
{ src: 'acing', ch: 3, sec: '3.3' }                            // Acing: section number
{ src: 'xu1', ch: 6, sec: 'Gossip protocol' }                  // Xu: free-text section
{ src: 'acing', ch: 'B' }                                      // appendix
```

Valid chapters and (for DDIA and Acing) sections are listed in `content/sources.js`. Cite where the
idea is actually explained, not every chapter that mentions it.
