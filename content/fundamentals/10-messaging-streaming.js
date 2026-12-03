/** Module 10 — Messaging & Streaming. Migrated from v1; pending v2 rewrite. */
export default {
  id: 'messaging-streaming',
  title: 'Messaging & Streaming',
  summary: 'Queues, logs and stream processing for decoupled, replayable data flow.',
  cards: [
    {
      id: 'queue',
      title: 'Message Queue',
      difficulty: 'easy',
      meaning: 'Buffers work so producers and consumers do not need to run at the same speed.',
      why: 'Improves resilience and handles spikes.',
      when: 'Slow or retryable background work.',
      example: 'Upload image → enqueue thumbnail generation → worker processes later.',
      types: ['Queue', 'Pub/sub', 'Partitioned log', 'Dead letter queue'],
      tradeoffs: 'Adds eventual consistency and operational complexity.',
      phrase: 'I would put this slow task behind a queue and process it asynchronously.',
      hook: 'Queue = shock absorber.',
      tldr: 'Do slow work later.',
      details: [
        'A queue buffers work so the user-facing request does not wait for slow background tasks. It also smooths spikes.',
        'Good queue examples: sending emails, fanout, video transcoding, thumbnail generation, analytics ingestion, retryable provider calls.',
        'Queues introduce eventual consistency. You need retries, dead letter queues, idempotent workers, and monitoring for queue lag.',
      ],
      quiz: {
        q: 'Best use case for a queue?',
        choices: ['Synchronous password validation only', 'Background thumbnail generation', 'Local variable lookup', 'CSS rendering'],
        answer: 1,
        why: 'Queues decouple slow background work.',
      },
      refs: [{ text: 'DDIA Ch.11: Stream processing' }, { text: 'Acing SDI: Batch/stream ETL and messaging' }],
    },
    {
      id: 'pubsub',
      title: 'Pub/Sub',
      difficulty: 'medium',
      meaning: 'Publishers send events to topics; many subscribers receive them independently.',
      why: 'Lets one event trigger many downstream workflows.',
      when: 'Notifications, analytics, feed updates, search indexing.',
      example: 'UserCreated event consumed by email service, analytics, and recommendation service.',
      types: ['Topic-based', 'Fanout', 'Durable subscriptions'],
      tradeoffs: 'Duplicate delivery, ordering, replay, schema evolution.',
      phrase: 'I would publish an event so downstream services can subscribe without tight coupling.',
      hook: 'Broadcast without coupling.',
      tldr: 'One event, many listeners.',
      details: [
        'Pub/sub is useful when one event should be consumed by multiple independent systems. The producer publishes once; many subscribers react.',
        'Example: an OrderCreated event may trigger email, inventory update, analytics, fraud checks, and shipment workflow.',
        'The tradeoff is debugging and ordering complexity. Event-driven systems decouple services but make flow tracing harder.',
      ],
      quiz: {
        q: 'Why use pub/sub instead of direct service calls?',
        choices: [
          'To tightly couple services',
          'To let multiple consumers react independently',
          'To remove all failures',
          'To avoid data modeling',
        ],
        answer: 1,
        why: 'Pub/sub decouples event producers from consumers.',
      },
      refs: [{ text: 'DDIA Ch.11: Messaging systems' }, { text: 'Acing SDI: Event driven architecture' }],
    },
    {
      id: 'queue-vs-pubsub-vs-stream',
      title: 'Queue vs Pub/Sub vs Stream',
      difficulty: 'medium',
      meaning:
        'A queue gives work to one consumer, pub/sub broadcasts one event to many subscribers, and a stream/log keeps ordered events that consumers can replay.',
      why: 'Interview answers often say “use Kafka” or “use a queue” too quickly. The right primitive depends on whether work is one-to-one, one-to-many, or replayable event history.',
      when: 'Use queues for background jobs, pub/sub for independent reactions to the same event, and streams for ordered durable event processing or replay.',
      example:
        'Image resize jobs fit a queue. OrderCreated triggering email, inventory, and analytics fits pub/sub. Payment events that must be replayed for reconciliation fit a stream.',
      types: ['Work queue', 'Fanout pub/sub', 'Partitioned log / stream', 'Consumer group'],
      tradeoffs:
        'Queues are simple but not ideal for replay. Pub/sub decouples services but makes tracing harder. Streams are powerful but require partitioning, offset, and retention design.',
      phrase:
        'I would choose the messaging primitive based on consumption pattern: one worker, many subscribers, or replayable ordered history.',
      hook: 'Who needs to consume this message?',
      tldr: 'Queue = one worker. Pub/sub = many listeners. Stream = replayable event history.',
      details: [
        'The quickest way to choose is to ask: should exactly one worker handle this work, should many services react, or should consumers be able to replay history?',
        'Do not use a stream just because it sounds advanced. A simple queue is easier for one-off background work.',
        'For interviews, name the failure consequences: duplicate delivery, lost messages, ordering, replay, and consumer lag.',
      ],
      quiz: {
        q: 'Which primitive is best when multiple independent services must react to the same event?',
        choices: ['Simple work queue', 'Pub/sub topic', 'Single SQL index', 'Sticky session'],
        answer: 1,
        why: 'Pub/sub allows multiple subscribers to independently consume the same published event.',
      },
      refs: [
        { text: 'DDIA Ch.11: Stream Processing' },
        { text: 'Acing SDI Ch.4.6: Messaging terminology' },
        { text: 'Alex Xu Vol.2: Distributed Message Queue' },
      ],
    },
    {
      id: 'partitioned-log',
      title: 'Partitioned Log / Kafka Intuition',
      difficulty: 'medium',
      meaning:
        'A partitioned log stores events in append-only partitions. Producers append events, and consumers track offsets as they read.',
      why: 'It gives durable async communication, replay, high throughput, and scalable consumers, which makes it useful for analytics, CDC, audit trails, and event pipelines.',
      when: 'Use it when events must be retained, replayed, processed by multiple consumer groups, or ordered within a key such as user_id or order_id.',
      example:
        'A payment service emits PaymentAuthorized events to a log. Email, fraud, ledger projection, and analytics consumer groups can process the same event independently.',
      types: ['Topic', 'Partition', 'Offset', 'Consumer group', 'Retention'],
      tradeoffs:
        'Ordering is usually only guaranteed within a partition, not globally. Bad partition keys can create hot partitions. Retention and replay are useful but increase storage and operational complexity.',
      phrase: 'I would partition the event log by entity id so related events keep order while still allowing horizontal scale.',
      hook: 'Events stay. Consumers move.',
      tldr: 'A stream is an append-only notebook; consumers remember the page number.',
      details: [
        'Partitioning gives throughput, but the partition key decides ordering. Events with the same key should go to the same partition if order matters.',
        'Retention is a product and operations decision. Keeping events longer enables replay and backfills but costs storage.',
        'Consumer offsets make replay possible. Resetting offsets can rebuild derived views from old events.',
      ],
      quiz: {
        q: 'What does a consumer offset represent?',
        choices: [
          'The current database schema version',
          'The consumer’s position in a partition',
          'The number of servers in a shard',
          'The cache TTL',
        ],
        answer: 1,
        why: 'Consumers track offsets to know which log records they have processed.',
      },
      refs: [
        { text: 'DDIA Ch.11: Partitioned Logs' },
        { text: 'Acing SDI Ch.4.6: Kafka vs RabbitMQ' },
        { text: 'Alex Xu Vol.2: Distributed Message Queue' },
      ],
    },
    {
      id: 'consumer-groups',
      title: 'Consumer Groups',
      difficulty: 'medium',
      meaning:
        'A consumer group is a set of workers that share the work of reading a topic; each partition is usually processed by one consumer within the group at a time.',
      why: 'It lets you scale processing horizontally while avoiding duplicate processing of the same partition inside the same group.',
      when: 'Use it when one logical service needs multiple workers to process a high-volume stream.',
      example:
        'A notification-sender consumer group may have 20 workers reading from a NotificationRequested topic. More partitions allow more parallelism.',
      types: ['One group for one logical service', 'Multiple groups for independent services', 'Partition assignment', 'Rebalancing'],
      tradeoffs:
        'More consumers than partitions does not increase parallelism. Rebalances can pause processing. Slow consumers create lag.',
      phrase: 'I would scale consumers by adding workers, but make sure the topic has enough partitions and monitor consumer lag.',
      hook: 'Partitions cap parallelism.',
      tldr: 'Workers in one team split partitions.',
      details: [
        'A consumer group gives one logical service more workers. A second independent service should use a separate group so it receives the same events too.',
        'The number of partitions should be chosen with expected parallelism in mind. You cannot usefully run 100 active consumers in one group over 10 partitions.',
        'Monitor lag per partition, not just average lag, because one hot partition can hide behind a healthy-looking group average.',
      ],
      quiz: {
        q: 'If a topic has 4 partitions, how many consumers in one group can actively process in parallel at most?',
        choices: ['1', '4', '40', 'Unlimited'],
        answer: 1,
        why: 'Within one group, partitions are the unit of parallelism.',
      },
      refs: [{ text: 'DDIA Ch.11: Transmitting Event Streams' }, { text: 'Acing SDI Ch.4.6: Messaging terminology' }],
    },
    {
      id: 'delivery-semantics',
      title: 'At-most-once, At-least-once, Exactly-once Myth',
      difficulty: 'hard',
      meaning:
        'At-most-once may lose messages, at-least-once may duplicate messages, and practical exactly-once usually means carefully coordinated processing with idempotent effects, not magic.',
      why: 'Interviewers care whether you understand that networks and crashes create uncertainty around whether a message was processed.',
      when: 'Discuss this whenever async workflows update important state or call external providers.',
      example:
        'If a worker charges a card then crashes before acknowledging the message, the system may retry. Without idempotency, the card could be charged twice.',
      types: ['At-most-once', 'At-least-once', 'Effectively-once', 'Transactional outbox', 'Idempotent side effects'],
      tradeoffs:
        'At-most-once avoids duplicates but can lose work. At-least-once preserves work but needs deduplication. Effectively-once designs are more complex and slower.',
      phrase:
        'I would design for at-least-once delivery and make side effects idempotent; exactly-once is not something I would assume across distributed services.',
      hook: 'No magic exactly-once button.',
      tldr: 'You usually choose between possible loss and possible duplicate, then design around it.',
      details: [
        'At-most-once is acceptable for low-value analytics samples but dangerous for payments, bookings, and notification workflows that users rely on.',
        'At-least-once is the common default for durable messaging. It shifts responsibility to consumers to be idempotent.',
        'Exactly-once inside one framework may not mean exactly-once across a database, broker, and third-party API. Be precise.',
      ],
      quiz: {
        q: 'Which delivery model usually requires idempotent consumers?',
        choices: ['At-least-once', 'At-most-once', 'No delivery', 'DNS routing'],
        answer: 0,
        why: 'At-least-once delivery can redeliver a message, so consumers must tolerate duplicates.',
      },
      refs: [{ text: 'Acing SDI Ch.14: Exactly-once delivery' }, { text: 'DDIA Ch.11: Fault Tolerance' }],
    },
    {
      id: 'transactional-outbox',
      title: 'Transactional Outbox Pattern',
      difficulty: 'hard',
      meaning:
        'The transactional outbox pattern writes business data and an event record to the same database transaction; a relay later publishes the event to a queue or stream.',
      why: 'It solves the dual-write problem where a service updates the database but crashes before publishing the event, or publishes the event but fails the database write.',
      when: 'Use it when a database update must reliably trigger async work such as email, projection updates, inventory workflows, or analytics events.',
      example:
        'Order service creates an order row and an OrderCreated outbox row in one transaction. A relay publishes the outbox event to Kafka and marks it sent.',
      types: ['Outbox table', 'Relay/publisher', 'At-least-once publish', 'Consumer idempotency', 'Inbox pattern'],
      tradeoffs: 'Adds relay complexity and eventual consistency. The relay may publish duplicates, so consumers still need idempotency.',
      phrase:
        'To avoid unsafe dual writes, I would commit the state change and outbox event together, then publish from the outbox asynchronously.',
      hook: 'Database first, event reliably later.',
      tldr: 'Write the event in the same transaction as the data.',
      details: [
        'The outbox pattern usually gives at-least-once event publication. Consumers must still handle duplicate events.',
        'Outbox relay can poll the table or tail database logs. Polling is simpler; log tailing can be lower latency and higher scale.',
        'Outbox is especially useful when the service owns a database and must notify other services about committed state changes.',
      ],
      quiz: {
        q: 'What problem does the outbox pattern mainly solve?',
        choices: ['Unsafe dual writes between DB and message broker', 'Slow CSS rendering', 'DNS lookup latency', 'Cache eviction only'],
        answer: 0,
        why: 'It prevents losing or falsely publishing events when DB writes and broker publishes cannot be one atomic operation.',
      },
      refs: [{ text: 'DDIA Ch.11: Databases and Streams' }, { text: 'Acing SDI Ch.5: Distributed transactions' }],
    },
    {
      id: 'change-data-capture',
      title: 'Change Data Capture',
      difficulty: 'hard',
      meaning: 'Change Data Capture reads database changes and turns them into an event stream that other systems can consume.',
      why: 'It keeps search indexes, caches, analytics, audit systems, and materialized views in sync with the source database without every write path calling every downstream system.',
      when: 'Use it when many derived systems need to react to database changes and you want a reliable, decoupled propagation mechanism.',
      example:
        'A product database changes price. CDC emits ProductUpdated, and search index, cache invalidator, recommendation, and analytics consumers update independently.',
      types: ['Log-based CDC', 'Trigger-based CDC', 'Snapshot + stream', 'Debezium-style connectors', 'Rebuildable projections'],
      tradeoffs:
        'CDC adds eventual consistency and operational complexity. Schema changes, ordering, backfills, and replay must be planned.',
      phrase:
        'I would treat the database as the source of truth and use CDC to update derived views like search indexes and analytics asynchronously.',
      hook: 'The DB writes the story; CDC narrates it to others.',
      tldr: 'Database changes become events.',
      details: [
        'CDC is a bridge between databases and streams. It lets downstream systems subscribe to committed changes without coupling every write API to every consumer.',
        'Backfills need planning: often you take an initial snapshot, then apply changes from the log after the snapshot point.',
        'Schema evolution is a real operational risk. Consumers must tolerate new fields, missing fields, or versioned event formats.',
      ],
      quiz: {
        q: 'What is a strong use case for CDC?',
        choices: [
          'Keeping a search index updated from database changes',
          'Replacing all application APIs',
          'Avoiding backups forever',
          'Making all reads strongly consistent globally',
        ],
        answer: 0,
        why: 'CDC is commonly used to propagate source DB changes into derived systems like search indexes or analytics.',
      },
      refs: [{ text: 'DDIA Ch.11: Change Data Capture' }, { text: 'Acing SDI Ch.5.3: Change Data Capture' }],
    },
    {
      id: 'batch-vs-stream-processing',
      title: 'Batch vs Stream Processing',
      difficulty: 'medium',
      meaning: 'Batch processing handles bounded chunks of accumulated data. Stream processing handles events continuously as they arrive.',
      why: 'Many systems need both real-time freshness and accurate historical recomputation. Knowing when to use each is a core HLD tradeoff.',
      when: 'Use stream processing for near-real-time alerts, counters, notifications, and fraud signals. Use batch for backfills, large reports, reconciliation, and accurate recomputation.',
      example:
        'A dashboard uses streaming aggregation for the last 5 minutes and batch jobs overnight to correct late events and produce billing-grade totals.',
      types: ['Batch jobs', 'Micro-batch', 'Stream processing', 'Lambda architecture', 'Kappa architecture'],
      tradeoffs: 'Streams are fresh but harder with late/out-of-order events. Batch is simpler and accurate but delayed.',
      phrase:
        'I would use streaming for freshness and batch recomputation for correctness, especially if late events or billing accuracy matter.',
      hook: 'Fast answer now, correct answer later.',
      tldr: 'Streams are now; batch is later and complete.',
      details: [],
      quiz: {
        q: 'Why might a system use both batch and stream processing?',
        choices: [
          'Fresh realtime views plus accurate recomputation',
          'To avoid all queues',
          'To remove all databases',
          'To make CDN dynamic',
        ],
        answer: 0,
        why: 'Streaming provides low latency, while batch can recompute complete historical results.',
      },
      refs: [
        { text: 'DDIA Ch.10: Batch Processing' },
        { text: 'DDIA Ch.11: Stream Processing' },
        { text: 'Acing SDI Ch.17: Lambda/Kappa' },
      ],
    },
    {
      id: 'late-events-watermarks',
      title: 'Late Events and Watermarks',
      difficulty: 'hard',
      meaning:
        'Late events arrive after their event-time window appears complete. A watermark estimates how far event time has progressed so stream processors can close windows.',
      why: 'Real-world events are delayed by mobile offline periods, retries, network issues, and queue lag. Ignoring late events creates incorrect aggregates.',
      when: 'Use event-time windows, watermarks, and late-event handling for analytics, fraud, monitoring, ad clicks, metrics, and IoT systems.',
      example:
        'A click that happened at 10:01 arrives at 10:08. A 5-minute watermark delay decides whether it updates the 10:00-10:05 window or goes to a correction path.',
      types: ['Event time', 'Processing time', 'Watermark', 'Allowed lateness', 'Correction event', 'Backfill'],
      tradeoffs:
        'Long lateness windows improve correctness but delay results and increase state size. Short windows are fresher but may miss late data.',
      phrase:
        'I would aggregate by event time, use watermarks with allowed lateness, and send very late events to a correction or batch reconciliation path.',
      hook: 'Watermark = “we think time has moved on.”',
      tldr: 'Events can arrive late; decide how late is too late.',
      details: [],
      quiz: {
        q: 'What is the main tradeoff of a longer allowed-lateness window?',
        choices: [
          'More accurate but slower and more stateful',
          'Less storage and instant finality',
          'No need for deduplication',
          'No late events exist',
        ],
        answer: 0,
        why: 'Waiting longer catches more late events but delays final results and keeps more state.',
      },
      refs: [{ text: 'DDIA Ch.11: Reasoning About Time' }, { text: 'DDIA Ch.11: Fault Tolerance' }],
    },
  ],
};
