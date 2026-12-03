/** Design Distributed Message Queue. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'distributed-message-queue',
  title: 'Design Distributed Message Queue',
  category: 'infrastructure',
  difficulty: 'hard',
  tags: ['queue', 'stream', 'partitioning', 'replication', 'backpressure'],
  concepts: [],
  refs: [
    { text: 'Alex Xu Vol.2: Distributed Message Queue' },
    { text: 'DDIA Ch.11: Stream Processing' },
    { text: 'Acing SDI Ch.4.6: Messaging terminology' },
  ],
  steps: [
    {
      name: 'Problem understanding',
      points: [
        'Design a durable messaging system where producers publish messages and consumers process them asynchronously.',
        'Clarify whether we need queue semantics, pub/sub, replayable streams, ordering, retention, and delivery guarantees.',
      ],
      diagram: `Producer API
   │ publish(topic, key, payload)
   ▼
Broker Cluster ──► Partitions / Logs ──► Consumer Groups`,
    },
    {
      name: 'Requirements',
      points: [
        'Functional: create topics, publish messages, consume messages, acknowledge/commit progress, retry failed processing, optionally replay from offset.',
        'Non-functional: high throughput, durability, horizontal scale, availability, bounded latency, observability for lag and failures.',
      ],
    },
    {
      name: 'Core data model',
      points: [
        'Topic contains partitions.',
        'Each partition is an append-only log of records.',
        'A record has topic, partition, offset, key, payload, timestamp, headers, and optional schema version.',
        'Consumer groups store committed offsets per partition.',
      ],
    },
    {
      name: 'Partitioning and ordering',
      points: [
        'Partition by message key when order matters for an entity.',
        'For example, all events for one order_id go to the same partition.',
        'This preserves per-key ordering while allowing parallelism across partitions.',
      ],
    },
    {
      name: 'Replication and durability',
      points: [
        'Replicate each partition across brokers.',
        'One broker can act as leader for a partition while followers replicate.',
        'A publish is considered committed after enough replicas acknowledge, based on durability vs latency needs.',
      ],
    },
    {
      name: 'Consumer groups',
      points: [
        'Consumers in the same group divide partitions.',
        'Different groups each receive the full stream independently.',
        'More consumers help only up to the number of partitions.',
      ],
    },
    {
      name: 'Retries and DLQ',
      points: [
        'Consumers should process idempotently.',
        'For transient failures, retry with backoff.',
        'For poison messages, move to a DLQ after bounded attempts and alert on DLQ growth.',
      ],
    },
    {
      name: 'Backpressure and overload',
      points: [
        'If consumers fall behind, lag grows.',
        'Add consumers/partitions if possible, throttle producers, shed optional events, or apply quotas.',
        'Track queue depth, oldest message age, and consumer lag.',
      ],
    },
    {
      name: 'Tradeoffs',
      points: [
        'Simple queues are easier but weaker for replay.',
        'Kafka-style logs give replay and throughput but require offset, partition, retention, and operational design.',
        'Stronger durability acknowledgements increase latency.',
      ],
    },
  ],
  summary:
    'I would model a distributed message queue as topics split into replicated append-only partitions. Producers publish by key, brokers persist and replicate records, consumer groups track offsets, and the system handles retries, DLQs, backpressure, and lag monitoring. The key tradeoffs are ordering scope, delivery semantics, durability acknowledgements, and operational complexity.',
};

export const practice = {
  prompt: 'Design a distributed message queue or Kafka-like event streaming system.',
  stages: [
    {
      q: 'What clarifying questions should you ask first?',
      sample:
        'Clarify queue vs pub/sub vs stream, expected throughput, message size, retention, ordering guarantees, delivery semantics, durability, and number of consumer groups.',
      keywords: ['queue', 'pub/sub', 'stream', 'throughput', 'ordering', 'retention', 'delivery'],
    },
    {
      q: 'How would you store and distribute messages?',
      sample:
        'Use topics split into partitions. Each partition is an append-only log replicated across brokers. Producers choose partitions by key when ordering matters.',
      keywords: ['topic', 'partition', 'append-only log', 'replication', 'key'],
    },
    {
      q: 'How do consumers scale?',
      sample:
        'Use consumer groups. Consumers in one group divide partitions, while separate groups independently consume the same stream. Parallelism is capped by partition count.',
      keywords: ['consumer group', 'partition', 'parallelism', 'offset'],
    },
    {
      q: 'What failure handling is required?',
      sample:
        'Use at-least-once delivery, idempotent consumers, retries with backoff, DLQ for poison messages, and monitoring for lag and DLQ growth.',
      keywords: ['at-least-once', 'idempotent', 'backoff', 'DLQ', 'lag'],
    },
  ],
  summary:
    'Clarify queue vs pub/sub vs stream, expected throughput, message size, retention, ordering guarantees, delivery semantics, durability, and number of consumer groups. Use topics split into partitions. Each partition is an append-only log replicated across brokers. Producers choose partitions by key when ordering matters. Use consumer groups. Consumers in one group divide partitions, while separate groups independently consume the same stream. Parallelism is capped by partition count. Use at-least-once delivery, idempotent consumers, retries with backoff, DLQ for poison messages, and monitoring for lag and DLQ growth.',
};
