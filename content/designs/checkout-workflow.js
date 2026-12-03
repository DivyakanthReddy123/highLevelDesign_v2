/** Design Async Order Processing Workflow. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'checkout-workflow',
  title: 'Design Async Order Processing Workflow',
  category: 'money-booking',
  difficulty: 'hard',
  tags: ['outbox', 'idempotency', 'dlq', 'saga', 'retries'],
  concepts: [],
  refs: [
    { text: 'Acing SDI Ch.5: Distributed transactions' },
    { text: 'DDIA Ch.11: Databases and Streams' },
    { text: 'Acing SDI Ch.14: Exactly-once delivery' },
  ],
  steps: [
    {
      name: 'Problem understanding',
      points: [
        'Design an order flow where checkout creates an order, charges payment, reserves inventory, and sends confirmation without blocking the user on every slow downstream task.',
      ],
    },
    {
      name: 'Split synchronous vs asynchronous work',
      points: [
        'The user-facing path should synchronously validate cart, create pending order, and start payment/hold if required.',
        'Non-critical work like email, analytics, recommendations, and invoice generation can be asynchronous.',
      ],
    },
    {
      name: 'Avoid unsafe dual writes',
      points: [
        'When the Order service commits an order, write an outbox event in the same database transaction.',
        'A relay publishes OrderCreated/OrderPaid events to the broker.',
        'This avoids DB success plus event loss.',
      ],
    },
    {
      name: 'Idempotency',
      points: [
        'Use idempotency keys for checkout requests and external provider calls.',
        'Consumers deduplicate by event id or business key so retries do not create duplicate charges, bookings, or notifications.',
      ],
    },
    {
      name: 'Retries and DLQ',
      points: [
        'Retry transient provider or network failures with exponential backoff and jitter.',
        'After bounded attempts, send to DLQ and alert.',
        'Provide safe replay after the issue is fixed.',
      ],
    },
    {
      name: 'State machine',
      points: [
        'Represent order states explicitly: CREATED, PAYMENT_PENDING, PAID, INVENTORY_RESERVED, CONFIRMED, FAILED, CANCELLED.',
        'State transitions make retries, compensation, and debugging much easier.',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Track order state transition failures, event publish lag, consumer lag, DLQ size, payment provider latency, duplicate request count, and reconciliation mismatches.',
      ],
    },
    {
      name: 'Tradeoffs',
      points: [
        'Async workflows improve resilience and latency but create eventual consistency.',
        'For money and inventory, correctness-critical transitions must be strongly protected; notifications and analytics can lag.',
      ],
    },
  ],
  summary:
    'For async order processing, I would keep the critical order/payment state durable and explicit, use an outbox to publish events reliably, process downstream work through idempotent consumers, retry transient failures with backoff, isolate poison messages in DLQs, and monitor lag plus state mismatches.',
};

export const practice = {
  prompt:
    'A service updates its database and must update search, analytics, and email workflows reliably. Design the event propagation path.',
  stages: [
    {
      q: 'What is the dual-write problem?',
      sample:
        'If the service writes to the DB and publishes to a broker separately, it can crash between the two operations, causing missing events or events for uncommitted data.',
      keywords: ['DB', 'broker', 'crash', 'missing events', 'dual-write'],
    },
    {
      q: 'How does the outbox pattern help?',
      sample:
        'Write the business row and outbox event in the same transaction. A relay publishes unsent outbox rows later, giving reliable at-least-once event publication.',
      keywords: ['same transaction', 'outbox event', 'relay', 'at-least-once'],
    },
    {
      q: 'Where does CDC fit?',
      sample: 'CDC reads committed DB changes or outbox rows from the database log and emits them to a stream for downstream consumers.',
      keywords: ['committed', 'database log', 'stream', 'consumers'],
    },
    {
      q: 'What must downstream consumers handle?',
      sample:
        'They must handle duplicates, schema evolution, replay, backfills, out-of-order or delayed events depending on the source and partitioning.',
      keywords: ['duplicates', 'schema evolution', 'replay', 'backfills'],
    },
  ],
  summary:
    'If the service writes to the DB and publishes to a broker separately, it can crash between the two operations, causing missing events or events for uncommitted data. Write the business row and outbox event in the same transaction. A relay publishes unsent outbox rows later, giving reliable at-least-once event publication. CDC reads committed DB changes or outbox rows from the database log and emits them to a stream for downstream consumers. They must handle duplicates, schema evolution, replay, backfills, out-of-order or delayed events depending on the source and partitioning.',
};
