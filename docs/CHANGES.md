# Changes and sources

A plain-language record of what v2 changes compared with v1, and of where every piece of content
comes from.

- **v1** is [`highLevelDesignPractice@c914157`](https://github.com/DivyakanthReddy123/highLevelDesignPractice/tree/c914157).
  It was never modified. v2's first commit is an exact copy of it, so every change below is also
  visible as a git diff.
- The detailed, always-current list of which chapter backs each card and design is
  [CURRICULUM.md](CURRICULUM.md), generated from the content with `npm run docs`.

## Source of truth

All learning content is distilled from the four books supplied as PDFs. No other course, website
or video was used as a source. Where a point needed knowledge the books do not contain, the card
labels it in its own text, for example "(general practice, not in the books)", "(assumption)" or
"(our arithmetic)", so outside knowledge and our own estimates are never passed off as the books'.

| Short name | Book                                                     | Author(s)          | Edition used                                           | How the PDF was read                                                                                                                                 |
| ---------- | -------------------------------------------------------- | ------------------ | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| DDIA       | _Designing Data-Intensive Applications_                  | Martin Kleppmann   | O'Reilly Media, 2017                                   | Text layer extracted with `pdftotext`                                                                                                                |
| Xu Vol. 1  | _System Design Interview – An Insider's Guide_           | Alex Xu            | Independently published, 2020                          | Text layer extracted with `pdftotext`. Pages whose tables are images (for example the latency numbers) were rendered and read from the page image    |
| Xu Vol. 2  | _System Design Interview – An Insider's Guide, Volume 2_ | Alex Xu & Sahn Lam | Independently published, 2022 (ISBN 978-1-7360491-1-2) | Scanned PDF with no text layer. All 419 pages were run through OCR (RapidOCR), and figures and garbled passages were checked against the page images |
| Acing SDI  | _Acing the System Design Interview_                      | Zhiyong Tan        | Manning Publications, 2024                             | Text layer extracted with `pdftotext`                                                                                                                |

### How the books were used

1. **Every card and every design cites its chapters.** References are stored as data
   (`{ src, ch, sec }`) and shown in the app's _Read more_ panel. The validator rejects a reference
   to a chapter that does not exist in the book's table of contents. For DDIA and Acing it also
   rejects unknown section names or numbers, so a citation cannot point at a made-up place.
2. **Facts, numbers and examples come from the cited chapter; the wording is our own.** No passages
   were copied. The books are cited, not reproduced.
3. **Every rewritten file was checked against the book text before it was committed.** Each figure,
   definition, and claim about what a real system does was compared with the extracted book text.
4. **Dated facts are marked as dated.** DDIA was written in 2017, so a product detail that has since
   changed is worded as true "when DDIA was written". One example is Cassandra's default of 256
   partitions per node. Where the change matters, it is noted: Kafka depended on ZooKeeper until
   Kafka 4.0 replaced it with KRaft.

### Book errors found and corrected

The books are excellent but not error-free. Each of these was confirmed against the book text and
is either corrected in v2 or deliberately not repeated.

| Where                                       | What the book says                                                                                                                                                                                                                                                                                         | What v2 does                                                                                                                                                                                                                                                                        |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Xu Vol. 1 ch. 8, URL shortener              | 365 TB of storage for 10 years of URLs                                                                                                                                                                                                                                                                     | The 10 years were counted twice. 365 billion rows × ~150 bytes ≈ 55 TB before replication; the URL shortener design shows the arithmetic and says why                                                                                                                               |
| Xu Vol. 1 ch. 4, rate limiter               | Sliding-window example printed as "3 + 5 \* 0.7% = 6.5"                                                                                                                                                                                                                                                    | 3 + 5 × 0.7 = 6.5 requests (a fraction, not a percentage), rounded down to 6                                                                                                                                                                                                        |
| Xu Vol. 1 ch. 2, estimation                 | "tweet_id 64 bytes"                                                                                                                                                                                                                                                                                        | A 64-bit ID is 8 bytes; the estimation module warns against mixing the two up                                                                                                                                                                                                       |
| Acing 2.5, monitoring                       | A Pushgateway "pushes alerts to Alertmanager"                                                                                                                                                                                                                                                              | Not repeated. A Pushgateway holds metrics that short-lived jobs push, for Prometheus to scrape; Prometheus itself sends alerts to Alertmanager                                                                                                                                      |
| Acing 6.7, WebSocket                        | HTTP "creates a new connection for every request"                                                                                                                                                                                                                                                          | Not repeated. HTTP/1.1 keep-alive and HTTP/2 reuse connections                                                                                                                                                                                                                      |
| Acing 3.5, gossip and leader selection      | DynamoDB uses "a gossip protocol called vector clocks"; Kafka uses random leader selection                                                                                                                                                                                                                 | Not repeated. Vector clocks (version vectors) track causality and are not a gossip protocol; Kafka's controller assigns partition leaders                                                                                                                                           |
| Acing app. B, OAuth                         | Single-page apps use the implicit flow                                                                                                                                                                                                                                                                     | Shown as Acing's mapping, followed by current guidance (authorization code with PKCE, from the OAuth 2.0 Security Best Current Practice), labelled as outside the books                                                                                                             |
| Xu Vol. 1 ch. 6, key-value store            | Two versions are siblings if _any_ counter in Y is less than X’s                                                                                                                                                                                                                                           | That test fires for a plain ancestor too; v2 requires each version to have a higher counter somewhere                                                                                                                                                                               |
| Xu Vol. 1 ch. 10, notifications             | The email API example is printed under the path `/v/sms/send`                                                                                                                                                                                                                                              | Named `/v1/email/send`                                                                                                                                                                                                                                                              |
| Xu Vol. 1 ch. 13 and 15; Xu Vol. 2 ch. 2    | ~24,000 autocomplete QPS, ~240 uploads/s and 14 M location pushes/s                                                                                                                                                                                                                                        | Rounded up: 23,148/s, 231/s and 13.4 M/s (334 K × 400 × 10%); v2 gives the exact figures                                                                                                                                                                                            |
| Xu Vol. 2 ch. 1, proximity                  | The caching paragraph maps search radii to geohash lengths that contradict the book’s own Table 1.5                                                                                                                                                                                                        | Uses the table: 0.5 km → 6, 1–2 km → 5, 5–20 km → 4                                                                                                                                                                                                                                 |
| Xu Vol. 2 ch. 3, Google Maps                | “About 4.3 trillion” tiles at zoom 21, and the GPS-update rate labelled as navigation QPS                                                                                                                                                                                                                  | 4^21 ≈ 4.4 trillion, as the book’s own table says; route requests are estimated separately                                                                                                                                                                                          |
| Xu Vol. 2 ch. 5, metrics                    | Table 5.5 rolls the samples 10, 16, 20 and 30, 20, 30 up to averages of 19 and 25                                                                                                                                                                                                                          | 15.3 and 26.7 (checked on the page image)                                                                                                                                                                                                                                           |
| Xu Vol. 2 ch. 5, metrics                    | Figure 5.18 is titled double-delta encoding but shows plain deltas (10, 10, 9, 11); “10 million metrics written per day”                                                                                                                                                                                   | Plain deltas, with delta-of-delta (10, 0, −1, 2) explained; 10 M is the number of series, about 1 M points/s at 10 s sampling                                                                                                                                                       |
| Xu Vol. 2 ch. 6, ad clicks                  | Lists Avro among columnar formats; 30% growth a year “doubles traffic every 3 years”; calls the top-N window “sliding”                                                                                                                                                                                     | Avro encodes rows (DDIA contrasts it with Parquet); 1.3^3 ≈ 2.2×; the window is what DDIA calls hopping                                                                                                                                                                             |
| Xu Vol. 2 ch. 7, hotel                      | `CHECK (total_inventory − total_reserved ≥ 0)` alongside 10% overbooking; `room_type_rate` keyed by (hotel_id, date); nights selected with `date BETWEEN start AND end`                                                                                                                                    | The constraint must allow total_reserved ≤ 1.1 × total_inventory; rates need room_type_id in the key; use date ≥ start and date < end, or the checkout night is booked too                                                                                                          |
| Xu Vol. 2 ch. 8, email                      | Table 8.3 marks `filename` as the attachments table’s partition key and `email_id` as its clustering key                                                                                                                                                                                                   | Partition by email_id, cluster by filename, so one email’s files sit together                                                                                                                                                                                                       |
| Xu Vol. 2 ch. 9, object storage             | The UNIX analogy puts the file name in the inode                                                                                                                                                                                                                                                           | UNIX keeps names in directory entries that point to inodes; noted as outside the books                                                                                                                                                                                              |
| Xu Vol. 2 ch. 10, leaderboard               | `INFO keyspace` counts a shard’s players; rank 361 → `ZREVRANGE 357 365`; equal scores share a rank but `ZREVRANK` is used for ranks                                                                                                                                                                       | INFO keyspace counts keys, so use `ZCARD`; that range fits a 0-based position (356–364 for a displayed rank); a shared rank is 1 + `ZCOUNT` of higher scores                                                                                                                        |
| Xu Vol. 2 ch. 11, payments                  | The `payment_order` table stores `buyer_account`; “Discovery” among the card schemes                                                                                                                                                                                                                       | The order needs the seller, as the API’s order does, so v2 stores seller_account; the network is Discover, and v2 does not repeat the name                                                                                                                                          |
| Xu Vol. 2 ch. 12, wallet                    | The saga in Figure 12.13 “compensates” the step that failed (A +$1 after a failed A −$1; C −$1 after a failed C +$1)                                                                                                                                                                                       | A failed local transaction has already rolled back, so only committed steps are undone; otherwise the compensation creates or destroys $1 (checked on the page image)                                                                                                               |
| Xu Vol. 2 ch. 13, stock exchange            | The risk limit is “1 million shares of Apple” in one place and “$1M” of trade volume in another; cancel is in scope but has no endpoint; the matching pseudocode scans only the order’s own price level and deletes partly filled resting orders; candle prices are typed Double, the rest of the API Long | The unit is flagged for the interviewer; DELETE /v1/order/{id} is added; matching walks levels from the best price, shrinks partial fills and rests the remainder; integers everywhere                                                                                              |
| Acing 9.3, notifications                    | 1 PB a day kept for one week is “~10 PB”                                                                                                                                                                                                                                                                   | 7 PB                                                                                                                                                                                                                                                                                |
| Acing 7.1, 7.3 and 7.19.9, Craigslist       | The storage estimate (10 GB of text a day) leaves out photos; `phone_number` is typed integer; the saved-search digest query reads only searches saved yesterday                                                                                                                                           | “Fits on one host” holds for the SQL data only; phone numbers are text (leading zeros, “+”, and 10-digit numbers overflow a 32-bit INT); the one-day filter belongs on the posts searched                                                                                           |
| Acing 12.2, Flickr                          | 1 PB of uploads a day is “over 1 GB/second”, so plan for 10 GB/s at peak                                                                                                                                                                                                                                   | 1 PB/day averages ~11.6 GB/s, so the planned peak is below the average                                                                                                                                                                                                              |
| Acing 12.4, Flickr schema                   | `Favorite` marks `cdn_photo_key` and `user_id` each UNIQUE; the `Image` index names columns `Resolution, UserId`                                                                                                                                                                                           | UNIQUE (user_id, cdn_photo_key) and an index on (resolution, owner_id)                                                                                                                                                                                                              |
| Acing 10.1, 10.2 and 10.5.2, batch auditing | MongoDB write concern 1 means “all nodes must be consistent with the leader”; `result.length <= 5` on rows grouped by user, and `result.length <= 100` on one COUNT(*) row; week-over-week change divided by today’s partial count; `INSERT … IF NOT EXISTS` in SQL                                        | w = 1 means only the leader acknowledged, which is why the write can be rolled back; check each count (or select violations and require none); compare complete days and divide by the older count; `INSERT IGNORE` or `ON CONFLICT DO NOTHING` (IF NOT EXISTS is Cassandra syntax) |
| Acing 17.7, top-k merge                     | The merged example’s totals                                                                                                                                                                                                                                                                                | Recomputed: C ties B at 10 and A has 9, which is why merging per-host heaps fails                                                                                                                                                                                                   |
| Acing 17.5–17.7, top-10 dashboard           | Monthly rollups give “28–31 M rows/month”; a month needs “28–30” daily runs; a sale at 10:08 falls in the hour from 10:08, the week 2022-12-28 to 2023-01-05 (“both Mondays”) and a month ending “2013-02-01”; a “max-heap of size K”; read a count-min sketch by taking row maxima, then their minimum    | 1 M rows a month (28–31 M is the daily count); 28–31 runs; the hour starts at 10:00, the week is 2022-12-26 to 2023-01-02 and the month ends 2023-02-01; a size-K top list needs a min-heap; query each candidate’s own counters                                                    |

## What changed

### 1. Repository and app

- **History you can follow.** The exact v1 baseline comes first, then one commit per part, each
  pushed as it landed.
- **One big file split up.** v1 kept all content in a single 231 KB `data.js`. v2 has one file per
  learning module (`content/fundamentals/`) and one per design (`content/designs/`, walkthrough and
  practice set together).
- **Standard app structure.** ES modules in `src/` split into core logic, helpers, page models and two
  designs. There is no build step and nothing to install, so it runs on GitHub Pages or any static
  host. See [ARCHITECTURE.md](ARCHITECTURE.md).
- **Every screen has a link.** Cards, design steps and practice questions are deep-linkable, so
  refresh, back/forward and shared links work. v1 always went back to the home page.
- **Real spaced repetition.** Each rating button shows when the card will come back, and a review
  queue collects due cards. v1 used fixed delays regardless of how well you knew a card.
- **v1 bugs fixed:**
  - New learners saw a fake 4-day streak and 7 "reviewed" cards.
  - One card was stored twice under the same id, so their progress collided.
  - 20 diagrams rendered as one broken line because of a literal `\n`.
  - 32 interview phrases showed doubled quotation marks.
  - "Types and variations" was hidden on 22 cards.
  - The progress bar always lit the 4th dash.
  - Part of the navigation was cut off on phones.
  - The offline cache never refreshed and could delete other apps' caches.

### 2. Quality checks

- **Content validator** (`npm run validate`). It checks the schema, unique ids, quiz answers,
  chapter and section references, links between designs and cards, diagram width (at most 76
  characters per line), filler phrasing, quiz answer positions, and that each practice model
  answer covers its own keywords. `--strict` turns quality warnings into errors.
- **30 unit tests** (router, store, scheduler, text matching, content index), plus ESLint, Prettier
  and EditorConfig.
- **Answer checking fixed during review:** a number written against its unit (“300K”, “10GB”) and
  the -ed, -ing and plural forms of words ending in “e” (“released”, “charging”) now match their
  keywords. On phones, wide diagrams now scroll inside their own box instead of widening the page.
- **GitHub Actions CI** runs all of it on every push, and fails if CURRICULUM.md is out of date.

### 3. Learning content

Every rewritten card now has:

- a precise definition, why it matters and when to use it;
- a concrete example with real numbers;
- tradeoffs stated as costs, and the sentence to say in an interview;
- three to five deeper notes;
- a quiz whose wrong options are real misconceptions;
- book references.

In v1, the correct quiz answer was option A or B in 67 of 70 quizzes, and at least 13 quizzes used
off-topic distractors such as "Font size", so quizzes could be passed by guessing.

| Module                               | v1 cards | v2 cards | What changed                                                                                                                                                                                                |
| ------------------------------------ | -------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01 Interview Method                  | 2        | 5        | Added the four-step framework, a non-functional requirements checklist, and the deep dive and wrap-up                                                                                                       |
| 02 Estimation & Numbers              | 2        | 5        | Added powers of two, latency numbers and availability nines; worked through Xu's Twitter estimate                                                                                                           |
| 03 Scaling Foundations               | 2        | 7        | Added vertical vs horizontal scaling, stateless services, DNS/GeoDNS, monolith vs microservices, and service discovery                                                                                      |
| 04 Caching & CDN                     | 7        | 8        | Added cache invalidation; all four write strategies now on one card; every card rewritten                                                                                                                   |
| 05 Databases & Storage               | 7        | 10       | Added B-trees vs LSM-trees, Bloom filters, and encoding and schema evolution                                                                                                                                |
| 06 Replication                       | 3        | 6        | Added replication lag anomalies, failover and split brain, and read repair with Merkle trees                                                                                                                |
| 07 Partitioning                      | 4        | 5        | Merged two duplicate hot-key cards; added secondary indexes, and rebalancing and request routing                                                                                                            |
| 08 Transactions & Consistency        | 7        | 8        | Merged two overlapping consistency cards; added write skew and phantoms, and two-phase commit; CAP now includes PACELC; reservation locking became a general concurrency-control card                       |
| 09 Distributed Systems Core          | 2        | 8        | Added partial failures and timeouts, unreliable clocks, logical clocks, consensus, gossip and failure detection, and unique IDs                                                                             |
| 10 Messaging & Streaming             | 10       | 10       | Three overlapping queue cards became two; added event sourcing and CQRS; batch vs stream now covers Lambda and Kappa                                                                                        |
| 11 Reliability & Resilience          | 9        | 10       | Added faults, failures and redundancy; backpressure widened into bulkheads and load shedding; multi-region rewritten as disaster recovery (RPO and RTO)                                                     |
| 12 APIs & Real-Time                  | 2        | 6        | Added polling, WebSocket and SSE; REST API design; pagination; webhooks                                                                                                                                     |
| 13 Security & Abuse Prevention       | 3        | 5        | Added OAuth 2.0 and OpenID Connect tokens, and encryption, secrets and privacy; rate limiting rebuilt around the five algorithms Xu compares                                                                |
| 14 Observability & Operations        | 4        | 5        | Merged two duplicate observability cards; added monitoring and alerting, and deployment strategies                                                                                                          |
| 15 Design Patterns & Data Structures | 6        | 7        | Added tries for typeahead and probabilistic sketches (count-min, HyperLogLog); the two media cards became one upload-and-processing pipeline card; fan-out, derived views, search and geo indexes rewritten |
| **Total**                            | **70**   | **105**  |                                                                                                                                                                                                             |

**Designs.** Every rebuilt design follows the same 14–16 step structure:

1. Scope and requirements.
2. Estimates, with the arithmetic shown.
3. API and data model.
4. A diagram.
5. Two to five deep dives, each ending in a decision and its cost.
6. Scaling, failure handling, observability and a wrap-up.

In all, 30 designs: 22 of v1’s 23 rebuilt (ticket booking became part of hotel reservation) and 8
new (unique ID generator, nearby friends, Google Maps, S3-like object storage, the top-10 dashboard,
the CDN, Craigslist and database batch auditing). That is the plan in
[GAP_ANALYSIS.md](GAP_ANALYSIS.md) plus Acing’s last two design chapters (7 and 10), so every design
chapter of the four books now has a design.

Each has a six-question practice set whose model answers are checked against their own keywords,
and links the concept cards it applies: 102 of the 105 cards are applied in at least one design. The
other three (cache write strategies, circuit breakers, API versioning) are not used by any design
and are deliberately left unlinked.

| Design                          | Status                                                                            | Main sources                                             |
| ------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------- |
| URL Shortener                   | Rebuilt: 15 steps, 6 practice questions                                           | Xu Vol. 1 ch. 8, Xu Vol. 1 ch. 7, DDIA ch. 6             |
| Rate Limiter                    | Rebuilt: 16 steps, 6 practice questions                                           | Acing SDI ch. 8, Xu Vol. 1 ch. 4                         |
| Unique ID Generator             | New in v2: 14 steps, 6 practice questions                                         | Xu Vol. 1 ch. 7, DDIA ch. 8, DDIA ch. 9                  |
| Web Crawler                     | Rebuilt: 16 steps, 6 practice questions                                           | Xu Vol. 1 ch. 9, Xu Vol. 1 ch. 5, DDIA ch. 8             |
| Notification System             | Rebuilt: 16 steps, 6 practice questions                                           | Xu Vol. 1 ch. 10, Acing SDI ch. 9                        |
| News Feed                       | Rebuilt: 15 steps, 6 practice questions                                           | Xu Vol. 1 ch. 11, DDIA ch. 1, Acing SDI ch. 16           |
| Chat System                     | Rebuilt: 16 steps, 6 practice questions                                           | Xu Vol. 1 ch. 12, Xu Vol. 1 ch. 7, Acing SDI ch. 14      |
| Search Autocomplete             | Rebuilt: 16 steps, 6 practice questions                                           | Xu Vol. 1 ch. 13, Acing SDI ch. 11                       |
| YouTube                         | Rebuilt: 16 steps, 6 practice questions                                           | Xu Vol. 1 ch. 14, Acing SDI ch. 13                       |
| Google Drive                    | Rebuilt: 16 steps, 6 practice questions                                           | Xu Vol. 1 ch. 15, DDIA ch. 5, DDIA ch. 7                 |
| Photo Sharing (Flickr)          | Rebuilt: 16 steps, new 6-question practice set                                    | Acing SDI ch. 12, 13, 5                                  |
| Proximity Service               | Rebuilt: 16 steps, 6 practice questions                                           | Xu Vol. 2 ch. 1, DDIA ch. 3, DDIA ch. 5                  |
| Nearby Friends                  | New in v2: 15 steps, 6 practice questions                                         | Xu Vol. 2 ch. 2, Xu Vol. 1 ch. 5, DDIA ch. 11            |
| Google Maps                     | New in v2: 16 steps, 6 practice questions                                         | Xu Vol. 2 ch. 3, DDIA ch. 2, DDIA ch. 6                  |
| S3-like Object Storage          | New in v2: 16 steps, 6 practice questions                                         | Xu Vol. 2 ch. 9, Acing SDI ch. 4, DDIA ch. 3, DDIA ch. 5 |
| Key-Value Store                 | Rebuilt: 16 steps, 6 practice questions                                           | Xu Vol. 1 ch. 6, DDIA ch. 3, 5, 6                        |
| Distributed Message Queue       | Rebuilt: 16 steps, 6 practice questions                                           | Xu Vol. 2 ch. 4, DDIA ch. 11                             |
| Metrics Monitoring and Alerting | Rebuilt: 16 steps, 6 practice questions                                           | Xu Vol. 2 ch. 5, Acing SDI 2.5, DDIA ch. 11              |
| Distributed Email Service       | Rebuilt: 16 steps, 6 practice questions                                           | Xu Vol. 2 ch. 8, DDIA ch. 3, 5, 6                        |
| Ad Click Event Aggregation      | Rebuilt: 16 steps, 6 practice questions                                           | Xu Vol. 2 ch. 6, DDIA ch. 10, 11                         |
| Real-Time Gaming Leaderboard    | Rebuilt: 16 steps, 6 practice questions                                           | Xu Vol. 2 ch. 10, DDIA ch. 6                             |
| Top-10 Products Dashboard       | New in v2: 16 steps, 6 practice questions                                         | Acing SDI ch. 17, 4.5, DDIA ch. 12                       |
| Content Delivery Network        | New in v2: 16 steps, 6 practice questions                                         | Acing SDI ch. 13, 4.11                                   |
| Hotel Reservation               | Rebuilt: 16 steps, 6 practice questions; absorbs Ticket Booking (inventory holds) | Xu Vol. 2 ch. 7, Acing SDI ch. 15, DDIA ch. 7            |
| Payment System                  | Rebuilt: 16 steps, 6 practice questions                                           | Xu Vol. 2 ch. 11, DDIA ch. 12                            |
| Order Checkout Workflow         | Rebuilt: 16 steps, 6 practice questions                                           | Acing SDI ch. 5, Xu Vol. 2 ch. 11, DDIA ch. 9, 12        |
| Digital Wallet                  | Rebuilt: 16 steps, 6 practice questions                                           | Xu Vol. 2 ch. 12, DDIA ch. 9, 11, 12                     |
| Stock Exchange                  | Rebuilt: 16 steps, 6 practice questions                                           | Xu Vol. 2 ch. 13, DDIA ch. 7, 8, 9                       |
| Craigslist                      | New in v2: 16 steps, 6 practice questions                                         | Acing SDI ch. 7, DDIA ch. 4, 5                           |
| Database Batch Auditing         | New in v2: 16 steps, 6 practice questions                                         | Acing SDI ch. 10, 2.5, DDIA ch. 12                       |

**Renamed and merged card ids.** These v1 ids no longer exist. v1 had no deep links and v2 stores
progress under its own key, so nothing that worked before breaks.

| Module | v1 id                                                  | v2 id                                          |
| ------ | ------------------------------------------------------ | ---------------------------------------------- |
| 03     | `api-gateway-edge-proxy`                               | `api-gateway`                                  |
| 04     | `cache`, `write-through-write-back`                    | `caching-layers`, `cache-write-strategies`     |
| 05     | `sql-nosql`, `schema-migrations-online`                | `sql-vs-nosql`, `online-schema-migrations`     |
| 06     | `conflict-resolution-basics`                           | `conflict-resolution`                          |
| 07     | `hot-key`                                              | merged into `hot-partitions`                   |
| 08     | `consistency`                                          | merged into `consistency-models`               |
| 08     | `cap-theorem`, `reservation-concurrency`               | `cap-pacelc`, `concurrency-control`            |
| 10     | `queue`, `pubsub`, `queue-vs-pubsub-vs-stream`         | `message-queues`, `queue-pubsub-log`           |
| 10     | `batch-vs-stream-processing`, `late-events-watermarks` | `batch-vs-stream`, `stream-windows-watermarks` |
| 11     | `backpressure`, `health-checks-readiness-liveness`     | `bulkheads-load-shedding`, `health-checks`     |
| 11     | `multi-region-strategies`                              | `multi-region-dr`                              |
| 12     | `api-versioning-compatibility`                         | `api-versioning`                               |
| 13     | `authn-vs-authz`, `rate-limiter`                       | `authn-authz`, `rate-limiting`                 |
| 14     | `logs-metrics-traces`                                  | merged into `observability`                    |
| 15     | `media-upload-pipeline`, `thumbnail-transcoding`       | merged into `media-pipeline`                   |

The commit message of the module 08 rewrite (`2e597fb`) lists `consistency-models` as retired. That
is wrong: `consistency` was merged into `consistency-models`, which was kept.

### 4. Documentation

- [README.md](../README.md): what the app is and how to run it.
- [ARCHITECTURE.md](ARCHITECTURE.md): how the code is organised and why.
- [CONTENT_GUIDE.md](CONTENT_GUIDE.md): the editorial standard every card and design must meet.
- [GAP_ANALYSIS.md](GAP_ANALYSIS.md): the v1 audit and the v2 plan.
- [CURRICULUM.md](CURRICULUM.md): every card and design with its book references, plus a per-book
  reading companion. Generated.
- [CONTRIBUTING.md](../CONTRIBUTING.md), [CHANGELOG.md](../CHANGELOG.md) and this file.

### 5. A new look (2.1)

- **Two designs instead of one, with a button to switch.** _Board_ shows the course as a map of 15
  metal objects and every page as notes on the board. _Deck_ shows one idea at a time, in a room with
  its own colors. Switching keeps the page you are on and what you answered or wrote.
- **Light and dark** in both. The first visit follows the computer's setting.
- **Same content, checked by a test** that draws every card, step and practice question in both
  designs and compares them with the content files.
- **A diagram that runs.** In step 6 of the URL shortener you follow a request from part to part.
  The other designs still show their text diagrams.
- **Search window** with every card, design and practice set, in place of the side list.
- **Works offline after one visit.** Before, it took two.
- **Bugs fixed on the way:** "Skip to content" led to "Page not found", and after a quiz the rating
  buttons showed the intervals of the review that had just been recorded.

## Status

The v2 plan in [GAP_ANALYSIS.md](GAP_ANALYSIS.md) is complete, with two designs beyond it: 15
modules with 105 cards and 30 designs, each with a practice set. `npm run validate:strict` reports 0 errors and 0 warnings, all
tests pass, CURRICULUM.md is current, and the app was checked in the browser on desktop and phone
widths.
