/** Design Ad Click Aggregation. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'ad-click-aggregation',
  title: 'Design Ad Click Aggregation',
  category: 'data-analytics',
  difficulty: 'hard',
  tags: ['streaming', 'aggregation', 'deduplication', 'analytics', 'lambda'],
  concepts: [],
  refs: [
    { text: 'Alex Xu Vol.2: Ad Click Event Aggregation' },
    { text: 'DDIA Ch.10: Batch Processing' },
    { text: 'DDIA Ch.11: Stream Processing' },
  ],
  steps: [
    {
      name: 'Problem understanding',
      points: [
        'Design a system that ingests ad click events and produces near-real-time and historical aggregates such as clicks per ad/campaign/region/time window.',
      ],
    },
    {
      name: 'Functional requirements',
      points: [
        'Ingest click events, validate events, deduplicate, aggregate by dimensions and time windows, support dashboard queries, and export reports.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Very high write throughput, acceptable aggregation delay, durable raw events, approximate or exact dedup depending on requirements, and cost-efficient storage.',
      ],
    },
    {
      name: 'Event schema',
      points: [
        'ClickEvent(event_id, ad_id, campaign_id, user_id or anonymous_id, timestamp, region, device, cost metadata).',
        'Keep event_id for deduplication.',
      ],
    },
    {
      name: 'Architecture',
      points: [
        'Collectors receive events and append to a durable partitioned log.',
        'Stream processors aggregate recent windows into a serving store.',
        'Raw events land in object storage for batch recomputation and audit.',
      ],
    },
    {
      name: 'Deduplication',
      points: [
        'Use event_id with a short TTL dedup store for near-real-time processing.',
        'For batch correctness, deduplicate from raw events during offline jobs.',
      ],
    },
    {
      name: 'Partitioning',
      points: [
        'Partition the log by ad_id or campaign_id for local aggregation, but watch for hot campaigns.',
        'Hot keys may need salting and hierarchical aggregation.',
      ],
    },
    {
      name: 'Serving queries',
      points: [
        'Store aggregates by campaign_id, dimension set, and time bucket.',
        'Dashboards query precomputed aggregates instead of scanning raw events.',
      ],
    },
    {
      name: 'Reliability',
      points: [
        'At-least-once ingestion plus idempotent aggregation.',
        'Monitor consumer lag, dropped events, late events, duplicate rate, and aggregation delay.',
      ],
    },
    {
      name: 'Tradeoffs',
      points: [
        'Real-time aggregates are fast but may be approximate or late.',
        'Batch recomputation is slower but more accurate and useful for billing/audit.',
      ],
    },
    {
      name: '60-second summary',
      points: [
        'I would ingest click events into a durable partitioned log, process them with stream workers for near-real-time aggregates, write raw events to object storage, and use batch jobs for accurate recomputation.',
        'I would handle dedup with event IDs, manage hot campaigns with salting/hierarchical aggregation, and monitor lag and correctness.',
      ],
    },
  ],
  summary:
    'Ad click aggregation is a stream-plus-batch analytics system. The key points are durable raw events, windowed aggregation, deduplication, hot keys, and recomputation.',
};

export const practice = {
  prompt: 'Design an ad click aggregation system for dashboards and reporting.',
  stages: [
    {
      q: 'What requirements should you clarify?',
      sample:
        'Clarify event volume, dimensions, aggregation delay, dedup accuracy, billing correctness, retention, dashboard queries, and late event handling.',
      keywords: ['event volume', 'dimensions', 'delay', 'dedup', 'late events'],
    },
    {
      q: 'What architecture would you use?',
      sample:
        'Collectors ingest events into a durable partitioned log. Stream processors compute near-real-time aggregates into a serving store, while raw events go to object storage for batch recomputation.',
      keywords: ['collectors', 'partitioned log', 'stream processors', 'serving store', 'object storage'],
    },
    {
      q: 'How do you handle duplicates and hot keys?',
      sample:
        'Use event_id dedup with TTL for streaming, dedup raw events in batch, salt hot campaign keys, and use hierarchical aggregation.',
      keywords: ['event_id', 'TTL', 'batch', 'salt', 'hierarchical'],
    },
    {
      q: 'What would you monitor?',
      sample:
        'Monitor ingestion QPS, consumer lag, dropped events, duplicate rate, late events, aggregate freshness, query latency, and storage cost.',
      keywords: ['QPS', 'consumer lag', 'dropped events', 'duplicate rate', 'freshness'],
    },
  ],
  summary:
    'Clarify event volume, dimensions, aggregation delay, dedup accuracy, billing correctness, retention, dashboard queries, and late event handling. Collectors ingest events into a durable partitioned log. Stream processors compute near-real-time aggregates into a serving store, while raw events go to object storage for batch recomputation. Use event_id dedup with TTL for streaming, dedup raw events in batch, salt hot campaign keys, and use hierarchical aggregation. Monitor ingestion QPS, consumer lag, dropped events, duplicate rate, late events, aggregate freshness, query latency, and storage cost.',
};
