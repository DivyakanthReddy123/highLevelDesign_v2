/** Design ad click event aggregation at Facebook or Google scale (Xu Vol. 2 ch. 6, DDIA ch. 10–11). */
export const guided = {
  id: 'ad-click-aggregation',
  title: 'Design Ad Click Event Aggregation',
  category: 'data-analytics',
  difficulty: 'hard',
  tags: ['MapReduce DAG', 'event time', 'watermark', 'exactly-once', 'Kappa architecture'],
  concepts: [
    'back-of-envelope',
    'partitioned-log',
    'consumer-groups',
    'batch-vs-stream',
    'stream-windows-watermarks',
    'delivery-semantics',
    'two-phase-commit',
    'hot-partitions',
    'fault-tolerance',
    'reconciliation-auditing',
    'encoding-schema-evolution',
    'distributed-locking',
  ],
  refs: [
    { src: 'xu2', ch: 6 },
    { src: 'ddia', ch: 11, sec: 'Reasoning About Time' },
    { src: 'ddia', ch: 11, sec: 'Fault Tolerance' },
    { src: 'ddia', ch: 10, sec: 'Reduce-Side Joins and Grouping' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'Business context: online ad inventory is traded through real-time bidding (RTB). An advertiser’s demand-side platform bids through an ad exchange for slots that a publisher offers through a supply-side platform, usually in under a second.',
        'Why clicks matter: advertisers are billed on aggregated click counts, campaign managers move budgets, audiences and keywords based on them, and the key metrics, click-through rate (CTR) and conversion rate, are computed from them. A wrong count is a wrong invoice and a wrong bid.',
        'Input (Xu’s scope): log files on many application servers, with new clicks appended at the end. Each event carries ad_id, click_timestamp, user_id, ip and country.',
        'Volume: 1 billion clicks a day across 2 million ads, growing 30% a year. That is Facebook or Google scale.',
        'Three queries: the click count of one ad over the last M minutes; the 100 most-clicked ads of the past minute, refreshed every minute (N and M configurable); and both of these filtered by ip, user_id or country.',
        'Edge cases in scope: clicks that arrive late, duplicate clicks, and any component failing at any time. Out of scope: running the auction itself and detecting click fraud, which Xu leaves to separate risk-control components.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Correctness first: the counts feed RTB and billing, and a discrepancy of a few percent can be worth millions of dollars (Xu).',
        'Late and duplicate events must be handled, not ignored: a click can reach the aggregator hours after it happened (Xu’s example is 5 hours late), and retries can deliver the same click twice.',
        'Robustness: a crashed aggregator, a lagging queue or a lost database node must not lose or double-count clicks, and the system must recover on its own.',
        'Latency: a few minutes end to end is acceptable, because the output serves billing and reporting. RTB must answer in under a second, which is why bidding and click aggregation are separate systems with very different budgets.',
        'Growth: 30% a year compounds to 1.3^3 ≈ 2.2× in three years (Xu rounds this to doubling), so every tier must scale out without a redesign.',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Events: 1 B daily active users × 1 click per user per day = 1 B clicks a day (Xu’s assumptions).',
        'Average rate: 10^9 ÷ 10^5 s = 10,000 clicks/s. Xu rounds a day (86,400 s) up to 10^5 s throughout the book; with 86,400 s the figure is ≈ 11,600/s, 16% higher.',
        'Peak: Xu assumes 5× the average, so 50,000 clicks/s (≈ 58,000/s with 86,400 s). At 0.1 KB per event that is only ~5 MB/s into the queue: bandwidth is easy, and correctness is the hard part (our arithmetic).',
        'Raw storage: 0.1 KB × 1 B = 100 GB a day, ≈ 3 TB a month and ≈ 37 TB a year before replication; with three replicas (assumption) ≈ 110 TB a year, which is why old raw data moves to cold storage.',
        'Aggregated rows: one per (ad, minute) that saw a click. 2 M ads × 1,440 minutes = 2.9 B possible buckets a day, more than the 1 B clicks, so per-minute counts shrink the data mainly for popular ads, and every filter dimension multiplies the buckets (our arithmetic).',
        'Reads: if every ad’s dashboard refreshes its count once a minute, 2 M queries a minute ≈ 33,000 reads/s on the aggregated data. That is why Xu calls the aggregated store read-heavy as well as write-heavy (our arithmetic).',
      ],
    },
    {
      name: 'Query API',
      points: [
        'The clients are dashboard users (data scientists, product managers, advertisers), not consumers, so the API is a small set of read queries against aggregated data (Xu).',
        'GET /v1/ads/{ad_id}/aggregated_count?from=&to=&filter= → 200 { ad_id, count }. from and to are minutes (long), defaulting to now minus 1 minute and now; count is the total between them.',
        'GET /v1/ads/popular_ads?count=&window=&filter= → 200 { ad_ids: [...] }: the top count (N) ads over the last window (M) minutes.',
        'filter is the ID of a predefined filtering strategy (Xu’s example: filter=001 drops non-US clicks), so two endpoints cover all three queries, and both read precomputed rows instead of raw events.',
        'There is no public write API: a log watcher on each application server ships new log lines into the first message queue. Authentication, and letting each advertiser query only its own ads, sit in front of the query service (general practice, not in the books).',
      ],
    },
    {
      name: 'Data model and storage',
      points: [
        'Raw data, one row per click: (ad_id, click_timestamp, user_id, ip, country), for example ad001, 2021-01-01 00:00:01, user1, 207.148.22.22, USA.',
        'Aggregated data, one row per ad per minute: (ad_id, click_minute, count). With filters it becomes (ad_id, click_minute, filter_id, count), where a filter table defines each filter_id by its region, ip and user_id criteria. The top N goes in most_clicked_ads(window_size in minutes, update_time_minute, most_clicked_ads as a JSON list of ad IDs).',
        'Keep both (Xu). Raw data is the full dataset, filterable by anything and the source for recalculation after a bug, but huge and slow to query; it is the backup and moves to cold storage as it ages. Aggregated data is small and fast but lossy (10 clicks may become 1 row); it is the active copy, tuned for queries.',
        'Store choice: raw writes run at 10,000–50,000/s with almost no reads, and aggregated data is a time series written and read every minute. A relational database could hold it, but scaling its writes is hard, so Xu uses Cassandra for both (InfluxDB also fits); both are built for heavy writes and time-range queries.',
        'Raw-data alternative (Xu): files capped at about 10 GB in S3, rotated by the stream processor that writes them, in a columnar format such as ORC or Parquet. Xu lists Avro among the columnar formats, but Avro encodes records row by row; DDIA contrasts Avro container files with column-oriented Parquet.',
        'Keys (general practice, not in the books): partition aggregated rows by ad_id with click_minute as the clustering column, so “ad X over the last M minutes” is one partition range scan; partition raw rows by ad_id and day so no partition grows without bound.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Clicks arrive as an unbounded stream: the log watcher pushes them to the data aggregation service, which every minute outputs per-ad counts and the top 100, and the query service reads those results from the database (Xu).',
        'A synchronous chain breaks under load: a traffic spike beyond what consumers can handle causes out-of-memory errors or crashes, and one component down stops everything. Kafka between the stages makes processing asynchronous, so producers and consumers scale and fail independently.',
        'Two queues: the first carries raw clicks (ad_id, click_timestamp, user_id, ip, country); the second carries per-minute counts (ad_id, click_minute, count) and the per-minute top N (update_time_minute, most_clicked_ads).',
        'Database writers poll a queue, convert messages to the database format and write them: one fills the raw data database from the first queue, the other fills the aggregation database from the second.',
        'Why not write aggregates straight to the database? The second queue makes end-to-end exactly-once possible (Xu): consuming clicks, emitting counts and advancing the input offset commit atomically inside one messaging system. DDIA explains why: atomic commit within one system is efficient, while a transaction spanning different technologies, such as Kafka and a database, is the fragile XA kind.',
      ],
      diagram: `Log watcher ─raw clicks─► MQ 1 (Kafka) ─► Data aggregation service
(tails app                   │            map → aggregate → reduce
 server logs)                │                       │ ad counts + top 100
                             │                       │ every minute
                             ▼                       ▼
                       Database writer         MQ 2 (Kafka)
                             │                       │ poll
                             ▼                       ▼
                       Raw data DB             Database writer
                       (Cassandra)                   │ write
                                                     ▼
                     Query service ──read──►  Aggregation DB
                     (dashboard)              (Cassandra)`,
    },
    {
      name: 'Aggregation service as a MapReduce DAG',
      points: [
        'Model the aggregation as a directed acyclic graph of small, single-purpose nodes (Map, Aggregate, Reduce), each sending its output downstream (Xu). Intermediate data stays in memory, and nodes talk over TCP across processes or through shared memory across threads.',
        'Map node: reads the source, filters and transforms events, and routes each by ad_id, for example ad_id % 2 = 0 to aggregate node 1 and the rest to node 2.',
        'Why not let aggregate nodes read Kafka partitions directly? Input may need cleaning or normalizing first, and if we do not control the producers, clicks for one ad_id can land in different partitions. The map node handles both.',
        'Aggregate node: counts clicks per ad_id in memory every minute. In MapReduce terms it is part of the reduce, so the pipeline is really map, reduce, reduce.',
        'Reduce node: merges the aggregate nodes’ partial results. If three nodes hold local top-3 lists (ad1 12, ad3 5, ad2 3), (ad7 9, ad10 4, ad8 3) and (ad13 8, ad11 4, ad15 3), the global top 3 is ad1, ad7 and ad13.',
        'This is DDIA’s MapReduce shape run continuously: the mapper extracts the key, partitioning by a hash of the key brings every record for one key to one place, and the reducer aggregates per key.',
      ],
      diagram: `                ┌─► Aggregate A (ad_id % 3 = 0) ─┐
clicks ─► Map ──┼─► Aggregate B (ad_id % 3 = 1) ─┼─ local top N ─► Reduce
(clean, route   └─► Aggregate C (ad_id % 3 = 2) ─┘                  │
 by ad_id)               │ count per ad per minute                  │
                         ▼                                          ▼
                MQ 2: (ad_id, click_minute, count)   MQ 2: global top N`,
    },
    {
      name: 'Serving the three queries',
      points: [
        'Clicks per ad: map nodes partition events by ad_id (ad_id % 3), and each aggregate node emits a per-minute count for every ad it owns, such as “ad3 was clicked 4 times in the past minute”.',
        'Top N: each aggregate node keeps a heap of its own top N, and the reduce node merges the 3 × N candidates into the global top N every minute. The merge is exact because each ad lives on exactly one aggregate node, so every global winner appears in some node’s local list.',
        'Filtering: predefine the filter criteria and aggregate on them, for example per (ad_id, click_minute, country). Xu calls this a star schema with the filter fields as dimensions: simple to build, produced by the existing aggregation service, and fast because results are precomputed.',
        'Cost: buckets multiply with each dimension and its number of values, and a filter nobody predefined cannot be answered from the aggregates. DDIA calls such a precomputed grid a data cube and draws the same lesson: keep the raw data for questions the cube cannot answer.',
      ],
    },
    {
      name: 'Deep dive: streaming vs batch, Lambda vs Kappa',
      points: [
        'Three kinds of system (Xu, after DDIA): online services answer requests quickly and are judged on availability and latency; batch jobs take bounded input and are judged on throughput (MapReduce); stream jobs take unbounded input and are judged on throughput and latency (Flink). Batch and stream jobs both output materialized views and aggregated metrics.',
        'Lambda architecture: a batch layer and a streaming layer process the same input, and a serving layer merges their results. The price is two codebases for one computation; DDIA adds that merging the two outputs gets hard beyond simple tumbling-window aggregates (ch. 12).',
        'Kappa architecture: one stream processing engine handles both real-time processing and reprocessing, so there is one codebase. Xu’s design is Kappa: replaying history goes through the same aggregation service.',
        'Recalculation (historical data replay), for example after a bug in the aggregation service: (1) a recalculation service reads raw data in a batch job; (2) it feeds a dedicated aggregation service so live processing is not slowed; (3) results go to the second queue and replace rows in the aggregation database.',
        'Decision: Kappa with a recalculation path from raw data. Cost: the stream engine must window by event time and give exactly-once results, because processing time means nothing during a replay (DDIA), and replaying months of raw data needs spare capacity and hours of run time.',
      ],
    },
    {
      name: 'Deep dive: event time, watermarks and windows',
      points: [
        'Event time is when the click happened; processing time is the clock of the aggregation server that handles it. Queues and network delays can push them far apart: in Xu’s example one click arrives 5 hours late.',
        'Tradeoff (Xu): event time is accurate but trusts client-side timestamps, which may be wrong or set by malicious users; processing time is reliable but files every late click under the wrong minute. Accuracy wins here, so aggregate by event time.',
        'Watermark (Xu’s sense): keep each 1-minute window open 15 s longer (adjustable) so slightly late clicks still count; a longer one catches more but adds latency. Later clicks are counted as dropped (alert if that grows) and fixed by end-of-day reconciliation; DDIA’s alternative is to publish a corrected value for the window.',
        'Windows (DDIA names tumbling, hopping, sliding and session): a 1-minute tumbling window, fixed and non-overlapping, serves per-ad counts. Xu’s “sliding window” for the top N over the last M minutes, recomputed every minute, is what DDIA calls a hopping window (M minutes long, 1-minute hop), built by summing M adjacent 1-minute windows.',
        'Rank on those sums: merging M per-minute top-100 lists would miss an ad that is 101st every minute but 1st overall, so each aggregate node keeps a per-minute count for each of its ads across the last M minutes (our reasoning; Xu’s snapshot stores exactly such per-minute counts).',
        'Decision: event-time 1-minute tumbling windows with a 15 s watermark, hopping windows for the top N, and reconciliation for stragglers. Cost: each result appears at least 15 s after its minute ends, and very late clicks are missing from real-time numbers until reconciliation.',
      ],
      diagram: `minute:        0         1         2         3         4
tumbling 1 m:  [ count  ][ count  ][ count  ][ count  ]
               each window closes 15 s after it ends (watermark)
top N, M = 3:  [ minutes 0–2 ranked         ]
                         [ minutes 1–3 ranked         ]
               one M-minute window per minute (DDIA: hopping)`,
    },
    {
      name: 'Deep dive: exactly-once delivery and deduplication',
      points: [
        'Queues like Kafka offer at-most-once, at-least-once and exactly-once delivery. At-most-once loses billable clicks, and at-least-once duplicates are costly when a few percent can mean millions of dollars, so Xu requires exactly-once. Duplicates come from clients resending (malicious resends go to risk control) and from server outages, the case to solve.',
        'The failure: an aggregator consumes offsets 100–110 from upstream Kafka, sends the aggregated result downstream and gets the ack, then dies before committing offset 110 upstream. Its replacement restarts at 100 and counts those clicks twice.',
        'Recording the offset in HDFS or S3 does not fix it alone: if the offset is saved before the result is sent, a crash between the two loses events 100–110 for good; if it is saved after the downstream ack, a crash just before saving resends them.',
        'Fix (Xu): sending the result, saving the offset and the downstream ack form one distributed transaction, so all or none take effect. With Kafka on both sides, Kafka’s transactions commit the produced counts and the consumed offsets together, and Flink’s end-to-end exactly-once, which Xu cites, drives them with two-phase commit (general practice, not in the books).',
        'DDIA’s complement is idempotence: the database writer upserts each count under (ad_id, click_minute, filter_id), overwriting instead of incrementing, so a replayed write changes nothing. That relies on deterministic processing and replay in the same order, which a partitioned log provides.',
        'Decision: a transactional hand-off from the first queue to the second, plus idempotent upserts into the database. Cost: transaction overhead, results visible only at each commit, and a dependency on the queue’s transaction support.',
      ],
    },
    {
      name: 'Scaling the queue, aggregation service and database',
      points: [
        'The three components are decoupled, so each scales on its own (Xu).',
        'Queue consumers: rebalancing within a consumer group spreads partitions over new members; with 4 partitions, going from 2 consumers to 4 gives each consumer one partition. Rebalancing hundreds of consumers can take minutes, so add them off-peak. Producers need no limit.',
        'Brokers: use ad_id as the hashing key so one ad’s clicks share a partition; pre-allocate enough partitions, because changing the count remaps ad_ids to other partitions; and split topics by geography (topic_north_america, topic_europe, topic_asia) or business type (web vs mobile ads) for more throughput and faster rebalances, at the price of complexity and maintenance.',
        'Aggregation service: add nodes to scale out. To raise one node’s throughput, either give different ad_ids to different threads (simple, no resource provider needed) or run nodes on a resource provider such as Hadoop YARN (multi-processing), which is more common because capacity grows by adding compute.',
        'Database: Cassandra scales horizontally with consistent hashing and virtual nodes. Data spreads evenly with a set replication factor, and a new node takes over virtual nodes automatically, with no manual resharding.',
        'At 10× (100,000 clicks/s average, 500,000/s peak): ingest is still only ~50 MB/s and raw data 1 TB a day, so the first limits are hot ads on single aggregate nodes and consumer rebalance time (our arithmetic).',
      ],
    },
    {
      name: 'Deep dive: hotspots',
      points: [
        'Big advertisers spend millions of dollars, so their ads draw far more clicks. Because events are partitioned by ad_id, the aggregate nodes that own those ads receive far more events than the rest and can overload (Xu).',
        'Xu’s fix, with a capacity of 100 events per node: a node holding 300 events for ad1 applies to the resource manager for extra resources; the manager adds two aggregate nodes; the node splits the events into 3 groups of 100; each group is aggregated, and the results are written back to the original node.',
        'DDIA’s general form for grouping by a hot key runs in two stages: the first sends the hot key’s records to randomly chosen reducers that each output a partial count, and the second adds the partial counts into one value per key. Xu points to Flink’s Global-Local and Split Distinct Aggregation as more refined versions.',
        'Splitting is cheap here because counts are additive: partial counts for one ad and minute simply sum, with no coordination between the splits (our observation).',
        'Decision: split hot ads across extra aggregate nodes and merge their partial counts. Cost: an extra merge hop, a dependency on the resource manager, and a detection rule that must react before the hot node falls behind.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Aggregation happens in memory, so a dead aggregate node loses its counts. Replaying its partitions from Kafka rebuilds them, but replaying from the start of the log is slow (Xu).',
        'Snapshots: periodically save the node’s “system status”, meaning the upstream offset plus window state such as each top ad’s per-minute counts over the last M minutes (Xu’s example: ad1 at 1, 3, 2, 3, 3 = 12), incrementally to snapshot storage.',
        'Failover: a new node loads the latest snapshot and replays from Kafka only the events after the snapshot’s offset. DDIA describes the same pattern as Flink’s periodic checkpoints to durable storage, and warns that a node presumed dead may still be writing, so failover needs fencing.',
        'Writer or database outage: results wait in the second queue and are written when the writer recovers, as long as that happens within Kafka’s retention; Cassandra replicas cover a lost node (general practice, not in the books).',
        'Bad code: a bug that corrupts aggregates is fixed by the recalculation service replaying raw data from the point the bug was introduced (Xu).',
        'Log watcher: it must resume from the last shipped position in each log file, or clicks are lost before they ever reach Kafka (general practice, not in the books).',
      ],
    },
    {
      name: 'Monitoring and reconciliation',
      points: [
        'Latency per stage: stamp events as they pass through each part of the system and expose the differences as latency metrics, so you can see whether the minutes go to the queue, the aggregator or the writer (Xu).',
        'Queue health: Kafka is a distributed commit log, so watch records-lag (how far each consumer group trails the newest offset) rather than queue size; a rising lag means adding aggregation nodes.',
        'Aggregation nodes: CPU, disk and JVM health, plus the number of clicks dropped as later than the watermark, which should stay a tiny fraction (DDIA).',
        'Reconciliation: unlike a bank, there is no third-party record to compare with, so at the end of each day a batch job sorts each partition’s raw clicks by event time, recounts them and compares the result with the real-time aggregates. For stricter accuracy, reconcile over a smaller window, such as an hour.',
        'Expect small differences, because late clicks land differently in the two paths; alert on a mismatch above a threshold rather than on any mismatch (the threshold is our suggestion).',
      ],
      diagram: `Raw data DB ──batch read──► Recalculation service
     │                              │ replay through dedicated
     │                              ▼ aggregation nodes
     │                            MQ 2 ─► Database writer ─► Aggregation DB
     │                                                           │
     └──────► Reconciliation (daily batch, by event time) ◄──────┘
                         │ mismatch above threshold
                         ▼
                       alert`,
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: log watcher → Kafka → a map, aggregate and reduce service → Kafka → database writers; raw and aggregated data both in Cassandra; per-minute counts, the top 100 and predefined filter dimensions; event-time windows with a watermark; an exactly-once hand-off through the second queue; snapshots for failover; recalculation and daily reconciliation from raw data.',
        'Tradeoffs accepted: results trail real time by a minute plus the watermark, filters are limited to predefined dimensions, very late clicks are corrected only by reconciliation, and transactional queues add overhead and operational complexity.',
        'Xu’s alternative design: put a risk-control engine after the queue, store clicks in Hive with an ElasticSearch layer for faster queries, and aggregate in an OLAP database such as ClickHouse or Druid; Uber’s exactly-once ad pipeline (Flink, Kafka, Pinot) is Xu’s reference. In an interview, the reasoning counts for more than knowing these products’ internals.',
        'Next steps: fraud and risk control at ingestion, more filter dimensions as reporting needs grow, and tooling to run and verify recalculations.',
      ],
    },
  ],
  summary:
    'At 1 B clicks a day over 2 M ads, the load is ~10,000 clicks/s (Xu’s 10^5-second day; ~11,600/s with 86,400 s), 50,000/s at a 5× peak, and 100 GB of raw data a day. A log watcher ships clicks into Kafka; an aggregation service built as a MapReduce DAG routes events by ad_id to aggregate nodes that count each ad per minute, and a reduce node merges their local heaps into the top 100. Results pass through a second Kafka queue, so consuming, producing and committing offsets is one atomic transaction, and writers load Cassandra, which keeps raw clicks for recalculation and aggregates, including predefined filter dimensions, for fast queries. Windows use event time with a 15 s watermark: 1-minute tumbling windows for counts and an M-minute window recomputed each minute for the top N. Hot ads are split across extra nodes, snapshots of offsets and window state speed up failover, the same engine replays raw data after a bug (Kappa), and a daily batch job reconciles the totals.',
};

export const practice = {
  prompt:
    'Design an ad click event aggregation system at Facebook or Google scale: 1 billion clicks a day across 2 million ads, growing 30% a year. Advertisers need each ad’s clicks over the last M minutes and the top 100 ads every minute, filterable by IP, user ID and country, with numbers correct enough to bill on and at most a few minutes behind.',
  stages: [
    {
      q: 'What do you clarify before designing, and which requirements drive the design?',
      sample:
        'I would confirm the input (clicks appended to log files on many servers, with ad_id, timestamp, user_id, IP and country), the volume (1 billion clicks a day over 2 million ads, growing 30% a year) and the three queries: one ad’s clicks over the last M minutes, the top 100 ads every minute, and filtering by IP, user ID or country. The counts drive billing and bidding, so correctness comes first: late and duplicate events must be handled and the system must recover from partial failures. A few minutes of end-to-end latency is fine, unlike real-time bidding’s sub-second budget.',
      keywords: [
        ['billing', 'billed', 'bill'],
        ['top 100', 'top n'],
        ['filter', 'filtering'],
        ['duplicate', 'duplicated'],
        ['late', 'delayed'],
        ['few minutes', 'latency'],
      ],
    },
    {
      q: 'Estimate the average and peak click rate and the raw storage per day and per month.',
      sample:
        'One billion users clicking one ad a day is 1 billion events; dividing by 10^5 seconds, Xu’s rounding of a day, gives 10,000 clicks per second, or about 11,600 with 86,400 seconds. With a 5× peak that is 50,000 per second. At 0.1 KB per event, raw data is 100 GB a day and about 3 TB a month before replication, while peak ingest is only about 5 MB/s, so bandwidth is not the hard part.',
      keywords: [
        ['10,000', '10 k', '11,600'],
        ['peak', '50,000'],
        ['100 gb', 'gigabyte'],
        ['3 tb', 'terabyte'],
        ['0.1 kb', 'per event'],
      ],
    },
    {
      q: 'Which APIs do dashboard users call, and what data do you store where?',
      sample:
        'Two GET APIs cover the three queries: /v1/ads/{ad_id}/aggregated_count with from, to and filter returns one ad’s count, and /v1/ads/popular_ads with count, window and filter returns the top N ad IDs, so filtering is just a parameter. I keep both raw clicks and per-minute aggregates keyed by ad_id, click_minute and filter_id: raw data is the backup for debugging and recalculation, aggregates are the small, fast active data. Both go to Cassandra because the load is write-heavy and queried by time range, and old raw data moves to cold storage.',
      keywords: [
        ['aggregated_count', 'count'],
        ['popular_ads', 'top n'],
        ['raw', 'raw data'],
        ['aggregate', 'aggregated'],
        ['cassandra', 'nosql'],
        ['click_minute', 'per minute', 'minute'],
      ],
    },
    {
      q: 'Walk through the high-level design. Why are there two message queues?',
      sample:
        'A log watcher on each server ships clicks into Kafka. In the aggregation service, map nodes route events by ad_id to aggregate nodes that count each ad every minute, and a reduce node merges each node’s local top 100 into the global top 100. Results go to a second Kafka queue, from which a database writer loads the aggregation database, while another writer stores the raw clicks. The second queue exists for exactly-once: consuming clicks, producing counts and committing the input offset can be one atomic transaction inside Kafka, with no distributed transaction that spans the database.',
      keywords: [
        ['log watcher', 'watcher'],
        'kafka',
        ['map', 'mapreduce'],
        ['reduce', 'reducer'],
        ['exactly once', 'exactly-once'],
        ['atomic', 'transaction'],
      ],
    },
    {
      q: 'Which timestamp do you aggregate on, how do you handle late clicks, and which windows serve the two queries?',
      sample:
        'Event time, because it records when the click actually happened, even though it trusts client timestamps; processing time would file every late click under the wrong minute. A watermark keeps each one-minute window open about 15 seconds longer to catch slightly late clicks, trading latency for accuracy, and anything later is counted as dropped and fixed by daily reconciliation. Per-ad counts use one-minute tumbling windows, and the top 100 over the last M minutes is a window recomputed every minute (hopping, in DDIA’s terms) built from per-minute counts.',
      keywords: ['event time', 'processing time', 'watermark', 'tumbling', ['sliding', 'hopping'], ['reconciliation', 'reconcile']],
    },
    {
      q: 'An aggregator crashes mid-minute. How do you avoid losing or double-counting clicks, and how do you know the numbers are right?',
      sample:
        'If it had sent results but not committed its upstream offset, a replacement would replay those events and count them twice, while saving the offset before sending would lose them instead. So sending the result, saving the offset and the acknowledgment happen in one distributed transaction, and the database writer upserts by ad and minute so a replayed write overwrites rather than adds. A new node restores the latest snapshot of offsets and window state and replays only newer events from Kafka. A daily batch job recounts raw clicks by event time and reconciles them with the real-time results.',
      keywords: [
        'offset',
        ['twice', 'duplicate', 'double'],
        ['distributed transaction', 'transaction', 'atomic'],
        ['snapshot', 'checkpoint'],
        ['replay', 'replays'],
        ['reconcile', 'reconciliation'],
      ],
    },
  ],
  summary:
    'I would treat this as a stream pipeline whose output is billed. At 1 B clicks a day that is ~10,000 clicks/s, 50,000/s at peak and 100 GB of raw data a day. A log watcher ships clicks into Kafka; an aggregation service built as a MapReduce DAG routes events by ad_id to aggregate nodes that count each ad per minute, and a reduce node merges local heaps into the top 100. A second Kafka queue makes the hand-off one atomic transaction, and writers load Cassandra with raw clicks and per-minute aggregates, including predefined filters. Windows use event time with a 15 s watermark; hot ads are split across extra nodes; snapshots speed up failover; the same engine replays raw data after a bug; and a daily batch job reconciles the totals.',
};
