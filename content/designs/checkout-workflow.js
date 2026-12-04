/** Design an order checkout workflow across services (Acing ch. 5, Xu Vol. 2 ch. 11, DDIA ch. 9, 11 and 12). */
export const guided = {
  id: 'checkout-workflow',
  title: 'Design an Order Checkout Workflow',
  category: 'money-booking',
  difficulty: 'hard',
  tags: ['saga', 'orchestration', 'change data capture', 'idempotent consumers', 'compensation'],
  concepts: [
    'saga-pattern',
    'two-phase-commit',
    'transactional-outbox',
    'change-data-capture',
    'event-sourcing-cqrs',
    'idempotency',
    'idempotent-consumers',
    'delivery-semantics',
    'partial-failures-timeouts',
    'reconciliation-auditing',
  ],
  refs: [
    { src: 'acing', ch: 5, sec: '5.6' },
    { src: 'ddia', ch: 9, sec: 'Distributed Transactions in Practice' },
    { src: 'ddia', ch: 12, sec: 'The End-to-End Argument for Databases' },
    { src: 'xu2', ch: 11 },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'The problem: checkout turns a cart into an order, and to do that it must reserve the items in an inventory service, charge the customer through a payment service and confirm the order in an order service. Each service owns its database, so no single local transaction covers all three.',
        'Two rules from Acing’s tour-package saga: never charge before availability is confirmed, or money is collected for an order that cannot be fulfilled; and if the charge fails, undo everything done so far in reverse order.',
        'Outcomes: every order ends confirmed, or canceled with its stock released and any charge refunded. The customer can see the status and is notified, and shipping, notifications and analytics react to the confirmed order.',
        'Scale (our assumption): 1 M orders a day, the volume Xu uses for the payment system, with flash sales at 10× the average.',
        'Out of scope: the payment internals (PSP integration, ledger, reconciliation with the PSP), which the payment-system design covers, plus the cart, pricing, search and the warehouse. This design is about coordinating services.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Correctness: never charge for stock that was not reserved, never charge twice, never confirm without payment, and never leave an order stuck between states. DDIA calls this integrity, and it matters more than timeliness, which can slip by seconds.',
        'Availability: checkout keeps accepting orders when a downstream service is slow. With direct calls, one slow or unavailable service makes the whole chain unavailable, holds a thread in every caller and turns a traffic spike into 504 timeouts (Acing 5.1).',
        'Latency: the customer waits only for validation and for the order to be accepted; confirmation follows asynchronously within seconds, as in Acing’s event-driven architecture, which returns success once the event is published.',
        'Fault tolerance: any message can be lost, delayed, reordered or delivered twice, and any service can crash mid-step; the workflow must still reach a terminal state (DDIA).',
        'Auditability: every step and every compensating transaction is logged, whether a person or a program ran it (Acing 5.5).',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Orders: 1 M a day ÷ 86,400 s ≈ 12 orders/s on average; a flash sale at an assumed 10× gives ~120 orders/s.',
        'Messages per order with orchestration: a command and a reply for each of reserve, charge and commit, plus OrderConfirmed, ~7 messages, so ~85/s on average and ~850/s at peak. Choreography needs about half, since Acing notes that orchestration doubles the events.',
        'Storage (assumption: ~1 KB per order, ~300 bytes per saga-log entry, 8 entries per order): 1 M × (1 KB + 2.4 KB) ≈ 3.4 GB a day, ~1.2 TB a year of orders and saga logs.',
        'Hot rows: a flash sale for one item sends every reservation, up to ~120/s, to that item’s stock row. Contention on that row limits the design long before total throughput does.',
        'Stuck sagas: if 0.1% of orders (assumption) time out somewhere, ~1,000 orders a day need completing or compensating, too many to fix by hand alone.',
      ],
    },
    {
      name: 'API',
      points: [
        'POST /v1/orders { cartId, items[{ sku, qty }], shippingAddress, paymentMethodToken } with an Idempotency-Key header, the cart’s ID at checkout, as Xu suggests for payments. It validates synchronously, as Acing suggests, so bad requests fail fast, and returns 202 Accepted { orderId, status: PENDING }.',
        'GET /v1/orders/{orderId} → { status, items, total, reason } for the client to poll, plus a push notification when the order is confirmed or canceled.',
        'POST /v1/orders/{orderId}/cancel: before the charge it stops the saga and releases the stock; after confirmation it starts a refund (our design).',
        'Commands on Kafka (our naming): ReserveStock, CommitStock and ReleaseStock to the inventory service; ChargePayment and RefundPayment to the payment service. Replies: StockReserved or StockRejected; PaymentSucceeded, PaymentFailed or PaymentPending.',
        'Every message carries the orderId as the saga ID and its own messageId for deduplication; the charge also carries a paymentOrderId derived from the orderId, which the payment service hands the PSP as its idempotency key (Xu).',
        'Events for everyone else: OrderConfirmed and OrderCanceled, consumed by shipping, notifications and analytics. They announce what already happened instead of requesting work, the core of event-driven architecture (Acing 5.1).',
      ],
    },
    {
      name: 'Data model',
      points: [
        'orders (order_id PK, idempotency_key UNIQUE, customer_id, items, total, status, step_deadline, updated_at) in the order service’s relational database. The unique key turns a resubmitted checkout into a lookup of the first order, Xu’s idempotency mechanism.',
        'Order states (ours): PENDING → STOCK_RESERVED → PAYMENT_PENDING → CONFIRMED on the happy path; STOCK_REJECTED → CANCELED, or PAYMENT_FAILED → RELEASING → CANCELED, when a step fails. Only CONFIRMED and CANCELED are terminal, and each transition is a conditional update from the expected state.',
        'saga_log (order_id, seq, step, outcome, at): an append-only history of every step and compensation, which Acing requires for compensating transactions and which doubles as the audit trail.',
        'Inventory: stock (sku PK, on_hand, reserved), guarded by reserved + qty ≤ on_hand, and reservation ((order_id, sku) PK, qty, status RESERVED, COMMITTED or RELEASED, expires_at). Acing’s services hold such rows in an AWAITING_PAYMENT state until the payment is confirmed.',
        'Messaging tables in every service: outbox (event_id PK, aggregate_id, type, payload), written in the same local transaction as the state change, and processed_message ((consumer, message_id) PK) for deduplication (general practice; the books do not name these tables).',
        'Payment keeps its own payment_order table, keyed by the paymentOrderId that checkout derives from the orderId (see the payment-system design).',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Order service: owns orders, accepts checkouts and runs the saga as its orchestrator, a finite-state machine that reacts to replies and issues the next command (Acing).',
        'Inventory service: reserves, commits and releases stock per order. Payment service: charges and refunds through the PSP, with its own retry queue and dead-letter queue for the charge (Xu).',
        'Kafka carries commands and replies, as in Acing’s sagas, and the final OrderConfirmed or OrderCanceled events. Kafka keeps messages after they are read, so shipping, notifications and analytics each consume them independently (Xu’s multiple-receiver model).',
        'Each service publishes by committing its state change and an outbox row in one local transaction; a change-data-capture connector tails the database log and produces the rows to Kafka (Acing’s transaction log tailing).',
        'A transaction supervisor runs periodically, finds orders stuck past a deadline and completes or compensates them (Acing 5.5).',
      ],
      diagram: `Client ─POST /v1/orders (Idempotency-Key)─► Order service = orchestrator
                                              │ order + outbox row in one
                                              │ local transaction
                                              ▼
                                   Orders DB ─CDC─► Kafka
                                                      │ commands
               ┌──────────────────────────────────────┤
               ▼                                      ▼
   Inventory service ─► Inventory DB      Payment service ─► PSP
   reserve, commit, release               charge, refund
               │ replies (via outbox + CDC)           │ replies
               └───────────► Kafka ◄──────────────────┘
                               │ order-replies topic
                               ▼
             Order service: next step, or compensate in reverse
                               │ OrderConfirmed / OrderCanceled
                               ▼
             shipping, notifications, analytics (each consumes)

Transaction supervisor (periodic): stuck orders → complete or compensate`,
    },
    {
      name: 'Why not one distributed transaction',
      points: [
        'Two-phase commit would make the order, stock and payment writes atomic: a coordinator asks every participant to prepare, writes its decision to its log, then tells all of them to commit or abort (DDIA).',
        'A participant that voted yes can no longer abort on its own. If the coordinator crashes, the transaction sits in doubt and keeps its row locks, here the stock row of a hot item, until the coordinator recovers, and orphaned in-doubt transactions need an administrator (DDIA).',
        'It amplifies failures: every participant must answer before anything commits, so one unavailable service stops checkout, and DDIA cites MySQL distributed transactions running over 10× slower than single-node ones.',
        'It rarely fits services (Acing appendix D): the coordinator must keep a transaction log, which stateless HTTP services do not; every team must implement and coordinate XA; and Kafka, RabbitMQ, Cassandra and MongoDB do not support it. The PSP behind the payment service would never join our transaction (our point).',
        'Acing’s other transaction types (quorum writes, Paxos and EPaxos, Raft, Zab) are consensus algorithms that keep the nodes of one distributed database in agreement; they work inside a database, not across checkout services.',
        'Decision: no 2PC; a saga of local transactions, each service committing on its own, with compensations for failure (Acing; Xu weighs the same pair). Cost: no isolation between sagas, so other buyers see stock held by an order that may yet be canceled (ours), and the application now owns failure recovery.',
      ],
    },
    {
      name: 'Deep dive: getting events out of each service',
      points: [
        'Dual writes break (DDIA): if the order service writes its database and then publishes to Kafka, a crash between the two loses the event, and the reverse order announces an order that never committed. Two concurrent writers can also land in different orders in the two systems and stay inconsistent with no error at all.',
        'Event sourcing (Acing 5.2): an append-only event log is the source of truth and every database is a projection of it. It gives a full audit trail, replay for debugging and new handlers without touching old data, at the cost of event stores, replay, versioning and schema evolution, more storage, and replays that slow as the log grows.',
        'Change data capture (Acing 5.3): the service writes its database as usual, and a transaction log miner such as Debezium tails the database log and produces each committed change to the broker. It is consistent and has lower latency than event sourcing, but miners can emit duplicates, so consumers must be idempotent.',
        'Acing’s comparison: event sourcing records events as the source of truth, at the level of specific business actions; CDC synchronizes downstream services from a database that remains the source of truth, at the level of row changes. They combine well: events inside a service, CDC between services.',
        'Outbox (general practice, not named in the books): insert a business event row into an outbox table in the same local transaction as the state change, and point CDC at that table only, so other services see OrderPlaced rather than raw row changes. DDIA notes that parsing a replication log brings its own challenges, such as schema changes.',
        'Decision: CDC on an outbox table in every service. Cost: one more pipeline to run, a replication-lag-like delay between commit and event, and duplicate events that every consumer must absorb.',
      ],
    },
    {
      name: 'Deep dive: the checkout saga',
      points: [
        'A saga is a long-lived transaction written as a sequence of local transactions: either all complete, or compensating transactions roll back the ones already done (Acing). Acing’s tour package (airline ticket, hotel room, payment) maps onto checkout as stock, payment and confirmation.',
        'Step order: reserve first, charge second. Acing’s payment service waits until every reservation is confirmed, so it never collects money for an order that cannot be fulfilled.',
        'Compensable steps: create the order (undo: cancel it) and reserve stock (undo: release it), held in Acing’s AWAITING_PAYMENT state. DDIA describes the same split as a tentative reservation followed by a separate confirmation event.',
        'Pivot: the charge, the last step that can fail for a business reason (a declined card); once it succeeds the saga only moves forward. Acing’s choreography example makes the payment the pivot, while its orchestration example puts the pivot at the first confirmation after payment; in both, every step after the pivot must be retriable.',
        'Retriable steps: commit the reservation, confirm the order and emit OrderConfirmed. None can fail for a business reason, because the stock is already reserved, so each is retried until it succeeds (Acing).',
        'Decision: reserve, charge as the pivot, then commit and confirm, with compensations in reverse order. Cost: reserved stock is unavailable to other buyers until the saga ends, and the only compensation after the pivot is a refund, which costs fees and confuses customers, so only bugs and outages should fail after the charge.',
      ],
      diagram: `1 create order     compensable   undo: cancel the order
2 reserve stock    compensable   undo: release the reservation
3 charge payment   pivot         after this, the saga only moves forward
4 commit stock     retriable     retry until it succeeds
5 confirm order    retriable     emit OrderConfirmed
charge declined at 3 → release stock (2) → cancel order (1)`,
    },
    {
      name: 'Deep dive: choreography or orchestration',
      points: [
        'Choreography (Acing): the order service publishes OrderPlaced and the services react to each other’s events. Independent steps run in parallel, fewer messages flow, latency is lower, and only Kafka must be highly available.',
        'Its costs (Acing): learning the steps means reading every service’s code; a service that waits for several events, like the payment service waiting for every reservation, must record which ones arrived; topics and services must never be many-to-many; cycles appear; and with many services the web of topics becomes error-prone and hard to maintain.',
        'Orchestration (Acing): the orchestrator sends a command for each step and consumes each reply, so its code lists the whole sequence, each service listens to one topic, and compensations start from one place. The orchestrator is a finite-state machine with no business logic except compensation.',
        'Its costs (Acing): every step passes through the orchestrator, doubling the events, so it is chattier, uses more resources and has higher latency, and the orchestrator and Kafka must both be highly available.',
        'Checkout fits orchestration (our reasoning): its steps are strictly ordered, stock before charge; support and timeouts need to see each order’s state in one place; and its ~85 messages per second, about twice choreography’s, are trivial.',
        'Decision: an orchestrator inside the order service, with the saga state in the orders table. Cost: more latency than parallel choreography and an orchestrator that must be replicated; reactions to OrderConfirmed stay choreographed, because they are independent of each other.',
      ],
    },
    {
      name: 'Deep dive: duplicate events and idempotency',
      points: [
        'Duplicates are normal: a broker redelivers a message whose acknowledgment was lost even though it was processed (DDIA), CDC miners can emit duplicates (Acing), and the orchestrator resends a command after a timeout.',
        'Exactly-once means effectively-once (DDIA): a step may run twice, but the final effect must be as if no fault had occurred. Xu builds it from at-least-once retries plus an at-most-once idempotency check.',
        'End to end (DDIA): the cart ID enters at the client as the Idempotency-Key and the orderId travels to every step, so each effect is checked against an ID created where the request began. Deduplication in TCP or the broker cannot catch a checkout the customer resubmits.',
        'Idempotent consumers: record the message ID in processed_message in the same transaction as the effect, so a redelivery commits nothing, and key the effects themselves: a reservation’s primary key is (order_id, sku), and the charge reuses the paymentOrderId as the PSP’s idempotency key (Xu). DDIA’s variant stores a message’s log offset with the value it wrote, so a replay can tell the update was already applied.',
        'The payment step keeps Xu’s machinery: retryable failures go to a retry queue with exponential backoff, repeated failures to a dead-letter queue, and a timed-out charge is only ever retried with the same key, never as a new payment.',
        'Decision: idempotency keys at the edge, saga and message IDs inside, deduplication in each consumer’s own transaction. Cost: a dedupe table per consumer to store and expire, and ordering holds only within one order’s partition, because redelivery can reorder messages between consumers (DDIA).',
      ],
    },
    {
      name: 'Deep dive: timeouts, stuck sagas and the transaction supervisor',
      points: [
        'Every non-terminal state has a deadline (ours): the stock reply within seconds, the charge within its payment window. A missed deadline makes the orchestrator resend the step with the same keys, or compensate if the step comes before the pivot.',
        'A timeout is not a failure: the reply may be late rather than lost (DDIA ch. 8), so compensation must handle a step that succeeds afterward. A reservation that lands after its order was canceled is released when it arrives.',
        'Slow payments: 3D Secure or a manual risk review can keep a charge pending for hours (Xu). The order stays PAYMENT_PENDING, the reservation’s expires_at is extended to the payment’s own expiry, and the PSP’s webhook or our polling settles it.',
        'Transaction supervisor (Acing 5.5): a periodic batch job or serverless function that finds orders whose steps did not all complete, compares the order, inventory and payment records, and completes or compensates each one.',
        'Acing’s cautions: build the supervisor first as an interface where people review inconsistencies and run compensations by hand, automate a compensation only after extensive testing, make sure no other mechanism compensates the same order, and log every compensation, manual or automatic.',
        'Decision: deadline-driven retries in the orchestrator plus a supervisor that starts manual and automates the common cases, which at ~1,000 stuck orders a day it must. Cost: the orchestrator and the supervisor can race on one order, so both act only through the order’s conditional state transitions, which let exactly one of them win.',
      ],
    },
    {
      name: 'Scaling and bottlenecks',
      points: [
        'The services are stateless and the saga state lives in the orders table, so any orchestrator instance can advance any order. Partition the Kafka topics by orderId, since a log keeps order only within a partition (DDIA).',
        'Hot item in a flash sale: every reservation updates one stock row. A conditional update (reserved + qty ≤ on_hand in the WHERE clause) lets the database serialize the decrements, as the hotel design does for the last room.',
        'Beyond one row’s write rate (DDIA ch. 12): route every reservation for an item to one log partition, whose single consumer decides in order which ones fit; capacity then grows with partitions.',
        'Loosen the constraint where the business allows (DDIA ch. 12): accept the order and fix an oversell later with an apology, a delay or a discount, a compensation the business needs anyway when stock is damaged in the warehouse.',
        'At 10× (10 M orders a day, ~1,200 orders/s at sale peaks): ~8,000 messages/s, the outbox CDC pipelines and the hot stock rows give out first; the orchestrators scale by adding instances.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Stock rejected: cancel the order; nothing was charged, which is the point of reserving first (Acing’s rule).',
        'Payment declined: release the reservation, then cancel the order, in reverse order (Acing), and tell the customer why.',
        'Payment outcome unknown: keep the order PAYMENT_PENDING and ask the payment service by paymentOrderId. Never compensate on a guess, because a charge that later succeeds against a canceled order must then be refunded (our handling, with Xu’s idempotency).',
        'Orchestrator crash: the state is in the orders table, so another instance resumes from the last committed state, and any command it resends is absorbed by idempotent consumers.',
        'Kafka or CDC down: services keep committing locally and outbox rows wait, so the saga pauses rather than diverges and resumes in order when the pipeline returns.',
        'A retriable step keeps failing after the pivot, usually a bug: retry with backoff, then park the message in a dead-letter queue and alert. A confirmed charge is never compensated automatically because of a software fault.',
      ],
    },
    {
      name: 'Observability and reconciliation',
      points: [
        'Stuck sagas: orders per non-terminal state and the age of the oldest, with an alert when any order passes its deadline plus a margin; Xu runs the same kind of job for in-flight payment orders.',
        'Saga outcomes: completion and compensation rates per step, compensations per hour (a rise means a downstream regression), and the supervisor’s actions, manual and automatic.',
        'Pipeline health: outbox rows not yet published, CDC lag, consumer lag per topic, dead-letter arrivals and duplicates caught by deduplication.',
        'Reconciliation (Xu; Acing’s logging and periodic auditing): a daily job joins orders, reservations and payments and flags contradictions, such as CONFIRMED without a successful charge, a charge without a CONFIRMED order, or stock committed for a CANCELED order. Each count must be zero.',
        'Tracing: the orderId doubles as the trace ID across services, so support can answer “where is my order?” from one view of its saga log (our addition).',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: no 2PC; an orchestrated saga in the order service (reserve stock, charge as the pivot, commit and confirm) with compensations in reverse order; events published through outbox tables and CDC; idempotency keys at the edge and deduplication in every consumer; deadlines, a transaction supervisor and daily reconciliation.',
        'Tradeoffs accepted: eventual consistency between services with no isolation between sagas, about twice the messages of choreography, reserved stock that others cannot buy until a saga ends, and refunds as the only way back after the charge.',
        'Next steps: automate more supervisor cases as they prove safe, consider event sourcing for orders to replay their history, partition stock reservations by item for flash sales, and decide with the business where an apologize-and-compensate oversell beats strict reservation (DDIA).',
      ],
    },
  ],
  summary:
    'Checkout spans an order, an inventory and a payment service, each with its own database, at ~12 orders/s (1 M a day) and ~120/s in flash sales. Two-phase commit would block: a participant that voted yes holds its locks in doubt until the coordinator recovers, every service must be up, and Kafka and the PSP cannot take part. So checkout is a saga of local transactions, orchestrated by the order service as a state machine: reserve stock (compensable), charge (the pivot), then commit the stock and confirm the order (retriable), with compensations in reverse order when a step fails. Each service publishes events by writing an outbox row in its local transaction and letting change data capture tail the log, because dual writes lose or reorder events; event sourcing would make the log itself the source of truth. Duplicates are normal, so exactly-once means effectively-once: an idempotency key from the client, the orderId as the saga ID, message IDs deduplicated inside each consumer’s transaction, and the payment order ID as the PSP’s key, with Xu’s retry queue and dead-letter queue for the charge. Deadlines on every state, a transaction supervisor that starts as a manual tool, and daily reconciliation keep orders from getting stuck.',
};

export const practice = {
  prompt:
    'Design the checkout workflow for an online store that takes 1 million orders a day, with flash sales at 10× the average. Placing an order must reserve stock in an inventory service, charge the customer through a payment service and confirm the order, and each service has its own database.',
  stages: [
    {
      q: 'What do you clarify before designing the checkout workflow?',
      sample:
        'Which services take part: an order service, an inventory service and a payment service, each with its own database, so no single transaction spans them. The rules: never charge before the stock is reserved, never charge twice, and undo in reverse order if a step fails, so every order ends confirmed or canceled. I would assume about 1 million orders a day with flash sales at 10 times the average, and leave the payment internals to the payment design.',
      keywords: [
        ['inventory', 'stock'],
        ['payment', 'charge', 'charged'],
        ['own database', 'separate', 'services'],
        ['reserve', 'reserved'],
        ['confirmed', 'canceled', 'cancelled', 'cancel'],
        ['1 million', 'orders a day'],
      ],
    },
    {
      q: 'Estimate the order and message rates, and say what limits the design.',
      sample:
        '1 million orders a day is about 12 orders per second, roughly 120 at a 10× flash-sale peak. Orchestration sends a command and a reply for each of three steps plus a confirmation, about 7 messages per order, so roughly 85 messages per second on average and 850 at peak, which Kafka handles easily. The real limit is contention: in a flash sale every reservation hits one item’s stock row.',
      keywords: [['12 orders', 'per second'], ['120', 'peak'], ['messages', 'events'], 'kafka', ['contention', 'hot', 'stock row']],
    },
    {
      q: 'Which APIs, messages and tables does the workflow need?',
      sample:
        'POST /v1/orders with an idempotency key returns 202 with an orderId and PENDING status, and GET /v1/orders/{id} shows progress. Internally the orchestrator sends ReserveStock, ChargePayment and CommitStock commands and receives replies, each carrying the orderId as the saga ID and its own message ID. The orders table holds the state machine from PENDING to CONFIRMED or CANCELED, an outbox table is written in the same transaction as each state change, and consumers keep a processed-message table for deduplication.',
      keywords: [
        ['202', 'accepted'],
        ['idempotency key', 'idempotency'],
        ['orderid', 'saga id'],
        'outbox',
        ['pending', 'state machine'],
        ['deduplication', 'deduplicate', 'deduplicated', 'dedupe', 'deduped', 'processed'],
      ],
    },
    {
      q: 'Walk through the high-level design and the happy path of one checkout.',
      sample:
        'The order service validates the request, writes the order and an outbox row in one local transaction, and change data capture publishes the event to Kafka. As orchestrator it sends ReserveStock to the inventory service, which holds the items as awaiting payment, then ChargePayment to the payment service, which charges through the PSP with an idempotency key. On success it commits the stock, marks the order CONFIRMED and publishes OrderConfirmed for shipping, notifications and analytics.',
      keywords: [
        ['order service', 'orchestrator'],
        ['outbox', 'local transaction'],
        ['change data capture', 'cdc', 'kafka'],
        ['inventory service', 'reserve', 'reserved'],
        ['payment service', 'charge', 'charged'],
        ['confirmed', 'orderconfirmed'],
      ],
    },
    {
      q: 'Why not use two-phase commit, and how do you structure the saga instead?',
      sample:
        'Two-phase commit blocks: a participant that voted yes holds its locks in doubt until the coordinator recovers, every service must be up to commit, and Kafka and the PSP cannot take part. Instead I run a saga of local transactions: creating the order and reserving stock are compensable, the charge is the pivot, and committing the stock and confirming the order are retriable. If the charge fails, compensations run in reverse: release the stock, then cancel the order. I would orchestrate it, because the steps are ordered and the state is easy to inspect, accepting about twice the messages of choreography.',
      keywords: [
        ['two-phase commit', '2pc'],
        ['in doubt', 'locks', 'blocking'],
        ['compensable', 'compensate', 'compensating', 'compensation'],
        'pivot',
        ['retriable', 'retryable', 'retry'],
        ['orchestration', 'orchestrate', 'choreography'],
      ],
    },
    {
      q: 'How do you handle duplicate events, timeouts and orders that get stuck?',
      sample:
        'Duplicates are expected from broker redelivery, CDC and resent commands, so exactly-once means effectively-once: each consumer records the message ID in the same transaction as its effect, reservations are keyed by order and item, and the charge reuses the payment order ID as the PSP’s idempotency key. Every state has a deadline; the orchestrator retries with the same keys or compensates before the pivot, and an unknown payment outcome is queried, never guessed. A transaction supervisor periodically finds stuck orders and completes or compensates them, starting as a manual review tool, and a daily reconciliation checks that orders, reservations and payments agree.',
      keywords: [
        ['duplicates', 'duplicate', 'redelivery'],
        ['effectively-once', 'effectively once', 'exactly-once'],
        ['idempotency', 'idempotent', 'message id'],
        ['deadline', 'timeout'],
        ['transaction supervisor', 'supervisor'],
        ['reconciliation', 'reconcile', 'reconciled'],
      ],
    },
  ],
  summary:
    'I would run checkout as an orchestrated saga instead of a distributed transaction, because two-phase commit leaves participants holding locks in doubt when the coordinator fails, needs every service up, and cannot include Kafka or the PSP. The order service is the orchestrator, a state machine over the orders table: it reserves stock (compensable), charges the customer (the pivot) and then commits the stock and confirms the order (retriable), compensating in reverse order when a step fails. Each service writes an outbox row in the same local transaction as its state change, and change data capture publishes it to Kafka, so no event is lost or invented by a dual write. At ~12 orders/s, ~120 in flash sales, the load is easy; correctness is the hard part, so I treat duplicates as normal: an idempotency key from the client, the orderId as the saga ID, deduplication inside each consumer’s transaction, and the payment order ID as the PSP’s key. Deadlines, a transaction supervisor that starts as a manual tool, and daily reconciliation catch stuck or contradictory orders.',
};
