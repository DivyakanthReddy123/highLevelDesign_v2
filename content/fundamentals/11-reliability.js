/** Module 11 — Reliability & Resilience. Faults vs failures, safe retries, idempotent processing, isolation, fallbacks, health checks and multi-region recovery. */
export default {
  id: 'reliability',
  title: 'Reliability & Resilience',
  summary: 'Keep failures small: redundancy, safe retries, idempotent processing, isolation and deliberate fallbacks.',
  cards: [
    {
      id: 'fault-tolerance',
      title: 'Faults, failures and redundancy',
      difficulty: 'easy',
      meaning:
        'A fault is one component deviating from its spec: a dead disk, a crashed process, a dependency returning garbage. A failure is the system as a whole no longer giving users the service they need. Fault tolerance means absorbing faults (with redundancy, isolation and retries) before they become failures, and making sure an outage, when one happens, does no permanent harm such as data loss.',
      why: 'At scale, faults are routine and cannot be driven to zero: DDIA quotes a hard-disk MTTF of 10–50 years, so a cluster of 10,000 disks loses about one disk a day. A design that turns each fault into an outage is down constantly; one with no single point of failure keeps serving while the broken part is replaced.',
      when: 'Every design with an availability or durability target, and every time a box on the diagram exists only once on the request path (one load balancer, one database primary, one ID generator, one region). In the wrap-up, walk through each component and say what happens when it dies.',
      example:
        'A storage cluster of 10,000 disks keeps every block on 3 different machines, HDFS’s default replication factor. When a disk dies, about once a day, reads go to the other copies and the lost blocks are re-replicated in the background: a fault, not a failure. Users notice only if all 3 copies are lost before re-replication finishes.',
      types: [
        'Hardware faults: disks, RAM, power, cables (mostly independent)',
        'Software faults: bugs, runaway processes, slow dependencies (correlated)',
        'Human errors: bad configuration, faulty deploys',
        'Redundancy: replicas and spare capacity across racks, zones, regions',
        'Error-correcting codes and checksums',
        'Checkpointing, so a replacement resumes where the failed worker stopped',
      ],
      tradeoffs:
        'Redundancy multiplies cost: three replicas need three times the storage, and spreading them across racks, zones or data centers adds write latency (Acing notes that placing all three in different data centers maximizes fault tolerance at the cost of performance). Failover logic is itself rarely exercised code, and redundancy does nothing against correlated faults such as a bad config pushed to every node, which need staged rollouts and fast rollback.',
      phrase:
        'I’ll assume every component fails: nothing on the request path runs as a single instance, replicas span zones, and we inject faults regularly so we know failover actually works.',
      hook: 'Faults happen; failures are designed out.',
      tldr: 'Faults are constant at scale; redundancy and isolation keep them from becoming user-visible failures.',
      details: [
        'Hardware arithmetic (DDIA): 10,000 disks ÷ (about 27 years × 365 days) ≈ 1 failure a day, and the quoted 10–50-year MTTF range gives 0.5–3 a day. RAID, dual power supplies and backup generators keep one machine running, but cloud VMs can vanish without warning, so systems now tolerate losing whole machines in software, which also lets you patch one node at a time with no downtime.',
        'Correlated software faults cause more failures than random hardware ones because they hit every replica at once (DDIA): a bad input that crashes every instance (the June 30, 2012 leap second hung many Linux applications simultaneously), a runaway process exhausting CPU, memory or disk, a dependency that slows down or returns corrupt responses, and cascading failures. Identical replicas do not help; isolation, crash-and-restart and self-checks that alert on discrepancies do.',
        'Human error: a study of large internet services that DDIA cites found operator configuration errors to be the leading cause of outages, with hardware faults involved in only 10–25%. Defenses: interfaces that make the right action easy, sandboxes with real data, fast rollback of configuration, gradual rollouts and detailed monitoring.',
        'Remove single points of failure: list every component that exists once on the request path and give it a redundant peer with automatic failover. Acing’s three-copy arrangement survives two simultaneous losses: a leader, a replica on another rack and one in another data center. Acing also lists error-correcting codes for noisy channels, checkpointing so a replacement worker resumes from the last saved offset (Kafka, Flink), and logging with periodic audits to catch silent errors.',
        'Exercise the machinery: many critical bugs hide in error-handling code that rarely runs, so DDIA recommends inducing faults on purpose, as Netflix’s Chaos Monkey does by killing processes at random. A failover path that has never run in production should be assumed broken.',
      ],
      quiz: {
        q: 'A database cluster of 3 nodes on 3 racks rode out two disk failures last month with no user impact, then went fully down for an hour when a configuration change with a typo was pushed to all 3 nodes at once. What does this show?',
        choices: [
          'Three replicas are too few; a fourth node would have kept it serving',
          'Replicas absorb independent faults, not one fault applied to every node',
          'Disk failures are the main risk, so the disks should be replaced first',
          'The outage was a hardware fault that RAID should have masked locally',
        ],
        answer: 1,
        why: 'The disk failures were independent faults that the replicas absorbed; the config push hit every node at once, a correlated fault that no number of identical replicas survives. The fix is staged rollouts, validation and fast rollback. A fourth node would have received the same typo, and the hardware answers miss that no hardware failed.',
      },
      refs: [
        { src: 'ddia', ch: 1, sec: 'Reliability' },
        { src: 'ddia', ch: 1, sec: 'Hardware Faults' },
        { src: 'ddia', ch: 1, sec: 'Human Errors' },
        { src: 'acing', ch: 3, sec: '3.3' },
      ],
    },
    {
      id: 'retries-backoff',
      title: 'Timeouts, retries and exponential backoff',
      difficulty: 'medium',
      meaning:
        'A retry re-sends a request that failed or timed out, betting that the failure was transient. Exponential backoff doubles the wait after each failed attempt (1 s, 2 s, 4 s…) up to a cap, and jitter randomizes each wait so that many clients do not retry at the same instant. A timeout decides when an attempt has failed.',
      why: 'Most remote failures are brief: a dropped packet, a leader failover, a deadlock abort, a restarting node. A retry hides them from the user. But retries add load exactly when a service is struggling, so immediate, unlimited or synchronized retries turn a slowdown into a retry storm that keeps the dependency down after the original cause is gone.',
      when: 'On every network call, for transient errors: timeouts, connection resets, 503 and 429 responses, deadlock or serialization aborts, failovers. Never for permanent errors such as validation failures (400), constraint violations or a declined card, where a retry can only fail again.',
      example:
        'Checkout calls the payment provider with a 2 s timeout and at most 3 attempts. After a timeout it waits a random 0–1 s and retries, then waits a random 0–2 s and retries once more; if that fails it shows “payment pending” and queues the order for a background retry. Every attempt sends the same idempotency key, so a charge that succeeded but whose response was lost is not repeated.',
      types: [
        'Immediate retry',
        'Fixed or incremental intervals',
        'Exponential backoff with a cap',
        'Jitter: randomized waits',
        'Retry budget per client or service',
        'Server-directed wait (Retry-After)',
      ],
      tradeoffs:
        'Retries buy success rate with latency and load: each attempt can add a full timeout to the user’s wait, and retried traffic multiplies load on a struggling dependency. Retrying a non-idempotent write risks duplicates, so retried writes need idempotency keys. Short timeouts cause needless retries, long ones tie up threads and connections, and caps and budgets fail some requests that a patient retry would have saved.',
      phrase:
        'I’d retry only transient errors, at most three attempts with capped exponential backoff and full jitter, under a retry budget, with deadlines sized from p99 latency and an idempotency key on every write.',
      hook: 'Back off, spread out, give up.',
      tldr: 'Retry only transient failures, with timeouts, capped exponential backoff, jitter and a budget, and make retried writes idempotent.',
      details: [
        'What to retry (DDIA): a retry is worth it only after transient errors (deadlock, isolation violation, temporary network interruption, failover); after a permanent error such as a constraint violation it is pointless. If the error is overload, a retry makes it worse, so limit retries, back off exponentially and handle overload errors differently. Xu’s payment design stores non-retryable failures such as invalid input in a database instead of retrying them.',
        'Jitter: Acing adds a small random positive or negative amount to each wait so clients do not resubmit together and cause a retry storm. A common production formula (AWS architecture guidance, not these books) is full jitter: wait = random(0, min(cap, base × 2^attempt)), which spreads a burst of simultaneous failures evenly over the window.',
        'Retry amplification: retries multiply across layers. If a gateway, a service and its data-access layer each make up to 3 attempts, one user request can become 3 × 3 × 3 = 27 queries on a database that is already slow. Retry at one layer, usually the one holding the idempotency key, and let the others fail fast.',
        'Caps and budgets: cap each wait (for example at 30 s) and the number of attempts, and give the whole operation a deadline that is passed downstream, so no layer keeps retrying work the user has abandoned. A retry budget, for example retries may add at most 10% to a client’s traffic, masks isolated failures without multiplying load in a broad outage. Honor Retry-After on 429 and 503; Xu recommends returning it.',
        'Timeouts and idempotency complete the mechanism: without a timeout a caller can wait forever while holding a thread and a connection; with one, it cannot tell a lost request from a lost response (DDIA), so a retried write may run twice. Size timeouts from measured latency under load and send the same idempotency key on every attempt.',
      ],
      quiz: {
        q: 'An API gateway, the order service behind it and the inventory service behind that each make up to 3 attempts on failure. During a database slowdown, query volume on the inventory database jumps far above normal. What is the best fix?',
        choices: [
          'Add read replicas so the database can absorb the extra query volume',
          'Shorten every timeout so that failed attempts are abandoned sooner',
          'Retry at only one layer, with capped backoff, jitter and a budget',
          'Raise the gateway’s attempts so that more user requests succeed',
        ],
        answer: 2,
        why: 'Nested retries multiply: 3 attempts at each of three layers is up to 27 queries per user request, all landing on a database that is already slow. Retrying in one place with backoff, jitter and a budget bounds the extra load. Replicas add capacity but keep the multiplier, shorter timeouts trigger even more retries, and more gateway attempts raise the amplification.',
      },
      refs: [
        { src: 'acing', ch: 3, sec: '3.3' },
        { src: 'ddia', ch: 7, sec: 'Single-Object and Multi-Object Operations' },
        { src: 'xu2', ch: 11, sec: 'Retry' },
        { src: 'ddia', ch: 8, sec: 'Timeouts and Unbounded Delays' },
      ],
    },
    {
      id: 'idempotency',
      title: 'Idempotency and idempotency keys',
      difficulty: 'medium',
      meaning:
        'An operation is idempotent if performing it several times has the same effect as performing it once. An idempotency key is a unique ID the client generates for one logical operation and sends with every attempt; the server stores it with the outcome, so a retry carrying the same key gets the stored result instead of executing again.',
      why: 'After a timeout the client cannot know whether its request was lost or only the response was, so a safe retry needs the server to recognize a repeat. Without that, a retried “pay $10” charges twice, a double-clicked “Place order” creates two orders, and a retried transfer of $11 moves $22 (DDIA’s example).',
      when: 'Every non-idempotent write that a client, gateway, queue or provider may retry: payments, orders, bookings, transfers, sending messages, creating resources with POST. Naturally idempotent operations (GET, PUT of a full value, DELETE by ID) need no key.',
      example:
        'The app mints a UUID for the checkout when the user taps Pay and sends POST /v1/payments with the header Idempotency-Key: <uuid>. The server inserts (key, request hash, status = processing) into a table whose primary key is the key, charges through the PSP and stores the response for 24 hours. A retry after a timeout collides with the existing row and receives the stored response; a duplicate arriving while the first is still processing gets 429, as in Xu’s design.',
      types: [
        'Naturally idempotent operations (GET, PUT of a full value, DELETE)',
        'Client-generated key (UUID in a header)',
        'Natural key from the domain (cart ID, payment order ID)',
        'Unique constraint or conditional insert',
        'Stored response replayed for repeats',
        'Request fingerprint (hash of the relevant fields)',
      ],
      tradeoffs:
        'Every keyed write adds an insert and a lookup, a table that grows with traffic and a retention policy: expire keys too soon and a late retry runs again; keep them forever and storage grows without bound. The key and the business write must commit atomically, or a crash between them leaves a key with no result, and concurrent duplicates need a unique constraint or a lock, which adds contention on hot keys.',
      phrase:
        'I’d have the client send an idempotency key with each payment; the server inserts it under a unique constraint in the same transaction as the charge and replays the stored result on retries.',
      hook: 'Same key, same result.',
      tldr: 'A client-generated key, stored atomically with the result under a unique constraint, turns repeated requests into lookups.',
      details: [
        'HTTP semantics (the HTTP standard, not these books): GET, HEAD, PUT and DELETE are idempotent by definition, so repeating one leaves the same state; POST and PATCH are not, which is why “create” and “charge” endpoints need a key. Idempotent does not mean identical responses: a repeated DELETE may return 404 while the state stays the same.',
        'Xu’s payment system: exactly-once is at-least-once (retry) plus at-most-once (an idempotency check). The client generates the key, commonly a UUID as Stripe and PayPal recommend, sends it in an idempotency-key header, and the key expires after a period; for checkout it is usually the shopping-cart ID. The key is the table’s primary key: a successful insert means a new request, and a duplicate-key failure means a repeat, so the earlier request’s latest status is returned.',
        'Concurrent duplicates: two attempts can arrive before either finishes. A check-then-insert in application code races under weak isolation, while a database uniqueness constraint holds even at weak isolation levels (DDIA). In Xu’s design only one of several concurrent requests with the same key is processed and the others get 429 Too Many Requests; a “processing” status tells repeats to wait.',
        'End to end (DDIA): TCP drops duplicate packets only within one connection, and a database cannot tell that a POST resubmitted after a timeout is the same operation. Generate the ID at the client (a UUID in a hidden form field, or a hash of the form fields) and carry it to the database, where a UNIQUE (request_id) column aborts the duplicate transaction.',
        'Reuse the key downstream: Xu’s payment service registers each order with the PSP using a nonce (usually the payment order ID) and gets back a token; a retry sends the same token, so the PSP detects the double payment and returns the earlier result. Reconciliation still runs, because the external system may be wrong. Also store a hash of the request body and reject a reused key with different parameters (common API practice).',
      ],
      quiz: {
        q: 'A user taps Pay, the request reaches the payment service and the card is charged, but the response is lost on a weak mobile connection. The app retries with the same body. Which design guarantees a single charge?',
        choices: [
          'A per-checkout key from the client, stored with the result under a unique constraint',
          'Matching the amount, card and merchant against charges from the last few minutes',
          'A longer client timeout, so the original response has time to arrive before retrying',
          'A serializable transaction around the charge, so concurrent requests cannot interleave',
        ],
        answer: 0,
        why: 'Only a key minted once per logical payment lets the server recognize the retry: the duplicate insert fails and the stored result is returned. Matching on amount and card blocks legitimate repeat purchases and misses retries with changed fields, a longer timeout narrows but never closes the lost-response window, and a serializable transaction sees the retry as a new transaction, so it charges again.',
      },
      refs: [
        { src: 'xu2', ch: 11, sec: 'Idempotency' },
        { src: 'ddia', ch: 12, sec: 'The End-to-End Argument for Databases' },
        { src: 'xu2', ch: 11, sec: 'Exactly-once delivery' },
        { src: 'acing', ch: 6, sec: '6.1' },
      ],
    },
    {
      id: 'idempotent-consumers',
      title: 'Idempotent consumers',
      difficulty: 'medium',
      meaning:
        'A consumer whose final effect is the same whether a message arrives once or several times. Brokers redeliver whenever an acknowledgment or offset commit is lost, so the consumer deduplicates where it causes the side effect, usually by recording the event ID or the message offset atomically with the effect.',
      why: 'At-least-once delivery is the default for durable queues and logs. A consumer that crashes after writing its result but before acknowledging, or before committing its offset, receives the same messages again, and redelivery combined with load balancing can also reorder them. Without idempotent handling, each redelivery becomes a duplicate ledger entry, email or counter increment.',
      when: 'Any worker whose effect is not naturally idempotent: ledger and balance updates, counters, emails and push notifications, order or booking creation, third-party API calls, and writes into derived stores (search indexes, caches, aggregates), which replay after every restart, rebalance or deliberate offset rewind.',
      example:
        'A ledger consumer reads PaymentCaptured events from Kafka and, for each, runs one transaction: insert into ledger_entries with event_id as the primary key, then update the account balance only if the insert succeeded. After a rebalance replays the last 500 events, all 500 inserts hit existing keys and are skipped, and the balances stay correct.',
      types: [
        'Processed-event table keyed by event ID',
        'Unique constraint, INSERT IGNORE or ON CONFLICT DO NOTHING',
        'Upsert by natural key (set state, not increment)',
        'Offset or version stored with the result',
        'Conditional write on a version number',
        'Client-side dedup of displayed items',
      ],
      tradeoffs:
        'The dedup record must commit atomically with the effect, which is easy inside one database and hard when the effect is an email or a third-party call. Dedup state costs a lookup per message plus storage, and its retention window is a bet: a duplicate that arrives after its ID has expired is processed again. Offset-based schemes also need ordered, deterministic replay and a single writer per key.',
      phrase:
        'I’d assume at-least-once delivery and make the consumer idempotent: it writes the event ID under a unique constraint in the same transaction as the ledger entry, so a redelivered event becomes a no-op.',
      hook: 'Duplicates arrive; effects happen once.',
      tldr: 'Expect redelivery and deduplicate where the side effect happens, in the same transaction as the effect.',
      details: [
        'Why duplicates are unavoidable (DDIA): a broker redelivers a message when the consumer’s connection closes or times out before the acknowledgment, even if the message was fully processed and only the ack was lost. In a log, a consumer that processed messages but had not yet recorded its offset reprocesses them after a restart. Redelivery under load balancing also reorders messages, so m4 can be processed before m3.',
        'Deduplicate at the side-effect boundary, not at the door: checking “seen?” on arrival and recording the ID later leaves a gap in which a crash duplicates or loses the effect. Put the check and the effect in one transaction, with a unique key on event_id in the ledger table or INSERT IGNORE / ON CONFLICT DO NOTHING; Acing uses INSERT IGNORE to make its listing writes idempotent.',
        'Store the offset with the result (DDIA): when writing to an external database, include the offset of the message that produced the value; on replay, a message at or below the stored offset is skipped. This assumes replay of the same messages in the same order (a log broker provides it), deterministic processing and no concurrent writer to the same value, with fencing on failover.',
        'Prefer effects that are idempotent by construction: setting a key to a value is idempotent, incrementing a counter is not (DDIA). “Set order 42 to SHIPPED” or an upsert by natural key replays safely; “add 1 to shipped_count” does not unless the event ID is recorded with the increment.',
        'Retention vs late duplicates: Xu’s notification service checks each event ID and discards repeats, so the dedup store must remember IDs for as long as a duplicate can arrive, including the broker’s redelivery window and any replay you might run by rewinding offsets. Expire IDs by TTL or drop daily partitions; for notifications that devices pull, Acing also deduplicates on the client by recording shown items in local storage.',
      ],
      quiz: {
        q: 'A worker consumes OrderPlaced events, increments a daily sales counter in Redis, then commits its Kafka offset. After a crash and restart, the daily total exceeds the sum of the orders. Which change fixes it?',
        choices: [
          'Commit the Kafka offset before incrementing the Redis counter',
          'Turn on exactly-once delivery in the Kafka producer and broker',
          'Add consumers so each one handles fewer events per second',
          'Record each event ID atomically with its increment; skip seen IDs',
        ],
        answer: 3,
        why: 'The crash fell between the increment and the offset commit, so the replayed events were counted twice. Recording the event ID atomically with the effect (or storing the offset with the counter) turns replays into no-ops. Committing first trades duplicates for lost increments, Kafka’s exactly-once covers its own reads and writes but not an external Redis counter, and more consumers do not change delivery semantics.',
      },
      refs: [
        { src: 'ddia', ch: 11, sec: 'Fault Tolerance' },
        { src: 'ddia', ch: 11, sec: 'Messaging Systems' },
        { src: 'xu1', ch: 10, sec: 'Will recipients receive a notification exactly once?' },
        { src: 'acing', ch: 15, sec: '15.5' },
      ],
    },
    {
      id: 'dead-letter-queue',
      title: 'Dead-letter queues',
      difficulty: 'medium',
      meaning:
        'A dead-letter queue (DLQ) is a separate queue or topic for messages that could not be processed after a bounded number of attempts. Each parked message keeps its original payload plus the error and attempt count, so it stops blocking or looping in the main queue and can be inspected, fixed and replayed.',
      why: 'A poison message, malformed or triggering a bug, fails every time. Retried forever, it blocks its partition (a log processes each partition in order) or burns workers in a loop; dropped silently, the work is lost without a trace. Parking it after a few attempts keeps the pipeline moving and keeps the failure visible.',
      when: 'Any asynchronous consumer: payment and order processing, notification delivery, webhook handling, ETL and CDC pipelines, and calls to third-party APIs that can reject requests. Essential where one bad message can stall everything queued behind it in a partition.',
      example:
        'In Xu’s payment system a failed payment is first checked for retryability: transient errors go to a retry queue and invalid input goes to an error table. The retry consumer re-queues an event each time it fails again until its retry count passes the threshold (Acing’s notification design uses 3 attempts), then moves it to the DLQ with its error. An alert fires, an engineer fixes the bug and replays the parked events through the normal consumer.',
      types: [
        'Retry queue for transient failures',
        'Dead-letter queue for exhausted or poison messages',
        'Error table for non-retryable failures',
        'Broker-native DLQ (SQS redrive policy, RabbitMQ dead-letter exchange)',
        'In-process DLQ vs a durable topic',
        'Replay tooling: selective, rate-limited redrive',
      ],
      tradeoffs:
        'A DLQ trades blocking for reordering and delay: a parked message is processed after later ones, which breaks per-key ordering unless later messages for that key are held too. It needs an owner, alerts and replay tools or it becomes a silent graveyard; a durable DLQ topic adds infrastructure, while an in-process one loses messages if the host dies (Acing). Too low a threshold parks messages a later retry would have fixed; too high stalls everything behind a poison message.',
      phrase:
        'After three failed attempts with backoff, I’d park the message in a dead-letter topic with its error and attempt count, alert on growth, and provide a replay tool.',
      hook: 'Park the poison, keep the line moving.',
      tldr: 'Bound retries, then park failing messages with their context, alert on them and replay after the fix.',
      details: [
        'Retry queue vs DLQ (Xu Vol. 2): retryable errors go to a retry queue that the payment system consumes and retries; each failure increments a retry count, and once it exceeds the threshold the event moves to the DLQ for investigation. Non-retryable errors skip retries and are stored in a database. Separating the queues keeps transient failures from piling up next to genuinely broken messages.',
        'Terminology varies: Acing uses “dead letter queue” for any queue of failed requests to retry later. In its notification design the channel service adds or increments a retry count on the event, produces it to a Kafka topic acting as the DLQ, consumes from it to retry with exponential backoff, and after three failed attempts logs the event and marks the user uncontactable.',
        'Where it lives (Acing): drop failed requests if losing some is acceptable; keep a local DLQ in a try-catch, which loses requests if the host fails; or use a durable event-streaming platform such as Kafka, more reliable and more complex. In an interview, compare the options instead of naming one.',
        'What to store: the original payload unchanged, the error and stack trace, the attempt count, first and last failure times, the consumer version, and the source topic, partition and offset. Without the original payload and error, nobody can tell a bad message from a bad deploy, and replay is impossible.',
        'Operate it: alert on DLQ depth and on its arrival rate (a sudden spike usually means a bad deploy or a provider outage, a slow trickle a data-quality problem), give every DLQ an owner, and replay through the normal idempotent consumer at a limited rate after the fix, so replays neither duplicate effects nor overload the system.',
      ],
      quiz: {
        q: 'A Kafka consumer reads a message whose payload makes its parser throw. It retries forever, every later message in that partition waits behind it, and lag grows by 50,000 messages an hour. What should the consumer do?',
        choices: [
          'Skip the message and commit past it so that the partition moves again',
          'Add partitions so that new messages avoid the blocked partition entirely',
          'After a few attempts, publish it with its error to a DLQ and move on',
          'Restart the consumer group so the message goes to a different worker',
        ],
        answer: 2,
        why: 'A parse error is deterministic, so no retry can succeed and the partition stays blocked. A bounded number of attempts followed by a DLQ record with the payload and error unblocks the partition while keeping the message for a fix and replay. Skipping silently loses data, new partitions do not move messages already queued behind the poison one, and a restart hands the same message to another worker.',
      },
      refs: [
        { src: 'xu2', ch: 11, sec: 'Retry queue and dead letter queue' },
        { src: 'acing', ch: 3, sec: '3.3' },
        { src: 'acing', ch: 9, sec: '9.9' },
        { src: 'ddia', ch: 11, sec: 'Partitioned Logs' },
      ],
    },
    {
      id: 'circuit-breaker',
      title: 'Circuit breakers',
      difficulty: 'medium',
      meaning:
        'A circuit breaker wraps calls to a dependency and counts recent failures. Closed, it lets calls through; once failures in a recent interval pass a threshold it opens and fails calls immediately or serves a fallback; after a cool-down it goes half-open and lets a few trial calls through, closing if they succeed and reopening if they fail.',
      why: 'When a dependency hangs, every call waits out its timeout while holding a thread, a connection and memory. At 200 calls/s and a 2 s timeout, 400 calls are stuck at once, enough to drain the caller’s pool, so one slow service takes down everything that calls it. Failing fast frees those resources and stops piling load onto a dependency that needs room to recover.',
      when: 'Synchronous calls to anything that can slow down or fail independently: third-party APIs (payments, maps, SMS), internal microservices, a recommendations or search tier, a shared database under contention. Most valuable when the caller handles many concurrent requests and a fallback exists.',
      example:
        'A product page calls the reviews service. Its breaker opens when at least half of the last 100 calls fail or take longer than 800 ms; while it is open, pages render without reviews in a few milliseconds instead of waiting. After 30 s the breaker lets 5 trial calls through; they succeed, so it closes. The page service’s threads never pile up behind the slow dependency.',
      types: [
        'Closed: calls pass, failures counted',
        'Open: calls fail fast or use a fallback',
        'Half-open: a few trial calls',
        'Count-based vs time-based failure window',
        'Error-rate vs slow-call-rate thresholds',
        'Adaptive concurrency limits (Netflix’s later approach)',
      ],
      tradeoffs:
        'While open, every request takes the fallback, so users get degraded results even after the dependency has partly recovered, and a breaker that trips on a few unlucky calls turns a blip into minutes of degradation. Thresholds, windows and cool-downs are hard to tune (Acing), each caller instance sees only its own traffic, and breakers complicate testing: a load test sending bad requests trips the breaker and passes, hiding a real overload limit.',
      phrase:
        'I’d wrap the reviews call in a circuit breaker with a tight timeout: when half the recent calls fail it opens, pages render without reviews, and trial calls decide when to close.',
      hook: 'Stop calling what keeps failing.',
      tldr: 'Count failures; past a threshold, fail fast or fall back, then probe with a few calls before trusting the dependency again.',
      details: [
        'Acing’s mechanism: the client counts requests that failed within a recent interval; past an error threshold it stops calling the downstream service, later tries a limited number of requests, and resumes fully if they succeed. The two gains: no resources spent on calls that are likely to fail, and no extra burden on a service that is already overloaded.',
        'Resource math (Little’s law): calls in flight = call rate × latency. At 200 calls/s and a normal 50 ms latency, 10 calls are in flight; if the dependency starts timing out at 2 s, 400 are, enough to exhaust a 200-thread pool and stall every other endpoint sharing it. An open breaker drops that to nearly zero; a bulkhead caps it per dependency even before the breaker trips.',
        'Count slow calls, not only errors: a dependency that answers in 10 s instead of failing does the most damage. Pair the breaker with a short timeout so slow calls register as failures, and require a minimum number of calls in the window so that 2 failures out of 3 calls at night do not trip it.',
        'Keep half-open small: let a handful of probes through (or a small share of traffic). If all traffic floods back at once, the recovering service is knocked over again. Close only after the probes succeed, and reopen with a longer cool-down if they fail.',
        'Implementations (Acing): Resilience4j, inspired by Netflix’s Hystrix, which is now in maintenance mode; Netflix moved toward adaptive concurrency limits that react to measured latency instead of fixed thresholds. Proxies in a service mesh can enforce connection limits and eject failing hosts outside application code (general practice).',
      ],
      quiz: {
        q: 'Search calls a spell-check service. Spell-check starts taking 10 s per call instead of failing, search’s 300-thread pool fills within seconds, and every search request times out. Which change addresses the cause of this cascade?',
        choices: [
          'A breaker that counts slow calls, with a short timeout and a fallback',
          'Retrying each spell-check call with exponential backoff and jitter',
          'A pool of 3,000 threads, so that slow calls have room to complete',
          'Caching spell-check results for the most frequent search queries',
        ],
        answer: 0,
        why: 'Slow calls hold threads for their full duration, so a slow dependency drains the caller’s pool. A short timeout plus a breaker that counts slow calls stops the waiting and lets search answer without spelling suggestions. Retries add more slow calls, a bigger pool only delays exhaustion while adding memory and context switching, and a cache helps repeated queries but leaves misses stuck on the slow service.',
      },
      refs: [
        { src: 'acing', ch: 3, sec: '3.3' },
        { src: 'acing', ch: 6, sec: '6.1' },
        { src: 'ddia', ch: 1, sec: 'Software Errors' },
      ],
    },
    {
      id: 'bulkheads-load-shedding',
      title: 'Bulkheads, backpressure and load shedding',
      difficulty: 'medium',
      meaning:
        'Three ways to keep overload contained. Bulkheads split resources (thread pools, connection pools, host pools) per dependency, endpoint or tenant, so one exhausted pool cannot sink the rest. Backpressure slows producers when consumers fall behind, through bounded queues that block or reject. Load shedding deliberately rejects the lowest-value work first when demand exceeds capacity.',
      why: 'Overload spreads through whatever is shared: one slow dependency fills a shared thread pool, one noisy tenant takes every host, and an unbounded queue grows until memory runs out and every request waits behind minutes of backlog. Containing it at a boundary keeps most users served instead of all users timing out.',
      when: 'Shared services with several callers or tenants, endpoints with very different costs, pipelines whose stages run at different speeds (ingest vs transcoding), spikes beyond provisioned capacity, and any queue that can grow faster than it drains.',
      example:
        'A video platform gives its upload, search and admin endpoints separate thread pools (200, 100 and 20 threads), so a search slowdown cannot block uploads. Transcoding jobs go into a queue capped at 50,000; when it is full, uploads still succeed but new jobs are marked “processing delayed”. In a traffic spike the edge sheds recommendation refreshes and analytics beacons with 503 and Retry-After before it touches uploads or playback.',
      types: [
        'Thread or connection pool per dependency',
        'Host pool per tenant or caller (Acing)',
        'Bounded queue that blocks or rejects producers',
        'Priority-based load shedding',
        'Per-client rate limits and quotas (429)',
        'Adaptive concurrency limits',
      ],
      tradeoffs:
        'Bulkheads waste capacity: an idle pool cannot lend threads or hosts to a neighbor in a spike (Acing calls this a deliberate decision), and every split needs sizing and monitoring. Backpressure pushes delay or errors onto producers and users, though an unbounded buffer only hides overload until it fails all at once. Shedding drops real requests, so it needs agreed priorities, and clients that retry shed requests immediately undo it.',
      phrase:
        'I’d give each dependency its own bounded pool, cap queue sizes, and under overload shed low-priority traffic first with 503 and Retry-After, so uploads and playback keep working while extras degrade.',
      hook: 'Contain overload; drop the least valuable.',
      tldr: 'Isolate pools, bound queues and reject low-priority work early, so overload stays local and visible.',
      details: [
        'Acing’s bulkheads: a thread pool per endpoint, so one exhausted pool does not stop the others; host pools per requestor, so one caller with a high request rate cannot take all capacity (and favored callers can be given more hosts); and pools that confine a request which crashes hosts, Nygard’s example, to one pool instead of the whole fleet.',
        'DDIA’s three answers when producers outpace consumers: drop messages, buffer them in a queue, or apply backpressure (flow control) by blocking the producer, as Unix pipes and TCP do with a small fixed buffer. Know what a growing queue does: crash when it outgrows memory, or spill to disk and slow down. Brokers usually queue without bound, while a log is a large but fixed buffer whose slow consumers eventually miss old messages.',
        'Shed early and by priority: reject at the edge, before the request has used a database connection, because a request that times out after doing the work wasted the most. Rank traffic (user-facing writes, then reads, then prefetch, analytics and batch) and shed from the bottom, answering 429 for a client over its quota or 503 for an overloaded server, with Retry-After so well-behaved clients back off (HTTP practice).',
        'Measure queue age, not only length: 10,000 queued messages are fine if consumers drain 50,000 a second and a disaster at 10 a second. Alert on the age of the oldest message or on consumer lag in seconds, which is the delay users feel; DDIA suggests alerting when a consumer falls significantly behind the head of the log.',
        'Little’s law (a standard queueing result): requests in flight = arrival rate × time in system. A pool of 100 threads serving 50 ms calls tops out at 2,000 requests a second; beyond that the wait grows without bound unless the queue is capped and the excess is rejected or slowed.',
      ],
      quiz: {
        q: 'A multi-tenant API shares one 500-thread pool across all customers. One tenant’s batch job starts sending 20× its usual volume of slow report queries, and every tenant’s latency rises past its timeout. Which change isolates the damage?',
        choices: [
          'Add servers until the shared pool can absorb the batch tenant’s load',
          'Queue all requests in an unbounded buffer so that nothing is rejected',
          'Cache report results so that repeated queries skip the thread pool',
          'Split pools and quotas per tenant, rejecting excess with 429 responses',
        ],
        answer: 3,
        why: 'With one shared pool, the noisy tenant’s slow queries occupy most threads and every tenant waits. Separate pools or quotas confine the overload to the tenant causing it, and 429 tells that client to slow down. More servers mostly feed the same tenant’s spike, an unbounded queue turns rejections into timeouts and memory growth, and caching helps only identical reports.',
      },
      refs: [
        { src: 'acing', ch: 3, sec: '3.3' },
        { src: 'ddia', ch: 11, sec: 'Messaging Systems' },
        { src: 'ddia', ch: 11, sec: 'Partitioned Logs' },
        { src: 'xu1', ch: 4, sec: 'Exceeding the rate limit' },
      ],
    },
    {
      id: 'graceful-degradation',
      title: 'Graceful degradation and fallbacks',
      difficulty: 'medium',
      meaning:
        'When a dependency fails, serve a reduced but still useful response instead of an error: a cached or default value, a simpler algorithm, an alternative provider, or the page without the failed feature. Each feature gets its failure mode in advance: fail open (keep serving without it) or fail closed (refuse the action).',
      why: 'Acing frames fault tolerance as keeping some functionality when parts fail instead of failing catastrophically. A product page that loses its recommendations should still sell; a checkout that cannot verify payment must not ship goods. Deciding per feature ahead of time prevents both needless outages and unsafe “success”.',
      when: 'Optional or enrichment dependencies (recommendations, personalization, reviews, ads, avatars), external services outside your control (maps, currency rates, geolocation), and overload, when switching off expensive features keeps the core path alive. Choose fail-closed for permissions, payments, balances and inventory holds.',
      example:
        'A food-delivery home page calls recommendations (150 ms timeout), promotions and the restaurant catalog. If recommendations fail it shows the city’s 20 most popular restaurants, precomputed hourly; if promotions fail the banner is hidden; if the catalog fails it serves the last cached copy, up to 10 minutes old, with ordering still enabled. Payment authorization has no fallback: if the PSP is down, checkout asks the user to try again instead of placing unpaid orders.',
      types: [
        'Cached or stale response (last known good)',
        'Static default (popular items, empty list)',
        'Alternative provider or simpler algorithm',
        'Feature switched off (kill switch, hidden widget)',
        'Accept now, process later (queued request)',
        'Fail closed: refuse the action',
      ],
      tradeoffs:
        'Fallbacks serve stale or lower-quality results that can mislead (an old price, a wrong stock count) and can hide an outage nobody is tracking. Each is a rarely exercised code path that may fail itself or overload what it falls back to; Acing points to Amazon’s guidance, which avoids fallbacks for that reason and invests in the primary path instead. Failing open on a security or money check is a vulnerability.',
      phrase:
        'For each dependency I’d choose the failure mode up front: recommendations fall back to cached popular items, permissions and payments fail closed, and a fallback-rate metric shows when we are degraded.',
      hook: 'Degrade the extras, protect the core.',
      tldr: 'Plan a failure mode per feature: fall back for extras, fail closed where safety or money is at stake, and measure degraded mode.',
      details: [
        'Acing’s fallback pattern: detect the problem, then run an alternative path such as a cached response or a similar service. Its example caches the list of nearby bagel cafes on the client to reuse during a backend outage, or calls a third-party maps API that lacks the custom content. The fallback can fail too, so keep it simpler and more reliable than the path it replaces.',
        'Caching other services’ responses (Acing): a default or empty response beats crashing, and if stale data beats no data, cache every successful response from an external service and serve it while that service is down. Keep the fetch time with it so the UI can say “prices as of 10:42”.',
        'Fail open vs fail closed: open keeps serving when a check is unavailable (recommendations, spell-check, usually a rate limiter whose counter store is down); closed refuses (authorization, fraud checks, balance checks, inventory holds). Write the choice next to each dependency; costly bugs come from code that treats a timed-out permission check as “allowed”.',
        'Make degraded mode visible: emit a metric per fallback (fallback rate, age of the cache entries served) and alert when it stays high, because a silently degraded system can run on stale data for weeks. Feature flags or kill switches let operators shed expensive features on purpose during overload.',
        'Defer instead of failing: Acing notes that many requests need only an acknowledgment now. Queue the work (a tax payment, a booking for next week), answer “accepted”, and notify the user of the outcome later; the request survives a downstream outage as long as the queue does.',
      ],
      quiz: {
        q: 'A bank’s transfer flow calls a fraud-scoring service with a 300 ms timeout, and fraud scoring has an outage. What should the transfer flow do?',
        choices: [
          'Approve every transfer without a score, since availability comes first',
          'Fail closed: hold transfers above a small limit and queue them for scoring',
          'Substitute a default “low risk” score so that transfers continue as usual',
          'Keep retrying the fraud call until it answers, however long that takes',
        ],
        answer: 1,
        why: 'Fraud scoring protects money, so the safe mode is closed: hold or decline what cannot be scored, perhaps allowing small transfers under a limit, and score the queued ones when the service returns. Approving everything or defaulting to “low risk” fails open on a safety check, and unbounded retries tie up the flow without deciding anything.',
      },
      refs: [
        { src: 'acing', ch: 3, sec: '3.3' },
        { src: 'acing', ch: 3, sec: '3.2' },
      ],
    },
    {
      id: 'health-checks',
      title: 'Health checks: liveness vs readiness',
      difficulty: 'medium',
      meaning:
        'Health checks tell infrastructure what to do with an instance. A liveness check asks whether the process is stuck and should be restarted; a readiness check asks whether it should receive traffic right now; a startup check gives a slow-booting process time before liveness applies. Load balancers use readiness-style checks to add servers to rotation and remove them.',
      why: 'Restarting and withholding traffic fix different problems. A deadlocked process needs a restart; an instance that is warming a cache, draining for shutdown or briefly overloaded needs traffic withheld, not a restart. Mixing them up either sends requests to instances that cannot serve them or causes restart storms that turn a dependency blip into a full outage.',
      when: 'Every service behind a load balancer or orchestrator: deploys and rolling restarts, autoscaling, slow startups (loading a model or warming a cache), graceful shutdown, and failover between redundant load balancers.',
      example:
        'A recommendation service loads a 4 GB model in about 90 s. Its startup check allows up to 3 minutes; liveness calls /livez, which returns 200 if the event loop answers within 1 s; readiness calls /readyz, which returns 503 until the model is loaded and again while the instance drains at shutdown. When the shared feature store has an outage, both stay green and requests use the fallback, instead of every instance being pulled or restarted.',
      types: [
        'Liveness: restart if wedged (deadlock, stuck event loop)',
        'Readiness: receive traffic only when able to serve',
        'Startup: grace period for slow initialization',
        'Shallow check: the process and port respond',
        'Deep check: probes dependencies (a database query)',
        'Load-balancer check with fail and pass thresholds',
      ],
      tradeoffs:
        'Deep checks catch more but tie every instance’s health to shared dependencies and load them (every instance querying the database every few seconds); shallow checks are cheap but pass while real requests fail. Aggressive thresholds eject instances after one slow response and cause flapping; lenient ones keep sending traffic to broken instances. Draining makes every deploy and scale-in slower.',
      phrase:
        'I’d keep liveness shallow so only wedged processes restart, gate traffic with readiness during warm-up and draining, and never fail a probe because a shared database is down.',
      hook: 'Alive is not ready.',
      tldr: 'Liveness restarts wedged processes and readiness controls traffic; keep shared dependencies out of both, and drain before stopping.',
      details: [
        'In the books: Xu’s load balancer stops routing to a server that goes offline and sends all traffic to the healthy one, and a pair of load balancers watch each other through heartbeats, the secondary taking over when the primary’s heartbeat stops (Xu’s Google Drive failure plan). Acing’s common GET /health endpoint may run a simple database query or report disk space, other endpoints’ status and application checks; a 4xx or 5xx response signals a production problem.',
        'Separate liveness, readiness and startup probes are orchestrator practice that Kubernetes popularized, not book material: a failed liveness probe restarts the container, a failed readiness probe removes the pod from the service’s endpoints without restarting it, and a startup probe holds off the other two until the app has booted.',
        'Restart storms: if liveness checks the database and the database stalls, every instance fails at once and restarts, then all of them reconnect together and add load to the struggling database; a degraded service becomes a dead one. Test only the process in liveness. Fail readiness for local problems (model not loaded, draining) and handle shared-dependency outages with timeouts, breakers and fallbacks, since pulling every instance just turns errors into an empty pool.',
        'Load-balancer checks: probe every few seconds, eject after several consecutive failures and readmit only after several passes, so a flapping server stays out, and combine active probes with passive tracking of real request errors.',
        'Graceful shutdown: on SIGTERM, fail readiness first, keep serving in-flight requests while the balancer stops sending new ones (connection draining, which Acing uses to retire hosts one at a time), then close connections and exit. Without it, every deploy and scale-in drops requests mid-flight.',
      ],
      quiz: {
        q: 'Each API instance’s liveness probe runs SELECT 1 against the shared primary database. What happens during a 40-second database failover?',
        choices: [
          'Instances leave the load balancer but keep running until the failover ends',
          'Nothing happens, since liveness probes only matter while a pod is starting',
          'Every instance fails liveness together and restarts, deepening the outage',
          'Only instances that had open connections to the old primary are restarted',
        ],
        answer: 2,
        why: 'A liveness failure means “restart me”, and a shared dependency fails the probe on every instance at once, so the whole fleet restarts and then reconnects together, adding load to the recovering database. Leaving rotation without a restart is what readiness does, liveness probes keep running after startup, and the query fails on every instance, not just some.',
      },
      refs: [
        { src: 'acing', ch: 2, sec: '2.2' },
        { src: 'xu1', ch: 1, sec: 'Load balancer' },
        { src: 'xu1', ch: 15, sec: 'Failure Handling' },
        { src: 'acing', ch: 7, sec: '7.7' },
      ],
    },
    {
      id: 'multi-region-dr',
      title: 'Multi-region deployment and disaster recovery',
      difficulty: 'hard',
      meaning:
        'Running a system in more than one geographic region so it survives the loss of a whole data center or region. Disaster-recovery planning sets two targets: RPO (recovery point objective), how much recent data you can afford to lose, and RTO (recovery time objective), how long recovery may take. Active-passive and active-active deployments are the two main shapes.',
      why: 'Whole data centers fail: power and network outages and natural disasters take out every replica placed there (Xu). Zone redundancy does not survive a regional event, and restoring from backups can take hours or days. RPO and RTO turn “be resilient” into a budget for replication mode, standby capacity and failover automation.',
      when: 'Availability targets beyond what one region can deliver, contractual or regulatory recovery requirements, a global user base that needs local latency, and data whose loss is unacceptable (payments, user content). Most internal tools stop at multiple zones plus backups.',
      example:
        'A payments platform runs active-passive across us-east and us-west. The us-east primary replicates asynchronously to us-west with about 1 s of lag, so its RPO is a few seconds of acknowledged writes, repaired afterwards by reconciliation against the PSP’s settlement files. On a regional outage, automation promotes the us-west database and GeoDNS moves traffic under a 60 s TTL; the drill-measured RTO is about 10 minutes, mostly detection, promotion and expiring DNS caches.',
      types: [
        'Backup and restore',
        'Pilot light (data replicated, servers off)',
        'Warm standby (scaled-down copy running)',
        'Multi-site active-active',
        'Active-passive with automated failover',
        'GeoDNS or global load balancing for redirection',
      ],
      tradeoffs:
        'Each step up costs more: idle standby capacity, cross-region transfer and failover drills. Synchronous cross-region replication gives RPO = 0 but adds an inter-region round trip of tens of milliseconds to every write; asynchronous replication keeps writes fast but loses the lag on failover. Active-active adds write conflicts (DDIA calls multi-leader replication dangerous territory), and DNS failover is bounded by TTLs and by resolvers that cache longer.',
      phrase:
        'I’d start from RPO and RTO: for payments, active-passive with asynchronous replication to a warm standby region, automated promotion, a short DNS TTL, and reconciliation to repair the seconds of writes we might lose.',
      hook: 'Lose how much, down how long?',
      tldr: 'Set RPO and RTO first, then choose backups, standby or active-active, knowing asynchronous replication loses its lag on failover.',
      details: [
        'Asynchronous replication means RPO > 0 (DDIA): a write the leader has confirmed but not yet replicated is lost if the leader dies, and failover usually discards the old leader’s unreplicated writes. RPO is roughly the replication lag at the moment of failure; RPO = 0 needs synchronous or quorum replication across regions, paying the inter-region round trip on every write.',
        'DR tiers (industry terms from cloud DR guidance, not the books), cheapest and slowest first: backup and restore (RPO = backup interval, RTO in hours); pilot light (data continuously replicated, application servers defined but off); warm standby (a scaled-down copy running, needing only scale-up); multi-site active-active (every region serves traffic, RTO near zero).',
        'Active-passive vs active-active (DDIA): with one leader, every write crosses to the leader’s data center and failover promotes a follower elsewhere; with a leader per data center, writes stay local and replicate asynchronously, and each site keeps running through another’s outage or a broken inter-site link, but concurrent writes to the same data must be resolved as conflicts. Keep strongly consistent data (balances, inventory) homed in one region per user or key even when the rest is active-active.',
        'Failover sequence: detect the regional failure, decide (automatically or with a human), promote the standby database, redirect traffic (Xu’s GeoDNS sends 100% to the healthy data center), and scale the survivor. Xu’s other challenges apply: a failed-over user must find their data there, and automated deployment must keep both sites identical. DNS redirection lags by the record’s TTL plus resolvers that cache longer, so keep failover records short (for example 60 s).',
        'Practice the failover: an untested DR plan is a guess. Run regional evacuation drills, measure the real RTO and data loss, and check capacity: with two regions, each needs headroom for double its normal load, because the survivor takes 100% of traffic.',
      ],
      quiz: {
        q: 'A team replicates its order database asynchronously from us-east to eu-west with a typical lag of 2 s, and promises “zero data loss” on regional failover. What is wrong with the promise?',
        choices: [
          'Writes acknowledged in the last couple of seconds may never reach eu-west',
          'Nothing, provided that failover is automated and completes within 2 s',
          'Zero loss requires active-active, since active-passive always loses data',
          'The promise holds as long as eu-west also takes nightly database backups',
        ],
        answer: 0,
        why: 'With asynchronous replication the primary acknowledges writes before eu-west has them, so the lag at the moment of failure, about 2 s of orders, is lost: RPO is greater than zero. Fast failover improves RTO, not RPO; active-active with asynchronous replication loses in-flight writes too; and nightly backups are hours older than the lost writes. Zero loss needs synchronous or quorum replication across regions.',
      },
      refs: [
        { src: 'xu1', ch: 1, sec: 'Data centers' },
        { src: 'ddia', ch: 5, sec: 'Use Cases for Multi-Leader Replication' },
        { src: 'ddia', ch: 5, sec: 'Synchronous Versus Asynchronous Replication' },
        { src: 'xu1', ch: 6, sec: 'Handling data center outage' },
      ],
    },
  ],
};
