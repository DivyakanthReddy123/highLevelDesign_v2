/** Design a dashboard of the top 10 products by sales volume (Acing ch. 17, with Acing 4.5 and DDIA ch. 12). */
export const guided = {
  id: 'top-k-dashboard',
  title: 'Design a Top-10 Products Dashboard',
  category: 'data-analytics',
  difficulty: 'hard',
  tags: ['heavy hitters', 'Lambda architecture', 'multi-tier aggregation', 'count-min sketch', 'rollups'],
  concepts: [
    'back-of-envelope',
    'batch-vs-stream',
    'partitioned-log',
    'stream-windows-watermarks',
    'probabilistic-data-structures',
    'hot-partitions',
    'materialized-views',
    'idempotent-consumers',
    'reconciliation-auditing',
    'oltp-vs-olap',
  ],
  refs: [
    { src: 'acing', ch: 17 },
    { src: 'acing', ch: 17, sec: '17.7' },
    { src: 'acing', ch: 4, sec: '4.5' },
    { src: 'ddia', ch: 12, sec: 'Batch and Stream Processing' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'A Top K (heavy hitters) dashboard: the 10 best-selling products on Amazon by sales volume, which the business uses to decide whether to promote or discontinue products (Acing’s scope).',
        'Periods: counts are aggregated by specified intervals such as hour, day, week, month and year. The dashboard shows both ranks and counts, and showing more than 10 products is fine.',
        'Accuracy by age: approximate counts and ranks are acceptable for the last few hours; older periods need exact counts, for any number of products and going back years.',
        'Only the initial sale counts: refunds, exchanges, disputes and recalls are ignored for now. Ties may be broken arbitrarily.',
        'Users: employees only, so the request rate is low. The same design answers other Top K questions, such as most-viewed products, most-downloaded apps, most-watched videos, most-played songs, most-traded stocks and most-shared posts (Acing’s examples).',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Scale: 10 billion sales events a day across about 1 million products, with access to the store’s data centers (Acing’s assumptions).',
        'Accuracy against cost: exact real-time counts and rankings at this volume are resource-intensive, so trade accuracy on recent data for scalability, lower cost, less complexity and easier maintenance.',
        'Consistency and latency are not concerns for computing lists: a period’s list is expected hours after the period ends, and generating it may take many minutes. The result is eventually consistent.',
        'Availability: high availability is not required, since only employees use the dashboard. Reading it should still be quick: Acing aims for a query P99 under 1 second.',
        'Independence: sales events feed many analytics pipelines, so this one must be built and retired without changes to the sales service (Acing’s separation of responsibility).',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Event rate: 10^10 sales a day ÷ 86,400 s ≈ 116,000 events/s on average (our arithmetic; Acing gives only the daily figure).',
        'Raw volume: 1 KB per event × 10^10 = 10 TB a day (Acing), ≈ 116 MB/s and ≈ 3.65 PB a year. Keeping years of raw events only to rank products would be wasteful, so aggregate early and keep raw events only as long as disputes, troubleshooting or compliance need them.',
        'Counts in memory: 1 M products × ~16 B (8-byte ID, 8-byte count) ≈ 16 MB per time bucket before overhead, so one host can hold every count, but it cannot ingest the stream; Acing doubts one host could take even 1 B events a day, a tenth of this load. Hence many aggregation hosts in tiers.',
        'Rollup rows for 1 M products (Acing): hourly, 24 M a day (168 M a week); daily, 7 M a week (~365 M a year); monthly, only 1 M a month (12 M a year). Acing’s monthly line, 28–31 M rows a month and 336–372 M a year, actually counts daily rows, so the book’s figures differ.',
        'SQL size: 400 M rows × 10 columns × 8 B = 32 GB (Acing), about a year of daily rows, so one host suffices. A year of hourly rows would be ~8.8 B rows, ~700 GB, so keep full hourly counts only until the daily rollup uses them, plus each hour’s top rows (our arithmetic and suggestion).',
        'Dashboard traffic: a handful of employees, so read load is negligible; the cost is all on the write and aggregation side.',
      ],
    },
    {
      name: 'API',
      points: [
        'Dashboard query (our naming; Acing describes a browser app that sends a GET request to a backend, which runs SQL): GET /v1/top-products?period=day&start=2023-01-01&k=10 → 200 { period, start, end, products: [{ product_id, rank, count, source }] }, where source says whether a row is exact (batch) or approximate (speed).',
        'Read target: P99 under 1 second, so the backend runs one simple SELECT against a precomputed top_1000 view instead of filtering and sorting the count tables, which can take seconds (Acing).',
        'Caching: the browser app and the backend can cache responses, because a finished period’s list changes only when batch results replace speed results (Acing).',
        'Ingest is event-driven, not an API: the sales backend publishes each sale, (timestamp, product_id), to a Kafka topic that every downstream analytics pipeline can read (Acing’s event-driven architecture).',
        'Internal control: each aggregation host has an endpoint that reloads the product IDs it owns, so the host-to-product map can change without restarting the cluster (Acing).',
      ],
    },
    {
      name: 'Data model and storage',
      points: [
        'Sales event on Kafka: (timestamp, product_id). Exact timestamps stay with the sales service; analytics keeps only counts (Acing).',
        'Aggregated event: (product_id, start_time, end_time, count, aggregation_host_id), and the window never crosses an hour boundary: (01:00, 01:10) is fine, (01:55, 02:05) is not. One flush carries many as a list of (product ID, earliest timestamp, latest timestamp, number of sales), such as (123, 1620540831, 1620545831, 20).',
        'batch_table holds exact counts per product, period type and period start, rolled up hourly, daily, weekly and monthly. speed_table has the same shape with approximate counts from the streaming pipeline, and its rows are deleted once batch rows for that period exist.',
        'top_1000 view: for each period, the top 1,000 products from batch_table and speed_table, with a column saying which table each row came from. The backend takes as much as it can from batch rows and fills gaps with speed rows (Acing; writing the view is the book’s exercise).',
        'Stores (Acing): aggregated events in HDFS for the batch pipeline; counts in SQL, because the dashboard will want filters and aggregations (Redis would do for plain key lookups); checkpoints in Redis; the host → product ID map as a small config file in a shared object store.',
        'Keys (general practice, not in the books): batch_table’s primary key (period_type, period_start, product_id) plus an index on (period_type, period_start, count DESC), so one period’s top rows are a single index range read.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Lambda architecture (Acing): two parallel pipelines and a serving layer. A streaming pipeline ingests sales in real time and approximates counts and rankings quickly; batch pipelines run hourly, daily, weekly and yearly to compute exact ones.',
        'Event-driven source: the sales backend writes sales events to a shared logging service (Kafka or ELK) that every analytics pipeline reads.',
        'An aggregation service sits in front of both pipelines: it pre-aggregates sales by product and flushes the aggregated events to the streaming pipeline and, through Kafka, to HDFS, which shrinks both downstream clusters.',
        'The batch pipeline rolls the HDFS data up into batch_table; the streaming pipeline writes speed_table; the dashboard (browser app → backend → SQL) reads the top_1000 view built from both.',
        'Each batch run’s ETL job replaces the streaming results for its period, so users see exact numbers as soon as they exist (Acing).',
      ],
      diagram: `Sales backend ─sale event─► Shared logging service (Kafka)
                                       │
                                       ▼
                 Aggregation service (partitioned by product ID)
                     │ flush                       │ flush, via Kafka
                     ▼                             ▼
             Streaming pipeline                  HDFS
             (multi-tier hash tables               │
              + heaps; approximate)                ▼
                     │                     Batch pipeline: Hive rollups
                     │                     hour → day → week → month
                     ▼                             ▼
                speed_table ──► top_1000 view ◄── batch_table      (SQL)
                                      ▲
                                      │ SELECT
       Dashboard (browser app) ─GET─► Backend`,
    },
    {
      name: 'Aggregation service',
      points: [
        'Why aggregate first: sales arrive at ~116,000 events/s, and collapsing them into per-product counts before either pipeline shrinks both downstream clusters (Acing). The price: results are delayed by the aggregation and flush interval, which a dashboard needing low-latency updates could not accept.',
        'Aggregate by product ID: counting needs only the interval a sale falls in, not its exact timestamp, so a raw (timestamp, product_id) becomes (product_id, start_time, end_time, count, aggregation_host_id), with the window kept inside one hour.',
        'Partition by product ID so each host owns a set of products. The host ↔ product map can live in a config file in the code (each change restarts the cluster), a config file in a shared object store that hosts load at startup and reload through an endpoint, a SQL or Redis table, or a sidecar that fetches the host’s events.',
        'Acing picks the object-store file or the sidecar, so changes need no full restart, and a file over a database: YAML or JSON parses straight into a hash map, a few hundred or thousand hosts keep the file tiny, and the map changes too rarely to justify a database.',
        'Separation of responsibility: if exact timestamps must be kept, the sales service keeps them; analytics services must not become dependencies of sales or of one another.',
      ],
    },
    {
      name: 'Deep dive: flushing to two destinations',
      points: [
        'On each host: a hash table of product ID → count, fed in a loop (consume an event, update the table), with progress checkpointed to Redis as the IDs of aggregated events. More hosts than Kafka partitions are possible but rarely needed, because aggregation is cheap (Acing).',
        'Flush after a set period or when memory runs low, whichever comes first, by producing the aggregated tuples to a Kafka topic named Flush, as a single event if the batch is small (a few MB).',
        'One consumer per destination reads the flush event, writes it to HDFS or to the streaming pipeline, and records its own checkpoint in Redis, such as {"hdfs": "1620540831, complete"}. Without the Flush topic, a host that died mid-write would force those events to be re-aggregated.',
        'Failures (Acing): if a host dies around the flush, another host consumes the flush event and does the writes. An HDFS write that died midway has an unknown outcome, so a recovery job, run periodically over “processing” checkpoints a few minutes old, reads HDFS (expensive but rare) and retries. Recovery must be idempotent, and writes carry IDs so destinations can deduplicate.',
        'Other ways to keep destinations consistent (Acing): accept inconsistency where requirements allow (the stream may be off, the batch must be exact); audit periodically and discard and reprocess results that do not line up; or use a distributed transaction technique such as 2PC, Saga, change data capture or a transaction supervisor.',
        'Decision: a Flush topic, a Redis checkpoint per destination, and idempotent writes that carry IDs. Cost: more moving parts (Kafka, Redis, a recovery job) and an occasional expensive HDFS read to settle an unknown outcome.',
      ],
    },
    {
      name: 'Batch pipeline',
      points: [
        'Rollups by increasing interval (Acing): hour, then day, then week, then month and year, each stage reading the much smaller output of the stage before.',
        'The hourly rollup must read billions of events, so it runs a Hive query over HDFS and writes counts to batch_table; the daily, weekly and monthly rollups read and write only batch_table. Each rollup also writes its top K rows (or 2K, for flexibility) in descending order for the dashboard.',
        'One Airflow DAG per rollup, with four tasks: (1) verify that the dependent runs finished, using ExternalTaskSensor; (2) sum the counts with Hive or SQL into batch_table; (3) delete the matching speed_table rows; (4) regenerate the period’s Top K list from batch_table alone.',
        'Dependencies: a day needs its 24 hourly runs, a week its 7 daily runs and a month its 28–31 daily runs (Acing writes 28–30). Tasks 3 and 4 are separate so each can be rerun alone: a failed deletion must not force a rerun of the expensive Hive query in task 2.',
        'Batch is exact but slow: the latest hourly Hive job may take 30 minutes, and until it finishes, that hour’s, day’s, week’s and month’s lists are all incomplete. The streaming pipeline exists to fill that gap.',
      ],
      diagram: `aggregated events in HDFS
   │ rollup by hour: Hive query over billions of events
   ▼
hourly counts ─rollup by day─► daily counts ─┬─rollup by week──► weekly
                                             └─rollup by month─► monthly
(every level lives in batch_table; each also writes its top K rows)

one Airflow DAG per rollup:
verify upstream runs ─► sum counts into batch_table ─┬─► delete speed rows
                                                     └─► regenerate Top K`,
    },
    {
      name: 'Deep dive: the streaming pipeline',
      points: [
        'Single host (Acing): count products in a hash table, then keep the top K in a heap of size K, one per time bucket (hour, day, week, month, year). At the end of a period, store the heap, reset the counts and start the next period.',
        'Heap direction: Acing calls it a max-heap of size K, but evicting the root whenever the heap grows past K keeps the K largest only if the root is the smallest, so the size-K structure must be a min-heap (our correction).',
        'Horizontal scaling: one host cannot take the whole stream, so add tiers. Each tier’s hosts sum the (product, hour) counts from the tier before, and a final layer holds one heap per rollup interval; each host has its own Kafka topic (Acing).',
        'Partitioning (Acing 4.5): a layer-7 load balancer routes events by product ID (and possibly by sale time). Traffic is uneven, so give busy partitions more hosts or re-cut the partition ranges.',
        'Memory between tiers: a host receives the combined key spaces of the hosts above it, so upstream hosts must cap their key space, flushing more often if needed, and later tiers can be given more memory (Acing 4.5).',
        'Decision: partitioned multi-tier aggregation with per-interval heaps at the end. Cost: every tier adds latency plus replication, monitoring and alerting work, and a lost host takes with it everything its upstream hosts had sent.',
      ],
      diagram: `sales (Kafka) ─► layer-7 load balancer, routes by product ID range
                   │                     │                     │
                   ▼                     ▼                     ▼
tier 1:      hash table A–I        hash table J–R        hash table S–Z
             (product, hour)       (product, hour)       (product, hour)
                   └──────────┬──────────┘                     │
                              ▼                                ▼
tier 2:            sum of (product, hour)        sum of (product, hour)
                              └───────────────┬────────────────┘
                                              ▼
final hosts:          one heap each for hour, day, week, month, year
                                              │ heaps written 1 minute
                                              ▼ after each period ends
                                         speed_table`,
    },
    {
      name: 'Deep dive: time buckets and late events',
      points: [
        'Why aggregate by (product ID, timestamp)? A Top K list belongs to a period, so each sale must be counted in every range that contains it (Acing).',
        'Example: a sale at 2023-01-01 10:08 UTC counts in the hour [10:00, 11:00), the day [2023-01-01, 2023-01-02), the Monday-start week [2022-12-26, 2023-01-02), the month [2023-01-01, 2023-02-01) and the year [2023, 2024).',
        'Acing’s version of this example has slips: its hour starts at 10:08, its week [2022-12-28, 2023-01-05) runs 8 days and ends on dates it calls Mondays (they are a Wednesday and a Thursday), and its month ends in “2013”.',
        'Aggregate at the smallest period, the hour, and derive the rest: events cross the cluster in seconds, so hardly any key is more than an hour old, and the number of keys stays under about twice the number of products (Acing).',
        'Closing a period: one minute after it ends (11:01 for the 10:00 hour) the final hosts write their heaps to speed_table; a straggler just triggers an updated heap, and old keys are kept for a few hours or days. Tracking every event so as to write only when all have arrived is overly complex and blocks early approximations (Acing).',
        'Decision: hourly keys, a one-minute grace period and rewrites for stragglers. Cost: a list published a minute after its period can still change, and anything later than the key retention is counted only by the batch pipeline.',
      ],
    },
    {
      name: 'Deep dive: approximation and count-min sketch',
      points: [
        'Fewer tiers for lower latency (Acing): layers of heaps only, which trades accuracy for faster updates and lower cost while the batch pipeline supplies exact numbers. The heap host gets its own image, because hash-table hosts scale up and down but one active heap host (plus replicas) suffices.',
        'Merging heaps can be wrong (Acing): with size-2 heaps, host 1 {A: 7, B: 6, C: 5} keeps A and B, and host 2 {A: 2, B: 4, C: 5} keeps B and C, so the merge picks A and B, yet the totals are A 9, B 10 and C 10 (Acing’s say C 11). Merging local lists is exact only when each product lives on one host (our note).',
        'Count-min sketch (Acing): replace each host’s ~1 M-entry hash table with a fixed array a few thousand counters wide and about 5 rows deep, one hash function per row. A sale increments one counter per row, and a product’s estimate is the minimum of its counters, so collisions can only overestimate; a heap of candidates still names the top products.',
        'Sizing (standard bounds, not in the books): width ⌈e/ε⌉ and depth ⌈ln(1/δ)⌉ cap each overestimate at ε × (sales in the window) with probability 1 − δ. ε = 10^-4 and δ = 1% give 27,183 × 5 counters, ~0.5 MB at 4 B each, for any number of products; the error scales with total volume, so heavy hitters rank well and the long tail badly.',
        'Reading it: Acing takes each row’s maximum and then the minimum of those maxima. That bounds the top count from above but names no product, and for second place it can undercount when two leaders share a counter; query each candidate’s own counters instead (our correction).',
        'Decision: count-min sketches plus heaps in the streaming pipeline, exact counts in the batch pipeline. Cost: recent rankings can be wrong where counts are close, which the requirements accept, and only the batch path can say exactly how many a product sold.',
      ],
    },
    {
      name: 'Deep dive: Lambda vs Kappa',
      points: [
        'The two shapes (Acing): Lambda runs two code bases on two clusters, each needing its own development, maintenance, logging, monitoring and alerting; Kappa keeps one streaming layer that processes data as it enters the log, exactly or approximately. DDIA adds that merging Lambda’s outputs is easy only for simple tumbling-window aggregates, which per-period counts are.',
        'The case against batch (Acing): HDFS’s 64 or 128 MB blocks (vs 4 KB for Unix file systems) make even a small batch job take minutes, against seconds for a stream; developers wait 30–60 minutes to learn whether a rerun worked; and one bug crashes a whole batch job but affects one event in a stream.',
        'Acing’s comparison: Lambda has separate pipelines, clusters, code bases and frameworks, and its batch side processes large volumes faster, but a batch error may force reprocessing everything. Kappa has one of each and is slower and costlier for large volumes, but delivers data as soon as it is ingested, and an error needs only the affected data reprocessed.',
        'Kappa’s storage problem: a long history in Kafka is costly and does not scale beyond a few PB, unlike HDFS. Log compaction keeps only the latest value per key, and rarely read history can move to object storage such as S3.',
        'Kappa for this dashboard (Acing): drop HDFS, the batch pipeline and the separate aggregation service, and aggregate by product ID and time range in multi-tier stream hosts. A serious bug then corrupts many counts with no batch run to repair them, so stop the Kafka consumers once the error rate passes a critical threshold.',
        'Decision: Lambda, because exact history comes cheaply from HDFS and Hive while the stream can stay approximate. Cost: two systems to build and operate; revisit Kappa, with exact counts in the stream and history in S3, if running both costs more than streaming everything.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Aggregation host crash: its in-memory counts are lost, but the Redis checkpoint of consumed events and the Flush topic let another host resume and finish any interrupted writes.',
        'Tier host crash in the streaming pipeline: the loss cascades, because the hosts feeding it overflow and their aggregates are lost too. Acing’s remedy is to make each node an aggregation unit, a few stateless hosts behind a load balancer sharing one Redis instance, so a single host failure loses nothing; checkpoints and dead-letter queues cover the rest.',
        'Batch task failure: rerun only the failed task, since counting, deleting speed rows and regenerating lists are separate tasks, and a downstream rollup waits on its sensor until its inputs exist.',
        'Slow or failed batch: the dashboard keeps serving speed_table rows for that period, marked approximate, until batch rows replace them.',
        'Silent errors: a write can return 200 and still have failed, so destinations deduplicate by event ID, and a periodic audit discards and reprocesses results that do not line up (Acing).',
        'Bad deploy in the stream: when the error rate passes the critical threshold, stop consuming rather than write wrong counts (Acing). In Lambda, the next batch run also overwrites whatever the stream got wrong.',
      ],
    },
    {
      name: 'Logging, monitoring and alerting',
      points: [
        'Batch ETL: rollup jobs run on a shared ETL platform already wired to logging, monitoring and alerting, which alerts on unusually long runtimes and on any failed task (Acing).',
        'Data quality: the rollups write tables that a batch auditing service (Acing ch. 10) checks with validation queries for invalid data points, such as the latest hourly rollup being older than expected.',
        'Streaming: error rate per stage against the critical threshold, consumer lag on the sales topic, and how long after a period ends its heap reaches speed_table, which should be about a minute (our targets).',
        'Agreement between the paths: when batch rows land, compare them with the speed rows they replace; a widening gap means the approximation, or a bug, has drifted (our suggestion).',
        'Dashboard: query P99 against the 1 s target, and the share of rows still served from speed_table for periods that should already be exact.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: sales events in Kafka; an aggregation service partitioned by product ID with a Flush topic and Redis checkpoints; Hive and SQL rollups by hour, day, week and month for exact counts; a multi-tier streaming pipeline with heaps and count-min sketches for fast approximate lists; batch_table and speed_table merged through a top_1000 view.',
        'Tradeoffs accepted: approximate rankings for the last few hours, two pipelines to maintain, and a minute or more before a period’s list first appears.',
        'Other discussion topics (Acing): lists per country or city; top K by revenue or by change in sales; searching products by name patterns; programmatic users such as ML and experimentation services, which bring availability and latency requirements; approximations before events are fully counted, or predictions before they happen.',
        'Corrections after the fact (Acing): refunds, exchanges, recalls and disputes, some arriving years later under a warranty, mean recounting old periods and regenerating their lists, which generalizes to regenerating any Top K list after any change in the data.',
      ],
    },
  ],
  summary:
    'At 10 B sales a day (~116,000 events/s, 10 TB a day at 1 KB each) over ~1 M products, with exact counts needed only for periods older than a few hours, I would use a Lambda architecture. The sales backend publishes events to Kafka; an aggregation service partitioned by product ID counts sales per product and hour and flushes them through a Flush topic to HDFS and a streaming pipeline, with a Redis checkpoint per destination. Airflow DAGs roll counts up by hour (Hive over HDFS), day, week and month into a SQL batch_table and delete the speed rows they replace. The streaming pipeline sums (product, hour) counts through tiers into one heap per period, written to speed_table a minute after each period ends; count-min sketches can replace the hash tables at the cost of overestimates, and merging per-host top K lists is exact only when each product lives on one host. The dashboard runs one SELECT on a top_1000 view that prefers batch rows.',
};

export const practice = {
  prompt:
    'Design a dashboard of the top 10 products on Amazon by sales volume for the last hour, day, week, month and year. There are 10 billion sales events a day across about 1 million products; approximate rankings are fine for the last few hours, older periods must be exact, and only employees use the dashboard.',
  stages: [
    {
      q: 'What do you clarify before designing the Top K dashboard?',
      sample:
        'Which periods (hour, day, week, month and year), whether we show counts as well as ranks (both), and how accurate the numbers must be: approximate for the last few hours and exact for anything older, which points to a Lambda architecture. Ties can go either way, and we count only the initial sale, ignoring refunds, exchanges and recalls. The scale is 10 billion sales events a day over about 1 million products, while only employees view the dashboard, so low latency and high availability are not required.',
      keywords: [
        ['hour', 'day', 'week'],
        ['approximate', 'approximation'],
        ['exact', 'accurate'],
        ['refund', 'refunds', 'returns'],
        ['10 billion', 'billion'],
        ['employees', 'internal'],
      ],
    },
    {
      q: 'Estimate the event rate, the raw data volume and the size of the rolled-up counts.',
      sample:
        '10 billion events a day is about 116,000 per second, and at 1 KB each that is 10 TB a day, roughly 3.6 PB a year, too much to keep just for this dashboard. With 1 million products, hourly rollups produce 24 million rows a day and daily rollups about 365 million rows a year, so a year of daily counts at ten 8-byte columns is about 30 GB and fits one SQL host. Every product’s count fits in one host’s memory, but no single host can ingest the stream, so aggregation must be spread across many hosts.',
      keywords: [
        ['116,000', 'per second'],
        ['10 tb', 'terabyte'],
        ['pb', 'petabyte'],
        ['24 million', 'rollup', 'rollups'],
        ['30 gb', 'one host', 'single host'],
      ],
    },
    {
      q: 'What does the dashboard call, and which events and tables do you store?',
      sample:
        'The dashboard calls one GET endpoint with a period and K, and the backend runs a simple SELECT on a top_1000 view so the query stays under a second. Sales events of product ID and timestamp go to Kafka; the aggregation service emits tuples of product ID, start and end time, count and host ID, with each window inside one hour. The batch pipeline writes exact rolled-up counts to batch_table, the streaming pipeline writes approximate counts to speed_table, and the view takes the top 1,000 per period from both, preferring batch rows. Counts live in SQL because the dashboard will want filters and aggregations, and aggregated events land in HDFS.',
      keywords: [
        ['get', 'endpoint'],
        ['top_1000', 'view'],
        ['batch_table', 'batch table'],
        ['speed_table', 'speed table'],
        ['kafka', 'event'],
        ['hdfs', 'sql'],
      ],
    },
    {
      q: 'Walk through the high-level architecture from a sale to the dashboard.',
      sample:
        'The sales backend publishes each sale to a Kafka topic. An aggregation service partitioned by product ID counts sales in hash tables and periodically flushes aggregated tuples through a Flush topic to HDFS and to the streaming pipeline, checkpointing each write in Redis. The batch pipeline rolls the counts up by hour, day, week and month with Hive and SQL and writes exact counts, while the streaming pipeline sums counts through tiers of hosts into heaps and produces approximate top K lists within minutes. The dashboard reads both through one view, and batch results replace the speed results as they become ready.',
      keywords: [
        ['kafka', 'topic'],
        ['aggregation service', 'aggregate'],
        ['product id', 'partition'],
        ['batch pipeline', 'rollup', 'roll'],
        ['streaming pipeline', 'stream'],
        ['heap', 'heaps'],
      ],
    },
    {
      q: 'How does the streaming pipeline compute top K at this volume, and where does approximation come in?',
      sample:
        'One host would keep a hash table of counts and a size-K heap, but it cannot ingest 10 billion events a day, so we partition by product ID and add tiers of hosts that sum (product, hour) counts until final hosts build one heap per period. Merging per-host top K lists is exact only when each product lives on one host: with hosts {A: 7, B: 6, C: 5} and {A: 2, B: 4, C: 5}, the merged top 2 is A and B, but the true totals are A 9, B 10 and C 10. To save memory, a count-min sketch replaces the hash table: a few hash rows of a few thousand counters each, where a product’s estimate is the minimum of its counters, so it can overestimate but never underestimate.',
      keywords: [
        ['hash table', 'counts'],
        'heap',
        ['tier', 'tiers', 'multi tier'],
        ['partition', 'product id'],
        ['count min sketch', 'sketch'],
        ['overestimate', 'overestimation'],
      ],
    },
    {
      q: 'Why not run everything as one streaming pipeline (Kappa), and how do you keep the system correct when hosts or jobs fail?',
      sample:
        'Lambda gives exact batch results and fast approximate stream results but needs two code bases, clusters and on-call setups; Kappa keeps one pipeline and processes data as it arrives, but reprocessing large volumes is slower, and keeping years of events in Kafka is costly beyond a few petabytes, so history moves to S3 or relies on compaction. Failed aggregation hosts are covered by the Flush topic and a Redis checkpoint per destination, with event IDs for deduplication and an idempotent recovery job. Each rollup DAG verifies its dependencies and keeps the speed_table deletion as a separate task so it can be rerun, and the streaming pipeline stops consuming if its error rate passes a critical threshold.',
      keywords: [
        'kappa',
        'lambda',
        ['code base', 'codebase', 'two pipelines'],
        ['checkpoint', 'checkpointing'],
        'flush',
        ['error rate', 'critical'],
      ],
    },
  ],
  summary:
    'I would use a Lambda architecture, because recent rankings may be approximate but older periods must be exact. At 10 B sales a day (~116,000 events/s), the sales backend publishes events to Kafka, and an aggregation service partitioned by product ID counts sales per product and hour and flushes them through a Flush topic to HDFS and the streaming pipeline, with Redis checkpoints and event IDs for safe retries. Airflow rollup DAGs build exact hourly, daily, weekly and monthly counts in a SQL batch_table. The streaming pipeline sums counts through tiers into one heap per period, optionally with count-min sketches, and writes speed_table a minute after each period. The dashboard reads a top_1000 view that prefers batch rows; Kappa would save a code base but make reprocessing and long retention harder.',
};
