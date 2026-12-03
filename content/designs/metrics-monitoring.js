/** Design Metrics Monitoring System. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'metrics-monitoring',
  title: 'Design Metrics Monitoring System',
  category: 'infrastructure',
  difficulty: 'hard',
  tags: ['metrics', 'monitoring', 'time-series', 'alerting', 'observability'],
  concepts: [],
  refs: [
    { text: 'Alex Xu Vol.2: Metrics Monitoring and Alerting System' },
    { text: 'Acing SDI Ch.2.5: Logging, monitoring, and alerting' },
    { text: 'DDIA Ch.11: Stream Processing' },
  ],
  steps: [
    {
      name: 'Problem understanding',
      points: [
        'Design a system that collects metrics from services and hosts, stores time-series data, supports dashboards, and triggers alerts.',
        'Clarify whether logs/traces are in scope; keep this focused on metrics.',
      ],
    },
    {
      name: 'Functional requirements',
      points: [
        'Ingest metric points, support counters/gauges/histograms, query by metric name and labels, render dashboards, define alert rules, notify users, and retain data at different resolutions.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'High write throughput, low-latency recent queries, durable storage, controlled cardinality, backpressure during spikes, reliable alerting, and cost-efficient long-term retention.',
      ],
    },
    {
      name: 'API design',
      points: [
        'POST /metrics for agents or remote write.',
        'GET /query?metric=&labels=&range= for dashboards.',
        'POST /alerts to create rules.',
        'Alert notifications can go through a notification service.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'Metric sample: metric_name, labels map, timestamp, value, type.',
        'Store recent raw samples in a time-series store and downsampled aggregates for long windows.',
      ],
    },
    {
      name: 'High-level architecture',
      points: [
        'Agents scrape or push metrics to ingestion load balancers.',
        'Ingestion validates and batches samples into a durable queue/log.',
        'Consumers write to time-series storage.',
        'Query service reads storage for dashboards.',
        'Alert evaluator continuously checks rules and sends notifications.',
      ],
    },
    {
      name: 'Partitioning and storage',
      points: [
        'Partition by metric name hash plus time bucket.',
        'Keep recent data hot and compact older data through rollups such as 1 min, 5 min, and 1 hour aggregates.',
      ],
    },
    {
      name: 'Bottlenecks',
      points: [
        'High-cardinality labels can explode storage and query cost.',
        'Ingestion spikes can overload writers.',
        'Dashboard queries over long ranges can become expensive.',
      ],
    },
    {
      name: 'Reliability',
      points: [
        'Use buffering, retries, DLQ for bad samples, replication for storage, and alert deduplication.',
        'Alerting should fail closed enough that critical alerts are not silently lost.',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Monitor ingestion lag, dropped samples, query latency, alert evaluation delay, notification failures, and storage compaction lag.',
      ],
    },
    {
      name: 'Tradeoffs',
      points: [
        'Pull scraping is operationally controlled but harder across networks.',
        'Push is flexible but can overload ingestion.',
        'Raw retention is precise but expensive; downsampling is cheaper but loses detail.',
      ],
    },
    {
      name: '60-second summary',
      points: [
        'I would build agents to collect metrics, send them through an ingestion tier into a durable queue, write to partitioned time-series storage, expose a query service for dashboards, and run alert evaluators over recent windows.',
        'I would control label cardinality, downsample old data, and monitor ingestion lag, dropped samples, and alert delivery.',
      ],
    },
  ],
  summary:
    'Metrics systems are write-heavy time-series pipelines. The key interview points are cardinality control, time partitioning, downsampling, alert reliability, and ingestion backpressure.',
};

export const practice = {
  prompt: 'Design a metrics monitoring and alerting system for services and infrastructure.',
  stages: [
    {
      q: 'What requirements would you clarify first?',
      sample:
        'Clarify metric types, ingestion volume, scrape vs push, retention, query latency, alerting delay, dashboard needs, and whether logs/traces are in scope.',
      keywords: ['metric types', 'ingestion', 'retention', 'query latency', 'alerting'],
    },
    {
      q: 'What high-level architecture would you propose?',
      sample:
        'Agents collect metrics, ingestion service validates and batches them, durable queue/log buffers writes, workers store samples in time-series storage, query service powers dashboards, and alert evaluator sends notifications.',
      keywords: ['agents', 'ingestion', 'queue', 'time-series', 'alert evaluator'],
    },
    {
      q: 'How do you control cost and scale?',
      sample:
        'Control label cardinality, partition by metric and time, downsample old data, cache common dashboard queries, and use retention tiers.',
      keywords: ['cardinality', 'partition', 'downsample', 'cache', 'retention'],
    },
    {
      q: 'What failure modes do you handle?',
      sample:
        'Handle ingestion spikes with backpressure, dropped/bad samples with DLQ, storage failures with replication, alert duplication with dedup, and delayed evaluation with lag monitoring.',
      keywords: ['backpressure', 'DLQ', 'replication', 'dedup', 'lag'],
    },
  ],
  summary:
    'Clarify metric types, ingestion volume, scrape vs push, retention, query latency, alerting delay, dashboard needs, and whether logs/traces are in scope. Agents collect metrics, ingestion service validates and batches them, durable queue/log buffers writes, workers store samples in time-series storage, query service powers dashboards, and alert evaluator sends notifications. Control label cardinality, partition by metric and time, downsample old data, cache common dashboard queries, and use retention tiers. Handle ingestion spikes with backpressure, dropped/bad samples with DLQ, storage failures with replication, alert duplication with dedup, and delayed evaluation with lag monitoring.',
};
