# v1 audit and v2 plan

Audit of [`highLevelDesignPractice@c914157`](https://github.com/DivyakanthReddy123/highLevelDesignPractice/tree/c914157)
(v1), measured against the four reference books, and the plan v2 follows. The v1 repository is
left untouched; v2 starts from an exact copy so every change is a reviewable diff.

> **Status (2026-12-04): complete.** All 15 modules (105 cards) and all 28 designs in the plan below
> are written to the v2 standard and pass `npm run validate:strict`, plus two designs added after it
> (Craigslist and database batch auditing, Acing ch. 7 and 10). What changed and where each
> piece comes from is recorded in [CHANGES.md](CHANGES.md).

## Method

1. Read every v1 card, guided design and practice set in full.
2. Ran the v2 content validator over the migrated v1 content to quantify quality issues.
3. Compared topic coverage chapter by chapter against _Designing Data-Intensive Applications_
   (DDIA), Alex Xu's _System Design Interview_ Vols. 1–2 and _Acing the System Design Interview_.
4. Exercised the v1 app in a browser at desktop and phone widths.

## Summary

v1 is a good skeleton: a clear Learn → Guided → Practice loop and a solid first five designs.
The gaps are depth and rigor rather than direction:

| Area           | v1        | Problem                                                                                                                                                                                                                              |
| -------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Quizzes        | 70        | Correct answers sit at A or B in 67 of 70 (A/B/C/D = 41/26/3/0); at least 13 use off-topic distractors ("Faster CSS loading", "Font size"); 11 have a correct option visibly longer than the rest. Recall can be passed by guessing. |
| Concept cards  | 70 unique | 22 have no deeper notes; several pairs overlap or duplicate (below); key DDIA topics are missing entirely.                                                                                                                           |
| Guided designs | 23        | 18 have 5–13 steps; only 1 includes back-of-the-envelope numbers; 14 have no API step; none links to the concepts it uses.                                                                                                           |
| Practice sets  | 23        | 21 have exactly 4 questions; none asks for estimation; no category or model summary.                                                                                                                                                 |
| References     | 251       | All free text, several pointing at the wrong chapter or a chapter name that does not exist.                                                                                                                                          |

## Findings

### Content quality

- **Guessable quizzes.** Position skew plus joke distractors means a learner can score well without
  knowing the material. v2 requires four plausible misconceptions, similar-length options, varied
  answer positions and an explanation of why the tempting wrong option is wrong (enforced by the
  validator).
- **Duplicates and overlaps.** `graceful-degradation` existed twice with the same id (progress for one
  overwrote the other); `hot-key` ≈ `hot-partitions`; `consistency` ≈ `consistency-models`;
  `observability` ≈ `logs-metrics-traces`; `queue`/`pubsub` ≈ `queue-vs-pubsub-vs-stream`; two
  payment practice sets. v2 merges each pair into one stronger card.
- **Shallow designs.** After the first five, walkthroughs skip estimation, API shape and the deep
  dives the books spend most pages on (for example YouTube's transcoding DAG and CDN cost, Google
  Drive's block-level delta sync, the key-value store's write/read path, gossip and Merkle-tree repair).
- **Thin practice.** Four short questions cannot rehearse a 45-minute interview. v2 practice follows
  the interview flow: scope, estimation, API/data, architecture, deep dives, failure handling.
- **Loose categories.** "Core Scaling" vs "Scaling", "Messaging" vs "Async", consistent hashing filed
  under Databases, signed URLs under Distributed Systems, transcoding workers under Operations.
  v2 groups cards by a deliberate learning path instead.
- **Unverifiable references.** For example "Alex Xu Vol. 2: Leaderboard" (the chapter is _Real-time
  Gaming Leaderboard_), "DDIA Ch. 3" for caching (Ch. 3 is storage engines). v2 references are
  structured (`{ src, ch, sec }`) and validated against each book's table of contents.

### App defects (fixed in the restructure)

| Defect                                                                                 | Effect                                                                                |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Default state shipped `streak: 4`, `todayCount: 7`, a preset "continue" card           | New learners saw fake progress                                                        |
| Duplicate card id                                                                      | Two cards shared one progress record                                                  |
| 20 diagrams stored a literal `\n`                                                      | Diagrams rendered as one broken line                                                  |
| 32 interview phrases already contained quotes                                          | UI showed doubled quotation marks                                                     |
| "Types / variations" only rendered with deeper notes                                   | 22 cards hid their variants                                                           |
| Title progress dash highlighted the 4th bar via CSS                                    | Progress indicator was wrong on every card                                            |
| Service worker cache-first with a fixed name, deleting every other cache on the origin | Content never refreshed; other GitHub Pages apps on the same origin lost their caches |
| Fixed review delays ("1 day", "4 days") regardless of history                          | No real spaced repetition                                                             |
| No URL routing                                                                         | Reload, back and shared links always returned to the home page                        |
| Nav overflowed at phone width                                                          | Practice and Tools were unreachable without horizontal scrolling                      |

## Coverage gaps against the books

### Concepts missing in v1

| Topic                                                 | Primary source                             | v2 card                                                  |
| ----------------------------------------------------- | ------------------------------------------ | -------------------------------------------------------- |
| 4-step interview framework and time budget            | Xu Vol. 1 ch. 3; Acing ch. 2               | `interview-framework`                                    |
| Non-functional requirements checklist                 | Acing ch. 3; DDIA ch. 1                    | `non-functional-requirements`                            |
| Deep dive and wrap-up                                 | Xu Vol. 1 ch. 3; Acing ch. 2               | `deep-dive-wrap-up`                                      |
| Powers of two, latency numbers, availability nines    | Xu Vol. 1 ch. 2                            | `powers-of-two`, `latency-numbers`, `availability-nines` |
| Vertical vs horizontal scaling, stateless tier        | Xu Vol. 1 ch. 1; Acing ch. 3               | `vertical-horizontal-scaling`, `stateless-services`      |
| DNS, GeoDNS, anycast                                  | Xu Vol. 1 ch. 1; Acing ch. 1               | `dns-geodns`                                             |
| Monolith vs microservices, service discovery, sidecar | Acing ch. 6, app. A                        | `monolith-vs-microservices`, `service-discovery`         |
| Cache invalidation races                              | Acing ch. 4                                | `cache-invalidation`                                     |
| B-tree vs LSM-tree storage engines                    | DDIA ch. 3                                 | `storage-engines`                                        |
| Bloom filters                                         | DDIA ch. 3; Xu Vol. 1 ch. 6                | `bloom-filters`                                          |
| Encoding and schema evolution                         | DDIA ch. 4                                 | `encoding-schema-evolution`                              |
| Replication lag anomalies                             | DDIA ch. 5                                 | `replication-lag`                                        |
| Failover, split brain, lost writes                    | DDIA ch. 5                                 | `failover-split-brain`                                   |
| Read repair, anti-entropy, Merkle trees               | DDIA ch. 5; Xu Vol. 1 ch. 6                | `anti-entropy`                                           |
| Secondary indexes on partitioned data                 | DDIA ch. 6                                 | `secondary-indexes`                                      |
| Rebalancing and request routing                       | DDIA ch. 6                                 | `rebalancing-routing`                                    |
| Lost updates, write skew, phantoms                    | DDIA ch. 7                                 | `write-skew-lost-updates`                                |
| Pessimistic vs optimistic concurrency control         | DDIA ch. 7; Xu Vol. 2 ch. 7                | `concurrency-control`                                    |
| Two-phase commit                                      | DDIA ch. 9; Acing app. D                   | `two-phase-commit`                                       |
| Partial failures and timeouts                         | DDIA ch. 8                                 | `partial-failures-timeouts`                              |
| Unreliable clocks                                     | DDIA ch. 8                                 | `unreliable-clocks`                                      |
| Lamport timestamps and vector clocks                  | DDIA ch. 5, 9; Xu Vol. 1 ch. 6             | `logical-clocks`                                         |
| Consensus and coordination services                   | DDIA ch. 9                                 | `consensus`                                              |
| Gossip and failure detection                          | Xu Vol. 1 ch. 6; Acing ch. 3               | `gossip-failure-detection`                               |
| Unique ID generation (Snowflake)                      | Xu Vol. 1 ch. 7                            | `unique-id-generation`                                   |
| Event sourcing and CQRS                               | DDIA ch. 11; Acing ch. 5; Xu Vol. 2 ch. 12 | `event-sourcing-cqrs`                                    |
| Stream windows                                        | DDIA ch. 11; Xu Vol. 2 ch. 6               | `stream-windows-watermarks`                              |
| Fault tolerance and redundancy                        | DDIA ch. 1; Acing ch. 3                    | `fault-tolerance`                                        |
| Polling, long polling, WebSocket, SSE                 | Xu Vol. 1 ch. 12; Acing ch. 6              | `realtime-delivery`                                      |
| REST resource design, pagination, webhooks            | Acing ch. 2, 6; Xu Vol. 2 ch. 11           | `rest-api-design`, `pagination`, `webhooks`              |
| OAuth 2.0, OpenID Connect, tokens                     | Acing app. B                               | `oauth-oidc-tokens`                                      |
| Encryption and privacy                                | Acing ch. 3                                | `encryption-privacy`                                     |
| Monitoring and alerting practice                      | Acing ch. 2; Xu Vol. 2 ch. 5               | `monitoring-alerting`                                    |
| Deployment strategies                                 | Acing ch. 1, 3                             | `deployment-strategies`                                  |
| Tries for typeahead                                   | Xu Vol. 1 ch. 13; Acing ch. 11             | `trie-typeahead`                                         |
| Count-min sketch, HyperLogLog                         | Acing ch. 17; DDIA ch. 11                  | `probabilistic-data-structures`                          |

### Designs missing in v1

| Design                   | Source          |
| ------------------------ | --------------- |
| Unique ID generator      | Xu Vol. 1 ch. 7 |
| Nearby friends           | Xu Vol. 2 ch. 2 |
| Google Maps              | Xu Vol. 2 ch. 3 |
| S3-like object storage   | Xu Vol. 2 ch. 9 |
| Content delivery network | Acing ch. 13    |
| Top-K products dashboard | Acing ch. 17    |

Re-scoped: v1 "Maps / Nearby Search" becomes **Proximity service** (Xu Vol. 2 ch. 1); v1 "Email
service" becomes the **Distributed email service** of Xu Vol. 2 ch. 8, with transactional sending
covered by the notification system; v1 "Ticket booking" merges into **Hotel reservation**.

## v2 plan

### Learning path: 15 modules, 105 cards

| #   | Module                            | Cards |
| --- | --------------------------------- | ----- |
| 1   | Interview Method                  | 5     |
| 2   | Estimation & Numbers              | 5     |
| 3   | Scaling Foundations               | 7     |
| 4   | Caching & CDN                     | 8     |
| 5   | Databases & Storage               | 10    |
| 6   | Replication                       | 6     |
| 7   | Partitioning                      | 5     |
| 8   | Transactions & Consistency        | 8     |
| 9   | Distributed Systems Core          | 8     |
| 10  | Messaging & Streaming             | 10    |
| 11  | Reliability & Resilience          | 10    |
| 12  | APIs & Real-Time                  | 6     |
| 13  | Security & Abuse Prevention       | 5     |
| 14  | Observability & Operations        | 5     |
| 15  | Design Patterns & Data Structures | 7     |

### Designs: 28 walkthroughs, each with a practice set

| Category         | Designs                                                                                                              |
| ---------------- | -------------------------------------------------------------------------------------------------------------------- |
| Web & Social     | URL shortener, news feed, chat, notification system, search autocomplete, web crawler                                |
| Media & Files    | YouTube, Google Drive, photo sharing, S3-like object storage, CDN                                                    |
| Location         | Proximity service, nearby friends, Google Maps                                                                       |
| Infrastructure   | Rate limiter, unique ID generator, key-value store, distributed message queue, metrics monitoring, distributed email |
| Data & Analytics | Ad click aggregation, top-K dashboard, gaming leaderboard                                                            |
| Money & Booking  | Hotel reservation, payment system, digital wallet, stock exchange, checkout workflow                                 |

### Definition of done

- `npm run validate:strict` passes: every card has deeper notes, plausible quizzes and structured
  references; every design has 10+ steps including estimates, API, data model, deep dives and
  failure handling, links 3+ concept cards and has a practice set of 5+ questions.
- Each module and design lands as its own commit (`content(<area>): …`), checked in the browser.
