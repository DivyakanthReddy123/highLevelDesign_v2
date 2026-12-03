/** Module 10 — Messaging & Streaming. Queues, pub/sub and partitioned logs; delivery guarantees; outbox, CDC and event sourcing; batch and stream processing in event time. */
export default {
  id: 'messaging-streaming',
  title: 'Messaging & Streaming',
  summary: 'Decouple services with queues and logs, deliver events reliably, and process streams correctly in time.',
  cards: [
    {
      id: 'message-queues',
      title: 'Message queues and asynchronous processing',
      difficulty: 'easy',
      meaning:
        'A message queue is a durable buffer between services: producers append messages describing work or events and return immediately, and consumers fetch and process them at their own pace. The two sides no longer need to be up, fast or scaled at the same time.',
      why: 'Doing slow or failure-prone work inside a user request ties its latency and availability to the slowest dependency, and a traffic spike overloads every service in the chain at once. A queue absorbs the spike, lets each side scale independently, and lets failed work be retried instead of lost.',
      when: 'Work the user does not need to wait for: image and video processing, email and push notifications, search indexing, analytics ingestion, calls to rate-limited third parties. Also when writes are bursty (a flash sale) and downstream capacity should be sized for the average rather than the peak.',
      example:
        'Xu’s photo app: web servers publish crop, sharpen and blur jobs to a queue, and photo-processing workers pull and run them asynchronously, so an upload returns as soon as its job is enqueued. If a sale pushes uploads to 5,000 jobs/s while 50 workers handle 2,000/s, the backlog grows by 3,000 a second until workers are added; when the queue sits empty, workers are removed.',
      types: [
        'Work queue with competing consumers',
        'Pub/sub topic (fan-out)',
        'Log-based broker (Kafka, Amazon Kinesis)',
        'Delayed or scheduled delivery queue',
        'Dead-letter queue for messages that keep failing',
      ],
      tradeoffs:
        'Asynchrony makes results eventually consistent: users may not see the effect for seconds or longer, and failures surface later, away from the request that caused them. The broker is one more system to run and monitor, consumers must tolerate redelivered and reordered messages, and an unbounded backlog can hide an outage until it is hours deep.',
      phrase:
        'Image processing doesn’t need to block the upload, so I’d enqueue a job and return immediately; workers scale with queue depth, and I’d alert on consumer lag and the age of the oldest message.',
      hook: 'Accept now, process later.',
      tldr: 'Put a durable queue between the request and the work so each side scales and fails independently.',
      details: [
        'Xu Vol. 2’s list of benefits: decoupling (components change independently), independent scaling of producers and consumers, availability (one side keeps working while the other is down) and performance (neither side waits for the other).',
        'DDIA’s first question for any messaging system: what happens when producers outpace consumers? It can drop messages, buffer them in a queue, or apply backpressure by blocking producers, as TCP and Unix pipes do. If it buffers, ask what happens as the queue grows: does the broker run out of memory, or spill to disk and slow down?',
        'DDIA’s second question: what is lost when a node crashes? Durability needs writing to disk, replication or both, which costs throughput and latency. Losing an occasional metrics sample may be fine; losing events that are counted or billed is not.',
        'Size consumers from rates: the backlog grows at the arrival rate minus the service rate, so consumers must keep up with the sustained average while the queue absorbs peaks. Watch queue depth, consumer lag and the age of the oldest message, and move messages that keep failing to a dead-letter queue instead of retrying them forever.',
        'Most brokers deliver at least once: a consumer that crashes after processing but before acknowledging receives the message again, so consumers must be idempotent. When several consumers share one queue, redelivery after a crash also reorders messages.',
      ],
      quiz: {
        q: 'A signup endpoint sends a welcome email through a third-party provider inside the request. During the provider’s slow periods, signup p99 jumps from 300 ms to 8 s and some signups time out. What is the best change?',
        choices: [
          'Raise the request timeout so signups wait for the provider to answer',
          'Enqueue an email job after the signup commits and let workers send it',
          'Add more web servers so slow provider calls cannot exhaust the threads',
          'Cache the provider’s responses so repeated emails skip the network call',
        ],
        answer: 1,
        why: 'The user does not need to wait for the email, so the request should only record the work: a durable job enqueued after the signup commits decouples signup latency from the provider, and workers retry failed sends. A longer timeout keeps users waiting, more web servers still hold every request for 8 s, and sending an email is not a cacheable read.',
      },
      refs: [
        { src: 'xu1', ch: 1, sec: 'Message queue' },
        { src: 'ddia', ch: 11, sec: 'Messaging Systems' },
        { src: 'xu2', ch: 4 },
        { src: 'acing', ch: 5, sec: '5.1' },
      ],
    },
    {
      id: 'queue-pubsub-log',
      title: 'Queues, pub/sub and logs',
      difficulty: 'medium',
      meaning:
        'Three ways to hand messages to consumers. A point-to-point work queue gives each message to one of several consumers and deletes it once acknowledged; pub/sub gives every subscriber its own copy; a log-based broker appends messages to partitioned, durable logs that consumers read by offset and can read again later.',
      why: 'Each model answers “who consumes this, and can they read it again?” differently. A work queue where three services need every event, or a log where individual jobs need per-message retries and priorities, leads to missing consumers or complex workarounds.',
      when: 'Work queue: jobs that any one worker can do and that are slow or uneven (transcoding, emails). Pub/sub: one event, several independent reactions (OrderPlaced triggers email, inventory and analytics). Log: high-throughput streams that need per-key order, replay, new consumers reading history, or CDC.',
      example:
        'OrderPlaced goes to a Kafka topic partitioned by order_id: billing, email and analytics each run their own consumer group and read every event, and a fraud model added next month replays the last 7 days. Thumbnail jobs go to RabbitMQ instead, where any free worker takes the next job and a crashed worker’s job is redelivered to another.',
      types: [
        'Point-to-point work queue (RabbitMQ, SQS, JMS shared subscription)',
        'Pub/sub fan-out (JMS topics, AMQP exchange bindings)',
        'Log-based broker (Kafka, Amazon Kinesis)',
        'Consumer groups: fan-out across groups, load balancing within one',
        'Brokerless messaging (ZeroMQ, UDP multicast, webhooks)',
      ],
      tradeoffs:
        'Work queues balance load per message and support per-message acknowledgments and priorities, but acknowledged messages are gone, so nothing can be replayed, and redelivery reorders. Logs give replay, per-partition order and cheap fan-out, but parallelism is capped by the partition count and one slow message blocks its whole partition. Pub/sub on a traditional broker keeps a queue per subscriber, which piles up while that subscriber is down.',
      phrase:
        'Three services react to OrderPlaced and we’ll want to replay it, so I’d publish to a Kafka topic keyed by order ID; one-off thumbnail jobs go to a simple work queue.',
      hook: 'Who reads it, and can they reread it?',
      tldr: 'Queues share work, pub/sub copies each event to every subscriber, and logs keep ordered history to replay.',
      details: [
        'DDIA’s two patterns: load balancing (each message to one consumer, for expensive work) and fan-out (each message to every consumer). Combine them by giving each consuming service its own group: every group sees every message, and within a group each message goes to one member.',
        'In AMQP and JMS brokers, acknowledging a message deletes it, so a new consumer sees only messages sent after it subscribed. With load balancing, redelivery reorders: if consumer 2 crashes while processing m3 and consumer 1 is handling m4, consumer 1 ends up processing m4, m3, m5 (DDIA).',
        'In a log, reading deletes nothing: each consumer group keeps its own offset, so fan-out is free, a consumer can rewind to reprocess, and a slow or crashed consumer affects only itself. The cost is coarse load balancing: each partition goes to one member of a group, so a group can use at most as many consumers as there are partitions.',
        'Acing’s Kafka vs RabbitMQ: Kafka is more complex to run but replicates for durability, keeps events after consumption (7 days by default) and has no message priorities; RabbitMQ is simple to set up and supports AMQP priorities but removes messages on dequeue, although RabbitMQ 3.9 added streams. Acing’s advice: use RabbitMQ if it suffices, or the organization’s shared Kafka.',
        'DDIA’s rule of thumb: when messages are expensive to process, parallelism is wanted per message and order matters little, a JMS or AMQP broker fits; when throughput is high, each message is quick to process and order matters, a log fits.',
      ],
      quiz: {
        q: 'Order events must reach billing, email and a fraud model that the team will retrain by reprocessing the last two weeks of orders. Which messaging setup fits?',
        choices: [
          'One RabbitMQ work queue that all three services consume from',
          'Three RabbitMQ queues, one per service, each copying every event',
          'Direct HTTP webhooks from the order service to each consumer',
          'A Kafka topic with a consumer group per service and two weeks of retention',
        ],
        answer: 3,
        why: 'Each service needs every event, which a consumer group per service provides, and the fraud model needs history, which only a retained log offers: it resets its offset two weeks back. A shared work queue gives each event to only one service, per-service queues delete messages once acknowledged so nothing can be replayed, and webhooks lose events whenever a consumer is down.',
      },
      refs: [
        { src: 'ddia', ch: 11, sec: 'Messaging Systems' },
        { src: 'ddia', ch: 11, sec: 'Partitioned Logs' },
        { src: 'acing', ch: 4, sec: '4.6' },
        { src: 'xu2', ch: 4, sec: 'Messaging models' },
      ],
    },
    {
      id: 'partitioned-log',
      title: 'Partitioned logs (the Kafka model)',
      difficulty: 'medium',
      meaning:
        'A log-based broker stores each topic as several partitions, each an append-only sequence of messages numbered by offset. Producers append to a partition chosen by the message key; messages are totally ordered within a partition but not across partitions; consumers read sequentially and record the offset they have reached.',
      why: 'Writing every message to disk sequentially gives database-like durability and replay at messaging throughput: partitions spread a topic over many machines, and DDIA notes that such brokers reach millions of messages per second. Per-key order survives because a key always maps to the same partition.',
      when: 'Event pipelines, activity tracking, metrics and log aggregation, CDC streams, event sourcing, and any feed that several consumers read at their own pace or that must be replayed. Choose the partition key from the order you need: all events for one order, account or device in one partition.',
      example:
        'A payments topic has 12 partitions keyed by account_id, so all events for one account stay in order on one partition. Each partition is a directory of segment files; producers send batches, the partition leader appends them, followers copy them, and segments older than 7 days are deleted. A consumer that resets its offset to yesterday reprocesses one day of events without affecting other consumers.',
      types: [
        'Topic and partitions (the unit of order and parallelism)',
        'Offsets (a consumer’s position within a partition)',
        'Segment files with time- or size-based retention',
        'Log compaction (latest value per key)',
        'Leader and follower replicas with an in-sync replica set',
      ],
      tradeoffs:
        'Order holds only within a partition, so ordering across keys forces a single partition and gives up parallelism. A skewed key creates a hot partition, changing the partition count remaps keys, and retained history costs disk. Waiting for all in-sync replicas adds latency to every write, while weaker acknowledgments risk losing recent messages when a leader fails.',
      phrase:
        'I’d key the topic by account ID so each account’s events stay ordered within one partition, size partitions for peak consumer parallelism, and keep a week of retention so consumers can replay.',
      hook: 'Append once, read many times.',
      tldr: 'Topics are partitioned append-only logs: per-key order, offsets as positions, and retention as a large replayable buffer.',
      details: [
        'Retention is a bounded buffer: segments past the time or size limit are deleted, and a consumer that falls behind them misses those messages. DDIA’s estimate: a 6 TB disk written at 150 MB/s fills in about 11 hours, and since deployments rarely use the full write bandwidth, logs typically hold days or weeks of messages. Throughput does not depend on retention, because every message is written to disk anyway.',
        'Xu Vol. 2’s storage: each partition is a write-ahead log split into segments; only the active segment takes appends, older segments serve reads and are truncated by retention. Sequential access lets disks in a RAID configuration sustain several hundred MB/s, and the operating system’s page cache serves recent reads from memory.',
        'Batching everywhere: producers buffer messages and send larger batches, brokers write them together, and consumers fetch in batches. Bigger batches raise throughput and latency together, so batch size is tuned per use case. The partition is hash(key) % numPartitions, or random when a message has no key.',
        'Replication (Xu Vol. 2): producers write to the partition leader, followers pull from it, and the in-sync replica set (ISR) holds the replicas within the configured lag. A message is committed once every ISR member has it; with ACK=all the producer waits for that, with ACK=1 only for the leader, and with ACK=0 for nothing.',
        'Log compaction keeps only the latest message per key, with a null value as a tombstone, so a compacted topic holds a full copy of current state that a new consumer can rebuild from offset 0 (DDIA). Adding partitions later remaps keys to new partitions, so Xu recommends allocating enough partitions up front.',
      ],
      quiz: {
        q: 'A ledger service must process every event for an account in order, at 50,000 events/s across 2 million accounts. How should the topic be laid out?',
        choices: [
          'Partition by account_id across many partitions, one consumer per partition',
          'Use one partition for the whole topic so all events are totally ordered',
          'Spread events round-robin over partitions and sort them at the consumer',
          'Partition by event type so each consumer handles one kind of event',
        ],
        answer: 0,
        why: 'Order is needed per account, and keying by account_id puts each account’s events in one partition, where order is guaranteed, while 2 million accounts spread the load over many partitions and consumers. A single partition gives a total order nobody needs and caps throughput at one consumer, round-robin scatters an account’s events so the consumer never knows it has them all, and partitioning by type splits one account’s events across partitions.',
      },
      refs: [
        { src: 'ddia', ch: 11, sec: 'Partitioned Logs' },
        { src: 'xu2', ch: 4, sec: 'Data storage' },
        { src: 'xu2', ch: 4, sec: 'In-sync replicas' },
        { src: 'ddia', ch: 11, sec: 'Change Data Capture' },
      ],
    },
    {
      id: 'consumer-groups',
      title: 'Consumer groups, offsets and rebalancing',
      difficulty: 'medium',
      meaning:
        'A consumer group is the set of instances of one logical consumer sharing a topic: each partition is assigned to exactly one member, so members split the load, while each separate group receives the whole stream. Every group stores its own committed offset per partition, and partitions are reassigned (rebalanced) when members join, leave or fail.',
      why: 'It lets one service scale horizontally without processing a message twice within the group, lets other services read the same stream independently, and lets a replacement instance resume where a failed one stopped by reading the committed offset.',
      when: 'Any service consuming a partitioned log: scale out by adding members up to the partition count, give each independent service its own group, and plan for rebalances during deploys, autoscaling and crashes.',
      example:
        'A notifications topic has 12 partitions. The email service runs a group of 6 consumers with 2 partitions each, and analytics runs its own group of 3 that also sees every message. Scaling email to 12 consumers gives each one partition; a 13th would sit idle. When a consumer crashes, the coordinator notices the missing heartbeats and hands its partitions to the others, which resume from the committed offsets.',
      types: [
        'Partition assignment within a group',
        'Independent groups per consuming service',
        'Committed offsets per group and partition',
        'Rebalance on join, leave or missed heartbeats',
        'Pull with long polling vs broker push',
      ],
      tradeoffs:
        'Parallelism within a group is capped by the partition count, and adding partitions later remaps keys. Rebalances pause consumption, and Xu notes they can take minutes with hundreds of consumers. Committing offsets after processing means reprocessing after a failure, committing before means possible loss, and one lagging partition can hide behind a healthy group average.',
      phrase:
        'Each service gets its own consumer group; within it, partitions cap parallelism, so I’d create enough partitions up front, commit offsets after processing, and alert on per-partition lag.',
      hook: 'Partitions are the unit of parallelism.',
      tldr: 'Members of a group split the partitions, separate groups each get everything, and committed offsets make failover resumable.',
      details: [
        'Xu Vol. 2’s rebalancing: consumers send heartbeats to a coordinator. When one joins, leaves or stops sending heartbeats, the coordinator asks all members to rejoin and picks one as group leader; the leader computes the partition plan, and each member receives its partitions through the coordinator before consuming again.',
        'Why consumers pull (Xu Vol. 2): with push, a broker can overwhelm a consumer that falls behind; with pull, consumers control their rate, scale out or simply catch up, and fetch everything after their offset in large batches. Empty polls waste resources, so brokers support long polling. Acing makes the same case for pull.',
        'Commit after processing: in Xu’s example group-1 has committed offset 6, meaning everything up to offset 6 is done, so a replacement consumer resumes at 7. Committing only after processing means a crash between processing and commit replays some messages (at-least-once), which consumers must tolerate.',
        'Monitor lag per partition, not the group average: one hot key can leave a single partition hours behind while the rest are current. Xu also advises adding consumers off-peak, because rebalancing hundreds of consumers can take a few minutes, and splitting a busy topic by region or business line so each group rebalances faster.',
        'Order survives scaling only per partition: a partition is read by one member at a time, single-threaded, which DDIA recommends; spreading one partition’s messages over a thread pool complicates offset management. To go faster, add partitions rather than threads.',
      ],
      quiz: {
        q: 'A topic has 8 partitions and its consumer group has 8 members, but lag keeps growing. The team scales the group to 16 members. What happens?',
        choices: [
          'Lag halves, since each member now handles half as many messages',
          'Each partition is split between two members, doubling throughput',
          'Eight members get partitions and eight sit idle, so lag barely changes',
          'All 16 members read every partition, so each message is processed twice',
        ],
        answer: 2,
        why: 'Within one group each partition is assigned to exactly one member, so 8 partitions keep at most 8 members busy and the other 8 wait for a failure, while the rebalance itself briefly pauses consumption. Partitions are never split between members of a group, and every message is read twice only by a second group. To scale, add partitions (planning for key remapping) or make each message cheaper to process.',
      },
      refs: [
        { src: 'xu2', ch: 4, sec: 'Consumer group' },
        { src: 'xu2', ch: 4, sec: 'Consumer rebalancing' },
        { src: 'ddia', ch: 11, sec: 'Partitioned Logs' },
        { src: 'acing', ch: 4, sec: '4.6' },
      ],
    },
    {
      id: 'delivery-semantics',
      title: 'Delivery semantics',
      difficulty: 'hard',
      meaning:
        'The guarantee a messaging pipeline gives when producers, brokers or consumers fail: at-most-once (a message may be lost, never repeated), at-least-once (never lost, possibly repeated) or exactly-once (each message’s effect appears once). Exactly-once comes from deduplication, idempotent effects or transactions, not from delivering a message exactly once over the network.',
      why: 'A crash between doing work and recording that it was done leaves the system unsure whether to redo it. The chosen semantic decides whether that uncertainty turns into lost events, which undercount billing and drop notifications, or duplicates, which double-charge and double-count unless consumers detect them.',
      when: 'Every asynchronous pipeline: metrics and logs can accept at-most-once, most business events use at-least-once with idempotent consumers, and billing, payments and ad-click aggregation need exactly-once effects. State the choice, and how it is achieved, in the design.',
      example:
        'Xu’s ad-click aggregator reads Kafka offsets 100 to 110, sends the aggregated counts downstream and crashes before committing offset 110; its replacement starts again at 100 and counts those clicks twice. Saving the offset before sending loses them instead. Xu’s fix makes sending the result and saving the offset a single distributed transaction.',
      types: [
        'At-most-once (ACK=0, commit before processing)',
        'At-least-once (ACK=1 or all with retries, commit after processing)',
        'Exactly-once inside a framework (microbatches, checkpoints)',
        'Exactly-once effects via idempotent writes or dedup keys',
        'Atomic commit of output and offset (transactions)',
      ],
      tradeoffs:
        'At-most-once is cheapest and fastest but silently loses data. At-least-once never loses acknowledged data but costs retries, duplicate handling and stored idempotency keys. Exactly-once effects cost the most: transactions add latency and coordination, idempotence needs deterministic processing and stored offsets or keys, and neither extends automatically to third-party APIs.',
      phrase:
        'I’d run the pipeline at-least-once, with producers retrying under ACK=all and consumers committing offsets after processing, and make the ledger write idempotent with the event ID as a unique key.',
      hook: 'Lose it, repeat it, or dedupe it.',
      tldr: 'Networks force a choice between loss and duplicates; exactly-once is at-least-once plus idempotent or transactional effects.',
      details: [
        'How each is built (Xu Vol. 2): at-most-once sends with ACK=0 and no retries, and the consumer commits its offset before processing, so a crash skips the message. At-least-once sends with ACK=1 or ACK=all, retries on failure or timeout, and commits only after processing, so a crash after processing but before the commit replays the message.',
        'Producer acknowledgments: ACK=all waits for every in-sync replica, the strongest durability at the latency of the slowest one; ACK=1 returns once the leader has persisted the message, so a leader failure before replication loses it; ACK=0 does not wait at all, which suits high-volume metrics or logs where occasional loss is acceptable.',
        'Inside a stream processor, microbatching (Spark Streaming, batches of about a second) and checkpointing (Flink) give exactly-once results by discarding partial output and replaying from the last checkpoint. Once output leaves the framework (a database write, an email, a message to another broker), a retry repeats the side effect unless it is idempotent or committed atomically with the offset (DDIA).',
        'Idempotence (DDIA): setting a key to a value is idempotent, incrementing a counter is not. Store the offset of the last applied message with the value and skip any message at or below it, or give each message a unique ID enforced by a unique constraint, as Xu suggests. This assumes replay in the same order, deterministic processing and fencing of a zombie consumer.',
        'Exactly-once is expensive, so reserve it for places where duplicates matter and downstream cannot dedupe. Xu Vol. 2 recommends it for ad-click aggregation, where a few percent of error can mean millions of dollars; DDIA calls the guarantee effectively-once, because records may be processed more than once while the visible effect happens once.',
      ],
      quiz: {
        q: 'A consumer reads payment events from Kafka, charges a card through a third-party API, then commits the offset. It crashes after the charge succeeds but before the commit. What happens, and what is the fix?',
        choices: [
          'The event is skipped on restart; switch the producer to ACK=all',
          'The card is charged again on restart; send the event ID as an idempotency key',
          'Nothing goes wrong, since Kafka’s exactly-once mode blocks the second charge',
          'The broker deleted the event on delivery, so nothing is reprocessed at all',
        ],
        answer: 1,
        why: 'The offset was never committed, so the replacement consumer resumes before the event and charges again: at-least-once delivery. The charge must become idempotent, for example by sending the event ID as the provider’s idempotency key or recording it before charging. Producer acks govern loss between producer and broker, Kafka’s transactions cover Kafka’s own writes and offsets but not an external API, and a log does not delete consumed events.',
      },
      refs: [
        { src: 'xu2', ch: 4, sec: 'Data delivery semantics' },
        { src: 'ddia', ch: 11, sec: 'Fault Tolerance' },
        { src: 'xu2', ch: 6, sec: 'Delivery guarantees' },
        { src: 'xu2', ch: 4, sec: 'In-sync replicas' },
      ],
    },
    {
      id: 'transactional-outbox',
      title: 'Transactional outbox',
      difficulty: 'hard',
      meaning:
        'A pattern for publishing events reliably from a service that owns a database: in the same local transaction as the business change, insert the event into an outbox table; a separate relay reads committed outbox rows, by polling or by tailing the database log, and publishes them to the broker, retrying until each is acknowledged.',
      why: 'Writing to the database and then publishing to a broker is a dual write: a crash between the two, or a failed publish, leaves the systems permanently disagreeing, and concurrent dual writes can land in a different order in each system (DDIA). Committing the event with the data makes it exactly as durable as the change it describes, without a distributed transaction.',
      when: 'Whenever a state change must trigger messages to other services: order placed starts payment, inventory and email; account closed starts downstream cleanup. Especially in microservices where each service owns its database and sagas chain steps through events.',
      example:
        'The order service runs INSERT INTO orders … and INSERT INTO outbox (event_id, order_id, type, payload) in one PostgreSQL transaction. A relay polls every 100 ms for unpublished rows in id order, publishes them to Kafka keyed by order_id and marks them sent. If it crashes after publishing but before marking, the event is published twice, and consumers drop the duplicate by event_id.',
      types: [
        'Outbox table written in the business transaction',
        'Polling publisher (relay queries unpublished rows)',
        'Transaction log tailing (CDC on the outbox table, such as Debezium)',
        'Idempotent consumer or inbox table (dedupe by event ID)',
        'Cleanup job for published outbox rows',
      ],
      tradeoffs:
        'The outbox adds a table, a relay process and publication lag (the polling interval or CDC delay). Publication is at-least-once, so every consumer needs deduplication. Polling adds steady query load and can reorder events across parallel relays; log tailing is faster but ties the relay to the database’s log format and adds CDC infrastructure. Published rows must be pruned.',
      phrase:
        'Instead of a dual write, I’d insert the event into an outbox table in the same transaction as the order, have a relay publish it to Kafka, and dedupe on event ID downstream.',
      hook: 'Commit the event with the data.',
      tldr: 'Write the event in the same transaction as the change, publish it afterward, and let consumers dedupe.',
      details: [
        'DDIA’s two failure modes of dual writes: a race, in which client 1 sets X = A and client 2 sets X = B, and the database ends with B while the search index ends with A, with nobody noticing; and partial failure, in which one write succeeds and the other fails. Making both succeed or fail together is atomic commit, which is expensive across different systems.',
        'The relay can poll (select unpublished rows in id order, publish, mark them sent) or tail the transaction log, the transaction log tailing pattern Acing cites from Richardson’s Microservices Patterns, using a CDC tool such as Debezium. Tailing avoids query load and preserves commit order, at the cost of running CDC infrastructure.',
        'Publication is at-least-once: a relay that crashes after publishing but before marking a row publishes it again, and Acing notes that transaction log miners can emit duplicates too. Consumers record processed event IDs (an inbox table) in the same transaction as their own state change, or make the effect idempotent.',
        'Ordering: publish in commit order and key messages by aggregate ID, so all events for one order land in one partition in sequence. Several relay instances polling in parallel can reorder events, so run one relay per shard or use log tailing.',
        'The outbox gives a service the guarantee CDC gives a database: the database is the source of truth, and events are derived from committed changes. The difference is that the outbox carries deliberately designed domain events instead of raw row changes, so the internal schema can change without breaking consumers.',
      ],
      quiz: {
        q: 'An order service commits the order to PostgreSQL and then publishes OrderPlaced to Kafka. Occasionally an order exists but payment never starts. Which change fixes this without a distributed transaction?',
        choices: [
          'Write the event to an outbox table in the order transaction and relay it',
          'Publish OrderPlaced to Kafka first, then commit the order to PostgreSQL',
          'Retry the Kafka publish up to three times before giving up on it',
          'Wrap the database commit and the publish in a two-phase commit',
        ],
        answer: 0,
        why: 'The outbox row commits atomically with the order, so an order cannot exist without its event, and the relay retries until Kafka acknowledges, with consumers deduplicating repeats. Publishing first creates the opposite inconsistency, an event for an order that never committed; retries cannot help when the service crashes between commit and publish; and two-phase commit is the distributed transaction the question rules out, which brokers and databases rarely support together.',
      },
      refs: [
        { src: 'ddia', ch: 11, sec: 'Keeping Systems in Sync' },
        { src: 'acing', ch: 5, sec: '5.3' },
        { src: 'ddia', ch: 11, sec: 'Change Data Capture' },
      ],
    },
    {
      id: 'change-data-capture',
      title: 'Change data capture',
      difficulty: 'hard',
      meaning:
        'Change data capture (CDC) observes every change committed to a database, usually by reading its replication log, and publishes the changes in commit order as a stream for other systems. The database stays the system of record, and search indexes, caches and warehouses become followers derived from it.',
      why: 'Applications that update a database and then separately update a search index or cache (dual writes) eventually diverge through races and partial failures. Reading the log the database already writes captures every committed change in the order it happened, without changing application code.',
      when: 'Keeping derived systems in sync: search indexes, caches, analytics warehouses, materialized views and microservice read models; migrating data between stores without downtime; and producing event streams from legacy databases that cannot publish events themselves.',
      example:
        'Debezium reads the MySQL binlog of a products database and writes one change event per row to a Kafka topic keyed by product_id, with log compaction enabled. Elasticsearch, a cache invalidator and the warehouse loader each consume it, and a new recommendations index is built by reading the compacted topic from offset 0 instead of snapshotting MySQL again.',
      types: [
        'Log-based CDC (binlog, WAL and oplog readers)',
        'Trigger-based CDC (changelog table)',
        'Polling on an updated_at column',
        'Initial snapshot plus log position',
        'Compacted change topics (latest row per key)',
        'Native change streams (DynamoDB Streams)',
      ],
      tradeoffs:
        'CDC is asynchronous, so derived systems lag and every replication-lag anomaly applies to them. Consumers see low-level row changes tied to the internal schema, so a column rename can break them and schema changes need explicit handling. Log readers depend on database-specific formats and permissions, add a pipeline to operate, and may emit duplicates.',
      phrase:
        'I’d keep MySQL as the source of truth and feed Elasticsearch from its binlog with Debezium into a compacted Kafka topic, instead of dual-writing from the application.',
      hook: 'One leader, many derived followers.',
      tldr: 'Stream the database’s own log of committed changes to keep every derived system in sync, in order.',
      details: [
        'Tools DDIA names: Bottled Water decodes PostgreSQL’s write-ahead log, Maxwell and Debezium parse the MySQL binlog, Mongoriver reads MongoDB’s oplog, GoldenGate covers Oracle, and LinkedIn’s Databus, Facebook’s Wormhole and Yahoo!’s Sherpa run CDC at large scale. Acing adds DynamoDB Streams and the Eventuate CDC service.',
        'Triggers can copy every change into a changelog table, but DDIA calls them fragile and costly in performance; parsing the replication log is more robust but must cope with schema changes. Because the source database does not wait for consumers, a slow consumer does not slow it down, at the price of lag.',
        'Bootstrapping: a new full-text index needs every row, not just recent changes, so start from a consistent snapshot that corresponds to a known position in the change log, then apply changes from that position. Some CDC tools integrate the snapshot; others leave it as a manual step.',
        'Log compaction keeps the most recent event per primary key, with a null value as a tombstone that deletes the key, so a compacted topic’s size depends on the current data rather than on write history, and any new consumer can rebuild a full copy from offset 0 without touching the source database.',
        'CDC vs event sourcing (Acing 5.4): in CDC the publisher’s database is the source of truth and events are row-level changes; in event sourcing the event log is the source of truth and events are fine-grained domain actions. They combine well: event sourcing inside a service, CDC to propagate its changes to other services.',
      ],
      quiz: {
        q: 'A team adds a new search index for a 2-billion-row products table whose changes already stream to Kafka with 7-day retention. How should the index be populated?',
        choices: [
          'Replay the topic from its oldest offset, since it holds every change',
          'Dual-write new changes from the app and backfill old rows with a script',
          'Have the indexer poll the table for rows with a recent updated_at value',
          'Take a consistent snapshot tied to a log position, then apply changes from it',
        ],
        answer: 3,
        why: 'Seven days of changes miss every product not modified that week, so the index needs a full copy taken at a known log position, after which applying changes from that position loses nothing and applies nothing twice. A compacted topic would also work, but this one only has time-based retention. Dual writes reintroduce races and partial failures, and polling updated_at misses deletes and costs repeated scans.',
      },
      refs: [
        { src: 'ddia', ch: 11, sec: 'Change Data Capture' },
        { src: 'acing', ch: 5, sec: '5.4' },
        { src: 'acing', ch: 5, sec: '5.3' },
        { src: 'ddia', ch: 11, sec: 'Keeping Systems in Sync' },
      ],
    },
    {
      id: 'event-sourcing-cqrs',
      title: 'Event sourcing and CQRS',
      difficulty: 'hard',
      meaning:
        'Event sourcing stores every change as an immutable event in an append-only log that is the source of truth; current state is derived by replaying events, with snapshots to avoid replaying from the start. CQRS (command query responsibility segregation) separates that write model from one or more read models, built from the event stream and shaped for queries.',
      why: 'A row updated in place records only the latest state, so why a value changed, and what it was last Tuesday, are lost. Keeping the events makes state reproducible and auditable, lets you fix a bug and recompute, and lets new read views be built from history without migrating the write store.',
      when: 'Domains where history and auditability are the product: ledgers, wallets and payments, order lifecycles, inventory and workflows, and systems with several very different read patterns over the same writes. Usually not for simple CRUD data, where it adds cost without benefit.',
      example:
        'Xu’s digital wallet: the command “transfer $1 from A to C” is read in order from a Kafka command queue; the state machine checks A’s balance and, if it suffices, emits two events, A: −$1 and C: +$1, which are applied to the balance state. Replaying the same events always yields the same balances, a snapshot at 00:00 serves the finance team, and read-only state machines build query views that lag slightly.',
      types: [
        'Command (an intention that may be rejected)',
        'Event (a validated fact, named in the past tense)',
        'Deterministic state machine (validate, then apply)',
        'Snapshots of derived state',
        'CQRS read models (projections)',
        'Event store (Kafka, Event Store, an append-only table)',
      ],
      tradeoffs:
        'Events must stay readable forever, so their schemas need versioning; logs and replay time grow with history; read models are eventually consistent, so users may not see their own writes; and deleting personal data from an immutable log means rewriting history. Debugging spans the log, the state machine and every projection.',
      phrase:
        'For the wallet I’d validate each transfer command, append the resulting debit and credit events to a replicated log as the source of truth, and serve balances from CQRS read models that may lag.',
      hook: 'Store the story, derive the state.',
      tldr: 'Append validated events as the source of truth, derive state by deterministic replay, and serve queries from separate read models.',
      details: [
        'Commands vs events: a command is an intention that may fail validation (insufficient funds, seat taken); once validated it produces events, facts that consumers are not allowed to reject. Validation must therefore happen synchronously before the event is written, for example in a serializable transaction, or the request is split into a tentative event and a later confirmation (DDIA).',
        'Determinism (Xu Vol. 2): commands may involve randomness or I/O, and one command can yield zero or more events, but applying events must be deterministic so that replay always rebuilds the same state. That is why Xu replicates the event list, not the commands, with Raft: state and snapshots can always be regenerated from the events.',
        'Reproducibility answers an auditor’s questions: the balance at any past moment (replay up to it), whether current balances are right (recompute them from the events), and whether new code is correct (run old and new versions over the same events and compare). Reconciling against bank statements only shows that a discrepancy exists, not how it arose.',
        'CQRS: the write side appends events, and any number of read-only consumers build views (a balance table, a search index, a per-day audit view), each denormalized for its queries. Views lag the log, so a user can write and then read stale data; DDIA’s remedies are updating the view in the same transaction as the append, or the read-your-writes techniques used with replicas.',
        'Costs (Acing 5.2, DDIA): event stores, replay, versioning and schema evolution add complexity, storage grows, and replay slows as logs grow. Unlike CDC, events express intent rather than full row state, so the log cannot be compacted to the latest value per key. Privacy rules can still force deleting events, which means rewriting history; Datomic calls this excision.',
      ],
      quiz: {
        q: 'An event-sourced wallet receives the command “transfer $50 from A to B” while A’s balance is $30. What should happen?',
        choices: [
          'Write a TransferFailed event and let consumers roll back the debit',
          'Append both events and let a later reconciliation job fix the balance',
          'Reject the command during validation, so no transfer events are written',
          'Append the debit event and have the balance projection clamp it at zero',
        ],
        answer: 2,
        why: 'Events are validated facts that consumers cannot reject, so validation happens on the command, before anything is appended: insufficient funds means no transfer events at all, though the rejection itself can be logged. Writing the transfer and repairing it later puts an invalid fact into the source of truth, a projection that clamps the balance makes replay disagree with the events, and rolling back a debit implies the debit was already recorded as a fact.',
      },
      refs: [
        { src: 'ddia', ch: 11, sec: 'Event Sourcing' },
        { src: 'xu2', ch: 12, sec: 'Event sourcing' },
        { src: 'ddia', ch: 11, sec: 'State, Streams, and Immutability' },
        { src: 'acing', ch: 5, sec: '5.2' },
      ],
    },
    {
      id: 'batch-vs-stream',
      title: 'Batch vs stream processing; Lambda and Kappa',
      difficulty: 'medium',
      meaning:
        'Batch processing runs a job over a bounded, complete input, such as one day of logs, and writes a new output; stream processing handles an unbounded input continuously, event by event, with results seconds behind. The Lambda architecture runs both paths side by side; Kappa runs a single streaming path and recomputes history by replaying the log.',
      why: 'Freshness and correctness pull in different directions: batch jobs see complete data and are easy to rerun but deliver results hours late, while streams are fresh but must cope with late data, failures mid-stream and state. The architecture decides how many codebases you maintain and how you recompute after a bug.',
      when: 'Batch: nightly reports, billing runs, rebuilding search indexes or ML features, backfills and reconciliation. Streaming: fraud signals, real-time dashboards, alerting, counters and feeds. Lambda or Kappa when a system needs fresh results and the ability to recompute history.',
      example:
        'Acing’s top-10 products dashboard (Lambda): a streaming pipeline writes approximate recent counts to speed_table, a batch job over HDFS writes exact counts to batch_table, and a top_1000 view takes as much as it can from the batch table and fills the gaps from the speed table. Xu’s ad-click aggregator (Kappa) has one streaming aggregation service; after a bug, a recalculation service replays raw clicks through a separate instance of it.',
      types: [
        'MapReduce (map, shuffle by key, reduce)',
        'Dataflow engines (Spark, Tez, Flink)',
        'Stream processors (Flink, Kafka Streams, Spark Streaming)',
        'Lambda architecture (batch layer plus speed layer)',
        'Kappa architecture (one streaming path, replay to recompute)',
      ],
      tradeoffs:
        'Lambda gives fast approximate results plus exact batch corrections, but every computation is written and operated twice and the two outputs must be merged. Kappa keeps one codebase but needs a log that retains enough history, a stream processor with exactly-once state and event-time windows, and replays that are slow and costly at large volume.',
      phrase:
        'I’d go Kappa: one Flink job aggregates clicks by event time from Kafka, raw events stay in object storage, and after a bug fix I replay them through a second copy of the job.',
      hook: 'One pipeline, replayable history.',
      tldr: 'Batch is complete and rerunnable, streams are fresh; Kappa gets both from one streaming codebase plus replay.',
      details: [
        'MapReduce (DDIA): the mapper extracts key-value pairs from each input record; the framework partitions them by a hash of the key, sorts them and copies them to reducers (the shuffle); each reducer processes all values for a key. Inputs are immutable and failed tasks’ output is discarded, so tasks retry safely and a buggy job can be fixed and rerun, which DDIA calls human fault tolerance.',
        'Dataflow engines (Spark, Tez, Flink) run a whole workflow as one job instead of chaining MapReduce jobs through files on HDFS, avoiding redundant mappers, waits for the slowest task of each stage, and replicated intermediate files.',
        'Lambda’s problems (DDIA): the same logic must be maintained in two frameworks, the batch and speed outputs must be merged, which is hard beyond simple tumbling-window aggregates, and reprocessing everything is so costly that batch layers become incremental, inheriting the streaming layer’s problems with stragglers and window boundaries.',
        'Unifying batch and stream (DDIA ch. 12) needs three things: replaying history through the same engine (log retention, or reading from HDFS), exactly-once semantics in the stream processor, and windowing by event time, since processing time means nothing during a replay. Apache Beam expresses such jobs and runs them on Flink or Google Cloud Dataflow.',
        'Acing’s Kappa caveats: keeping raw events in Kafka is costly and does not scale beyond a few petabytes, so use compacted topics or archive to object storage; HDFS’s 64 or 128 MB blocks make even small batch jobs take minutes, while a stream job on little data takes seconds; and a bug in a batch job can force reprocessing everything, while a stream bug affects only the events it touched.',
      ],
      quiz: {
        q: 'An ad-billing team runs a Storm job for real-time click counts and a nightly Hadoop job for exact totals. Every logic change is written twice, and the two outputs disagree near midnight. Which redesign addresses both problems?',
        choices: [
          'Run the Hadoop job hourly so the two outputs diverge for less time',
          'One event-time streaming job, recomputed by replaying the retained log',
          'Drop the streaming path and show only the nightly batch totals',
          'Merge both outputs in the serving layer, preferring the higher count',
        ],
        answer: 1,
        why: 'A single streaming job with exactly-once state and event-time windows means one codebase, and replaying the retained log recomputes history after a fix: the Kappa approach. Running the batch job hourly narrows the gap but keeps two codebases and adds window-boundary problems, dropping the streaming path loses the freshness the product needs, and preferring the higher count hides errors instead of fixing them.',
      },
      refs: [
        { src: 'ddia', ch: 12, sec: 'Batch and Stream Processing' },
        { src: 'acing', ch: 17, sec: '17.9' },
        { src: 'xu2', ch: 6, sec: 'Data recalculation' },
        { src: 'ddia', ch: 10, sec: 'MapReduce Job Execution' },
      ],
    },
    {
      id: 'stream-windows-watermarks',
      title: 'Windows, event time and watermarks',
      difficulty: 'hard',
      meaning:
        'Stream aggregations group events into time windows (tumbling, hopping, sliding or session) by event time, when an event happened, rather than processing time, when it reached the processor. A watermark is the processor’s estimate that no more events older than time t will arrive, which lets it close windows; allowed lateness keeps window state a little longer so later stragglers can still update the result.',
      why: 'Events arrive late and out of order (offline devices, network faults, consumer restarts, replays), so windowing by arrival time produces wrong counts and false spikes. Waiting forever is not an option either, so the system needs an explicit rule for when a window is final and what happens to events that arrive after that.',
      when: 'Any time-bucketed aggregate over a stream: per-minute ad clicks for billing, metrics and alerting, fraud velocity checks, top-K over the last N minutes, user sessions and IoT readings, and any reprocessing of historical events.',
      example:
        'Xu’s ad-click aggregator counts clicks per ad in one-minute tumbling windows by event time and extends each window by 15 seconds, so slightly late clicks still land in the window where they belong. A click that arrives 5 hours late misses every open window; an end-of-day batch job re-sorts the day’s events by event time and reconciles the totals.',
      types: [
        'Tumbling window (fixed, non-overlapping)',
        'Hopping window (fixed length, overlapping)',
        'Sliding window (events within an interval of each other)',
        'Session window (ends after a gap of inactivity)',
        'Watermark plus allowed lateness',
        'Straggler handling: drop and count, or publish a correction',
      ],
      tradeoffs:
        'A longer watermark delay or allowed lateness catches more stragglers but delays results and holds more window state in memory; a shorter one is fresher but drops or corrects more events. Event time depends on clocks the system may not control, and corrections mean downstream consumers must handle updated or retracted results.',
      phrase:
        'I’d count clicks by event time in one-minute tumbling windows, allow 15 seconds of lateness before closing each window, track dropped stragglers as a metric, and reconcile totals daily in batch.',
      hook: 'When it happened, not when it arrived.',
      tldr: 'Window by event time, close windows with a watermark plus allowed lateness, and decide explicitly what happens to stragglers.',
      details: [
        'DDIA’s window types: a tumbling window has a fixed length and each event belongs to exactly one (10:03:00–10:03:59); a hopping window has a fixed length but overlaps, such as 5 minutes advancing every minute; a sliding window holds events within some interval of each other; a session window groups one user’s events and ends after inactivity, such as 30 minutes. Xu’s “top ads in the last 3 minutes, every minute” is a hopping window in DDIA’s terms, though Xu calls it sliding.',
        'Processing time misleads: if a stream processor is redeployed and down for a minute, counting by processing time shows a false spike while it drains the backlog, although the real request rate was steady (DDIA). Events from two servers can also reach the broker in the opposite order to the one in which they happened.',
        'A window is never known to be complete. DDIA’s two options for stragglers: drop them, tracking the count as a metric and alerting if it grows, or publish a correction, an updated value for the window, retracting the earlier output if needed. A producer can also emit a marker meaning “no more messages earlier than t”, which watermarks generalize; with many producers, consumers must track each producer’s marker.',
        'Xu’s “watermark” extends each window: a one-minute window waits an extra 15 seconds (adjustable) before closing, which matches a watermark trailing the newest event time by 15 seconds (Flink calls this bounded out-of-orderness). Allowed lateness goes a step further: after a window fires, keep its state a while and emit corrections for events that arrive late. Longer waits are more accurate but add latency and state; Xu leaves very late events to end-of-day reconciliation.',
        'Whose clock? Device clocks can be wrong or deliberately changed, while the server’s arrival time is reliable but less meaningful. DDIA’s fix logs three timestamps: the event time and the send time by the device clock, and the receive time by the server clock; receive minus send estimates the device’s clock offset, which corrects the event time, assuming network delay is small.',
      ],
      quiz: {
        q: 'A metrics pipeline counts requests per minute by the stream processor’s clock. After a 10-minute consumer outage, the dashboard shows near-zero traffic for 10 minutes and then a huge spike, although real traffic was steady. What fixes it?',
        choices: [
          'Scale out consumers so the backlog drains faster after an outage',
          'Smooth the chart with a 10-minute moving average of the counts',
          'Switch to 10-minute tumbling windows so outages fall inside one window',
          'Window by each event’s timestamp and use a watermark to close windows',
        ],
        answer: 3,
        why: 'Counting by processing time assigns the whole backlog to the minutes in which it was drained, producing a gap and then a false spike. Windowing by each event’s own timestamp puts every request in the minute it happened, and a watermark decides when each minute is complete. Faster draining shortens the spike but keeps it, a moving average smears the error into neighboring minutes, and wider windows only hide it at a coarser resolution.',
      },
      refs: [
        { src: 'ddia', ch: 11, sec: 'Reasoning About Time' },
        { src: 'xu2', ch: 6, sec: 'Time' },
        { src: 'xu2', ch: 6, sec: 'Aggregation window' },
      ],
    },
  ],
};
