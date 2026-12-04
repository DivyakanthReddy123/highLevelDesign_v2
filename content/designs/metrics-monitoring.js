/** Design a metrics monitoring and alerting system (Xu Vol. 2 ch. 5, Acing 2.5). */
export const guided = {
  id: 'metrics-monitoring',
  title: 'Design a Metrics Monitoring and Alerting System',
  category: 'infrastructure',
  difficulty: 'hard',
  tags: ['time-series database', 'pull vs push', 'Kafka', 'downsampling', 'alert manager', 'golden signals'],
  concepts: [
    'back-of-envelope',
    'monitoring-alerting',
    'observability',
    'service-discovery',
    'consistent-hashing',
    'partitioned-log',
    'stream-windows-watermarks',
    'sql-vs-nosql',
    'caching-layers',
    'delivery-semantics',
    'health-checks',
  ],
  refs: [
    { src: 'xu2', ch: 5 },
    { src: 'acing', ch: 2, sec: '2.5' },
    { src: 'ddia', ch: 11, sec: 'Reasoning About Time' },
    { src: 'acing', ch: 9, sec: '9.1' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'Who it is for (Xu): an in-house system for a large company, not a SaaS product like Datadog or Splunk.',
        'What it collects: operational metrics, both low-level (CPU load, memory usage, disk space) and high-level (requests per second of a service, running servers in a web pool, messages waiting in a queue). Business metrics are out of scope.',
        'Scale (Xu): 100 M daily active users served by 1,000 server pools × 100 machines × 100 metrics per machine ≈ 10 M metrics, that is, 10 M distinct time series.',
        'Retention: 1 year. Keep raw data for 7 days, 1-minute rollups for 30 days and 1-hour rollups for the full year.',
        'Alerts reach people by email, phone (text message), PagerDuty and webhooks (HTTP endpoints).',
        'Out of scope: log monitoring, which the ELK stack covers, and distributed tracing of requests across services.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Scalability: absorb growing metric and alert volume by adding machines (Xu).',
        'Low latency for dashboard and alert queries: a new point should be queryable within about a minute and dashboard queries should answer in under a second at p99 (targets are assumptions; Xu asks only for low latency).',
        'Reliability: never miss a critical alert. Losing an occasional counter or CPU sample is acceptable, so collection can fire and forget, but alerts are delivered at least once (Xu).',
        'Flexibility: the pipeline must take in new technologies as they appear (Xu).',
        'Independence: the monitoring system must not share infrastructure with the systems it watches, or the outage that should raise an alert also silences it (Acing ch. 9).',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Write rate: Xu’s 10 M series, sampled at the 10-second resolution of his downsampling example, give 10 M ÷ 10 s = 1 M points/s, about 86 B points a day. (Xu’s text says 10 M metrics are written per day; 10 M is the series count, and the write rate depends on the interval.)',
        'Raw tier: at ~16 B per point uncompressed (8 B timestamp + 8 B value; assumption), 7 days hold 86.4 B × 7 × 16 B ≈ 9.7 TB.',
        'Rollup tiers: 1-minute data for 30 days is 10 M × 1,440 × 30 × 16 B ≈ 6.9 TB; 1-hour data for a year is 10 M × 8,760 × 16 B ≈ 1.4 TB. The total, ~18 TB before compression and replication, compares with ~500 TB for a year of raw data: downsampling saves ~28×.',
        'Ingest bandwidth: a line-protocol record such as “CPU.load host=webserver01,region=us-west 1613707265 50” is ~55 B, so 1 M points/s ≈ 55 MB/s ≈ 0.45 Gbps; one day of it in Kafka is ~4.8 TB per copy.',
        'Collection: 100,000 machines (1,000 pools × 100) scraped every 10 s is 10,000 scrapes/s; at ~1,000 targets per collector (assumption), about 100 collectors.',
        'Database: Xu’s InfluxDB sizing table puts a node with 8+ cores and 32+ GB of RAM at over 250 K writes/s and over 1 M unique series, so 1 M points/s and 10 M series need about 4 such nodes by write rate and up to 10 by series count, before replication.',
      ],
    },
    {
      name: 'API',
      points: [
        'Pull endpoint on every target: GET /metrics returns the service’s current values as text lines; a client library added to the service exposes it (Xu).',
        'Push ingestion from agents: POST /v1/write with a batch of line-protocol records → 204. An error response tells the agent to keep the batch in a small local buffer and resend later (Xu).',
        'Query: GET /v1/query?expr=avg(cpu.load{region="us-west"})&start=…&end=…&step=60s → [{ labels, points: [[timestamp, value], …] }]. The language filters by labels and aggregates over time windows; Prometheus has PromQL and InfluxDB has Flux because SQL is awkward for time series (Xu, Acing 2.5).',
        'Alert rules as YAML files in version control, for example Xu’s instance_down rule: expression up == 0, duration for: 5m, label severity: page. The alert manager loads them into a cache.',
        'Alerts and receivers: GET /v1/alerts?state=firing lists active alerts; receivers per team map to email, text message, PagerDuty or a webhook URL; silencing and other alert-management operations are limited to authorized people (Xu).',
      ],
    },
    {
      name: 'Data model',
      points: [
        'A time series is a metric name (string) plus a set of labels (key:value pairs) and an array of <value, timestamp> pairs; the name and labels together identify the series (Xu, after Prometheus).',
        'Example (Xu): metric_name cpu.load, labels host:i631 and env:prod, timestamp 1613707265, value 0.29.',
        'Line protocol, a common input format (Xu cites Prometheus and OpenTSDB): one point per line, such as “CPU.load host=webserver01,region=us-west 1613707265 50”. Averaging the last field over matching lines answers “average CPU load in us-west over the last 10 minutes”.',
        'Labels must have low cardinality, a small set of possible values each (InfluxDB’s guidance, via Xu), because every distinct label combination is a new series: a user-ID label would turn 10 M series into billions (our example).',
        'Indexes: the time-series database indexes labels, so a query such as “errors for service pool s1, method GET, all machines, t4 to t7” finds its series first and then reads their points by time (Xu fig. 5.4).',
        'Other stores: rollup series (1-minute and 1-hour) sit beside raw data in the time-series database, alert state (inactive, pending, firing, resolved) sits in a key-value store such as Cassandra, and alert rules sit in config files (Xu).',
      ],
    },
    {
      name: 'Storage choice: why a time-series database',
      points: [
        'Access pattern (Xu): constant heavy writes, about 1 M points/s around the clock, and spiky reads, since dashboards and alerts send bursts of queries over many series and time ranges.',
        'Relational database such as MySQL: possible in theory, but a moving average over a rolling window needs convoluted SQL, every label needs its own index, and a general-purpose relational database copes poorly with constant heavy writes even after expert tuning (Xu).',
        'General NoSQL store such as Cassandra or Bigtable: it can hold time series, but only with a schema designed by someone who knows the store’s internals deeply, an effort that is hard to justify when industrial-scale time-series databases are readily available (Xu).',
        'Time-series databases (InfluxDB, Prometheus, OpenTSDB, Twitter’s MetricsDB, Amazon Timestream) store the same data on far fewer servers, offer query languages built for time series and handle retention and aggregation themselves. InfluxDB and Prometheus keep recent data in memory and the rest on disk; OpenTSDB runs on Hadoop and HBase, which adds operational weight.',
        'Throughput (Xu fig. 5.5): InfluxDB on 8+ cores and 32+ GB of RAM handles over 250,000 writes/s.',
        'Decision: buy a time-series database such as InfluxDB or Prometheus rather than build storage. Cost: a specialized storage engine and query language that most engineers must learn, and high-cardinality labels can still overload it.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Five parts (Xu): data collection from many sources, data transmission into the system, data storage, alerting (detect anomalies, notify channels) and visualization (graphs and charts, where engineers spot patterns fastest).',
        'Metrics sources (application servers, SQL databases, message queues, caches) are scraped by, or push through agents to, a cluster of metrics collectors.',
        'Collectors write to Kafka; consumers, stream processors such as Storm, Flink or Spark, read from Kafka, optionally aggregate, and write to the time-series database.',
        'A query service, a thin wrapper over the database with a cache, answers both the visualization system and the alerting system.',
        'The alerting system evaluates rules through the query service and notifies email, text message, PagerDuty and HTTPS endpoints. Acing’s three instruments of monitoring map onto this: metrics in the database, dashboards in visualization, alerts in the alerting system.',
      ],
      diagram: `Metrics sources ─pull/push─► Metrics collectors ─► Kafka ─► Consumers
(servers, DBs, queues,       (autoscaled cluster)   by      (Flink,
 caches; agents push)                               metric   Spark)
                                                             │ write
                                                             ▼
Visualization ─query─► Query service ◄──read─────────── Time-series DB
(Grafana)              │      ▲                         (label indexes)
                     Cache    │ rule queries on a schedule
                              │
                       Alerting system ─► email · text · PagerDuty
                                          · HTTPS webhooks`,
    },
    {
      name: 'Deep dive: pull vs push collection',
      points: [
        'Pull (Prometheus): collectors fetch /metrics from each target on a schedule. Service discovery (etcd or ZooKeeper) supplies the targets and, per target, the interval, timeout and retry settings, and notifies collectors of changes (or collectors poll it), instead of a hand-kept file of IPs that misses new servers (Xu).',
        'Many pull collectors: to stop two collectors from scraping one server and writing duplicate data, put collectors and servers on a consistent-hash ring so each server has exactly one owner; in Xu’s example, collector 2 owns servers 1 and 5.',
        'Push (CloudWatch, Graphite): an agent on each server gathers metrics from local services, may aggregate simple counters, and pushes them periodically to collectors behind a load balancer in a cluster that autoscales on CPU. A rejected push is buffered on local disk and resent, but an autoscaled server that is rotated out loses its buffer (Xu).',
        'Where pull wins (Xu’s comparison): easy debugging, since /metrics can be read from a laptop at any time; health checks, since a target that stops answering is down; and data authenticity, since only configured targets are scraped.',
        'Where push wins: short-lived batch jobs that end before a scrape (pull fixes this with a push gateway, which holds what such jobs push until it is scraped; how it works is general practice, not in the books); firewalls and complex multi-data-center networks, because anything can reach a load-balanced endpoint; and latency, since pushes typically use UDP and pulls TCP, though TCP setup is small next to the payload.',
        'Decision: support both, as a large company must; serverless functions cannot even host an agent. Pull with service discovery and consistent hashing for long-lived services, push through agents for short-lived jobs and hard-to-reach networks. Cost: two ingestion paths to operate, and push endpoints need a whitelist or authentication, because any client can push.',
      ],
    },
    {
      name: 'Deep dive: transmission through Kafka and where to aggregate',
      points: [
        'Without a queue, collectors write straight into the database, so a database outage or slowdown loses data (Xu). Kafka between them is a reliable, scalable buffer: it decouples collection from processing and retains data while the database is unavailable.',
        'Scaling through Kafka (Xu): size the partition count to throughput, partition by metric name so consumers can aggregate per metric, partition further by labels, and categorize metrics so important ones are processed first.',
        'Alternative: no queue. Facebook’s Gorilla, an in-memory time-series database that stays writable through partial network failures, is arguably as reliable as a design with Kafka, and running Kafka at production scale is real work (Xu).',
        'Where to aggregate (Xu): in the agent, only simple logic such as summing a counter per minute; in the ingestion pipeline (Flink), writes shrink to computed results, but late points are hard and raw precision and flexibility are lost; at query time, nothing is lost, but queries scan raw data and run slower.',
        'Late points (DDIA): a stream aggregator never knows when a window is complete, so it either drops stragglers and counts the drops as a metric, alerting if they grow, or publishes a corrected value for the window.',
        'Decision: Kafka partitioned by metric name, counters pre-aggregated in agents, raw points stored as they arrive, and aggregation at query time plus scheduled rollups for the 1-minute and 1-hour tiers. Cost: Kafka is one more distributed system to operate, and its buffer adds seconds before a point is queryable.',
      ],
    },
    {
      name: 'Deep dive: storage layer and downsampling',
      points: [
        'Recent data dominates: Facebook found that at least 85% of queries to its operational data store were for data from the past 26 hours (Xu), so a database that keeps recent data in memory answers most queries cheaply.',
        'Encoding: neighboring timestamps differ by small amounts, so store one base value and then deltas: 1610087371, 10, 10, 9, 11. A delta of 10 fits in 4 bits instead of a 32-bit timestamp. Xu’s figure is titled double-delta but shows plain deltas; delta-of-delta encoding would store 10, 0, −1, 2, near zero for regular intervals.',
        'Downsampling: rules per metric turn old high-resolution data into low-resolution data, here raw for 7 days, 1-minute for 30 days and 1-hour for a year. In Xu’s example, six 10-second CPU samples (10, 16, 20, 30, 20, 30) roll up into two 30-second averages, 46 ÷ 3 ≈ 15.3 and 80 ÷ 3 ≈ 26.7; the book’s table prints 19 and 25, which are not the averages of its own samples.',
        'Cold storage: rarely used data moves to much cheaper storage (Xu); Acing adds compressing it, or using cheap media such as tape or optical disks.',
        'Effect at our scale: the three tiers hold ~18 TB instead of ~500 TB of raw data for the year, before compression shrinks them further.',
        'Decision: a database with built-in compression, automated downsampling jobs for the three tiers, and cold storage for rollups older than 30 days (the cutoff is an assumption). Cost: averages hide peaks, so a 1-hour average cannot show a 30-second spike; keep min and max beside each average (general practice, not in the books).',
      ],
    },
    {
      name: 'Deep dive: query service, cache and visualization',
      points: [
        'Query service (Xu): a cluster of query servers between the database and its clients, the visualization and alerting systems. Decoupling them lets either side be replaced without changing the other.',
        'Cache layer: cache servers keep query results, cutting database load and speeding up the repeated queries that dashboards and alert rules send (Xu).',
        'The case against both (Xu): most industrial visualization and alerting systems have plugins for the popular time-series databases, and a well-chosen database already caches, so this tier may be unnecessary.',
        'Query language: an exponential moving average takes nested window functions and subqueries in SQL but one short pipeline in Flux (range, filter, exponentialMovingAverage), which is why Prometheus and InfluxDB have their own languages (Xu).',
        'Visualization: dashboards show metrics and alerts over many time scales. A good one is hard to build, so buy it; Grafana integrates with the popular time-series databases (Xu).',
        'Decision: a thin query service with a result cache and Grafana on top. Cost: cached results for windows ending “now” go stale within seconds, so they need very short TTLs (general practice), and the tier must earn its place against the database’s own API.',
      ],
    },
    {
      name: 'Deep dive: the alerting pipeline',
      points: [
        'Rules (Xu): alert rules are YAML config files on disk and are loaded into cache servers. Xu’s instance_down rule fires when up == 0 holds for 5 minutes, with severity page.',
        'Alert manager: fetches rules from the cache and calls the query service at each rule’s interval; a value that crosses its threshold creates an alert event. It filters, merges and dedupes, so three “disk_usage > 90%” events from instance 1 within a short time become one alert; it restricts alert-management operations to authorized people; and it retries until each notification is sent at least once (Xu).',
        'Alert store and delivery: a key-value database such as Cassandra keeps every alert’s state (inactive, pending, firing, resolved), so restarts lose nothing. Eligible alerts go to Kafka, and alert consumers pull them and send them to email, text message, PagerDuty or HTTP endpoints (Xu).',
        'What to alert on (Acing 2.5): the four golden signals. Latency, a p99 over a sliding window above the SLA; traffic, requests per second above the load-tested limit; errors, 4xx and 5xx responses; saturation, CPU, memory or I/O past target, or storage that will run out within hours or days.',
        'Urgency (Acing 2.5): high-urgency alerts page the on-call engineer and link to a runbook of causes and fixes; low-urgency ones wait until higher-priority work is done. Runbook steps that are just copy-paste commands should be automated.',
        'Decision: buy an off-the-shelf alerting system if possible, since most integrate with time-series databases, email and PagerDuty, but be ready to justify the choice (Xu). If built: YAML rules, dedupe in the alert manager, state in Cassandra, Kafka to consumers. Cost: at-least-once delivery can send duplicate pages, and every rule is steady query load: 100 K rules a minute ≈ 1.7 K queries/s (assumption).',
      ],
      diagram: `Rule config files ─1─► Cache ─2─► Alert manager ─3 query─► Query service
(YAML)                            │ filter, merge, dedupe, retry
                                  ├─4─► Alert store (Cassandra)
                                  │     inactive, pending, firing, resolved
                                  └─5─► Kafka ─6 pull─► Alert consumers
                                                          │ 7 send
                                                          ▼
                                        email · text · PagerDuty · webhooks`,
    },
    {
      name: 'Scaling and bottlenecks',
      points: [
        'Collectors: pull collectors scale by joining the consistent-hash ring, which moves only about 1/n of the targets; push collectors scale behind the load balancer on CPU (Xu).',
        'Kafka: add partitions as throughput grows; one very hot metric name concentrates load on one partition, so split it further by labels (Xu).',
        'Database: series cardinality, not point rate, usually binds first (10 M series against ~1 M per node). At 10× (100 M series, 10 M points/s), shard by series across many nodes and reject or flag labels with too many values at ingestion (general practice, not in the books).',
        'Queries: alert evaluation is steady load and dashboards are bursty; keep recent data in memory, since most queries cover the last 26 hours, cache results, and serve long ranges from rollups.',
        'Storage at 10×: ~180 TB across the retention tiers, so move rollups older than 30 days to cold storage.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Database down or slow: points wait in Kafka and consumers catch up when it returns, so nothing is lost (Xu). Size Kafka retention to the longest outage you plan for; one day at 55 MB/s is ~4.8 TB per copy.',
        'Collector failure: with pull, the consistent-hash ring hands the failed collector’s targets to the next collector; with push, the load balancer routes around it and agents resend from their local buffers.',
        'Target failure: with pull, a failed scrape is itself the signal, so up == 0 for 5 minutes fires instance_down. With push, silence could be the server or the network (Xu’s health-check row), so also alert on series that stop arriving (general practice, not in the books).',
        'Alert manager failure: alert state lives in the alert store, so a restarted manager resumes without dropping or re-firing alerts, and Kafka holds eligible alerts until consumers deliver them.',
        'Channel failure, for example PagerDuty or email unreachable: consumers retry with backoff and send high-urgency alerts through a second channel (general practice, not in the books).',
        'The monitoring system’s own outage: Acing’s answer is a small external watchdog on independent infrastructure that expects regular heartbeats from the alerting pipeline; when one is missed, it checks the service directly and, if that also fails, alerts its few users by phone, text or email.',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Ingestion lag: time from scrape to queryable point, and Kafka consumer lag; alert past about a minute, because alerts on stale data are useless.',
        'Collection health: share of failed scrapes per collector, pushes rejected, and series count per metric, which exposes a label-cardinality explosion early.',
        'Dropped data: late points dropped by the stream aggregator; DDIA recommends counting them and alerting when the share grows.',
        'Alert pipeline: rule-evaluation time and missed evaluations, notifications per channel and their failures, and end-to-end time from threshold crossing to page.',
        'Query and storage: query service p99 and cache hit ratio, database disk usage, and the success of downsampling jobs.',
        'Practice (Acing 2.5): every paging alert links to a runbook, and every outage ends with a blameless postmortem whose fixes are automated where possible.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: pull and push collection; Kafka between collectors and storage, partitioned by metric name; a bought time-series database with label indexes, compression, three retention tiers and cold storage; a thin query service with a cache; an alert manager with YAML rules, dedupe and at-least-once delivery; Grafana for dashboards.',
        'Tradeoffs accepted: occasional lost data points, old data whose averages hide spikes, Kafka as one more system to run, and bought tools that limit customization.',
        'Xu’s summary of the key techniques: pull vs push collection, Kafka to scale the pipeline, choosing the right time-series database, downsampling to cut data size, and build vs buy for alerting and visualization.',
        'Next steps: anomaly detection on critical metrics, which Acing notes is costly to build and run; logs and traces as separate pipelines; and alerts tied directly to SLAs (Acing 2.5).',
      ],
    },
  ],
  summary:
    'An internal monitoring system for 1,000 pools × 100 machines × 100 metrics tracks about 10 M time series; sampled every 10 seconds that is ~1 M points/s, and the retention tiers (raw for 7 days, 1-minute rollups for 30 days, 1-hour rollups for a year) hold ~18 TB instead of ~500 TB of raw data. Collectors pull from /metrics endpoints found through service discovery, split across collectors with consistent hashing, while agents push for short-lived jobs. Points flow through Kafka, partitioned by metric name, into a time-series database such as InfluxDB or Prometheus, because the load is constant heavy writes with spiky reads and labels must be indexed. Delta encoding, downsampling and cold storage keep it small, and most queries hit the last 26 hours. A query service with a cache serves Grafana and an alert manager that evaluates YAML rules, dedupes and merges alerts, keeps state in Cassandra and delivers through Kafka to email, text, PagerDuty and webhooks at least once. Alert on the golden signals, and watch the monitor from independent infrastructure.',
};

export const practice = {
  prompt:
    'Design a metrics monitoring and alerting system for a large company’s internal infrastructure: 1,000 server pools of 100 machines with 100 metrics each (about 10 million time series), one year of retention with downsampling, and alerts by email, text message, PagerDuty and webhooks.',
  stages: [
    {
      q: 'What do you clarify first, and what is out of scope?',
      sample:
        'Who it is for (internal, for a large company), which metrics (operational ones such as CPU load, memory, disk and requests per second, not business metrics), and the scale: 1,000 pools × 100 machines × 100 metrics, about 10 million series. Retention is one year, with raw data for 7 days, 1-minute rollups for 30 days and 1-hour rollups after that, and alerts go to email, phone, PagerDuty and webhooks. Logs and distributed tracing are out of scope.',
      keywords: [
        ['internal', 'in-house'],
        ['operational', 'cpu'],
        ['10 million', 'series'],
        ['one year', 'retention', '1 year'],
        ['rollups', 'downsampling', 'resolution'],
        ['logs', 'tracing'],
      ],
    },
    {
      q: 'Estimate the write rate and the storage for 10 million series sampled every 10 seconds with the three retention tiers.',
      sample:
        '10 million series every 10 seconds is 1 million points per second, about 86 billion a day. At 16 bytes per point, 7 days of raw data is about 9.7 TB, 30 days of 1-minute rollups about 6.9 TB and a year of 1-hour rollups about 1.4 TB, roughly 18 TB in total before compression. Keeping raw data for the whole year would take about 500 TB, so downsampling saves about 28 times.',
      keywords: [
        ['1 million', 'per second'],
        ['16 bytes', 'bytes'],
        ['18 tb', 'tb'],
        ['500 tb', 'raw'],
        ['downsampling', 'rollups'],
      ],
    },
    {
      q: 'What does the data model look like, and why use a time-series database instead of MySQL or a general NoSQL store?',
      sample:
        'A time series is a metric name plus a set of key:value labels, holding value and timestamp pairs, for example cpu.load with host i631 and env prod; agents send points in the line protocol. The load is constant heavy writes with spiky reads, which a relational database handles poorly: rolling-window queries need convoluted SQL and every label needs an index. A NoSQL store needs deep schema expertise, while a time-series database such as InfluxDB or Prometheus indexes labels, compresses data and handles over 250,000 writes per second per node.',
      keywords: [
        ['metric name', 'name'],
        ['labels', 'tags'],
        ['timestamp', 'value'],
        ['heavy writes', 'write-heavy', 'constant'],
        ['time-series database', 'influxdb', 'prometheus'],
        ['sql', 'relational'],
      ],
    },
    {
      q: 'Walk through the architecture from a metric source to a page on someone’s phone.',
      sample:
        'Collectors scrape metrics sources found through service discovery, or agents push to them, and collectors write the points to Kafka. Consumers such as Flink read Kafka and write to the time-series database. The alert manager loads rules from config files, queries the query service on schedule, dedupes and merges alerts, records their state in an alert store and puts eligible alerts on Kafka, where alert consumers send them to PagerDuty, email, text or webhooks. Grafana dashboards read through the same query service and its cache.',
      keywords: [
        ['collectors', 'collector'],
        'kafka',
        ['time-series database', 'tsdb'],
        ['query service', 'query'],
        ['alert manager', 'dedupe'],
        ['pagerduty', 'email', 'channel'],
      ],
    },
    {
      q: 'Pull or push: how do you collect metrics from 100,000 machines, and how do you stop collectors from duplicating work?',
      sample:
        'With pull, collectors get the target list, interval and timeouts from service discovery such as etcd or ZooKeeper and scrape each target’s /metrics endpoint; so that two collectors never scrape the same server, targets and collectors sit on a consistent hash ring and each server has one owner. With push, an agent on each server aggregates simple counters and pushes to collectors behind a load balancer in an autoscaling group, buffering locally when a push is rejected. Pull wins on debugging, health checks and authenticity; push wins for short-lived jobs and complex networks, so a large company supports both.',
      keywords: [
        ['pull', 'scrape'],
        ['service discovery', 'etcd', 'zookeeper'],
        ['consistent hashing', 'consistent hash', 'hash ring'],
        ['push', 'agent'],
        ['load balancer', 'autoscaling'],
        ['short-lived', 'both'],
      ],
    },
    {
      q: 'How do you keep alerts reliable when the database, a collector or a notification channel fails, and what do you give up for the storage savings?',
      sample:
        'Kafka sits between collectors and the time-series database, so points wait in Kafka while the database is down and consumers catch up later. Alert states live in a key-value store such as Cassandra, and the alert manager retries until each notification is sent at least once, with dedupe so one incident does not page ten times; a failed channel is retried or replaced by a second one. Downsampling to 1-minute and 1-hour averages saves most of the storage, but averages hide short spikes in old data. The monitoring system must also run apart from the systems it watches, or one outage silences both.',
      keywords: [
        ['kafka', 'buffer'],
        ['alert store', 'cassandra', 'state'],
        ['at least once', 'retry', 'retries'],
        ['dedupe', 'merge'],
        ['downsampling', 'averages'],
        ['independent', 'apart', 'separate'],
      ],
    },
  ],
  summary:
    'I would treat it as a write-heavy time-series pipeline. 10 M series every 10 seconds is ~1 M points/s, and raw data for 7 days, 1-minute rollups for 30 days and 1-hour rollups for a year hold ~18 TB instead of ~500 TB. Collectors pull from /metrics endpoints found through service discovery and split by consistent hashing, while agents push for short-lived jobs. Kafka, partitioned by metric name, buffers points so a database outage loses nothing, and consumers write to a time-series database such as InfluxDB, which indexes labels and compresses with delta encoding; most queries hit the last 26 hours. A query service with a cache serves Grafana and the alert manager, which runs YAML rules, dedupes alerts, keeps state in Cassandra and delivers through Kafka to email, text, PagerDuty and webhooks at least once. I would alert on the golden signals and watch the monitor from independent infrastructure.',
};
