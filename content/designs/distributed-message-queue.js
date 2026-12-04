/** Design a distributed message queue with event-streaming features (Xu Vol. 2 ch. 4, DDIA ch. 11). */
export const guided = {
  id: 'distributed-message-queue',
  title: 'Design a Distributed Message Queue',
  category: 'infrastructure',
  difficulty: 'hard',
  tags: ['partitioned log', 'consumer groups', 'in-sync replicas', 'ACK levels', 'delivery semantics', 'Kafka'],
  concepts: [
    'back-of-envelope',
    'latency-throughput',
    'queue-pubsub-log',
    'partitioned-log',
    'consumer-groups',
    'replication',
    'leader-election',
    'consensus',
    'delivery-semantics',
    'idempotent-consumers',
    'latency-numbers',
  ],
  refs: [
    { src: 'xu2', ch: 4 },
    { src: 'ddia', ch: 11, sec: 'Partitioned Logs' },
    { src: 'ddia', ch: 11, sec: 'Messaging Systems' },
    { src: 'ddia', ch: 11, sec: 'Fault Tolerance' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'Why a queue at all (Xu): it decouples producers from consumers, lets each side scale on its own, keeps one side working while the other is down, and lets producers hand off work without waiting.',
        'Message queue or event-streaming platform: RocketMQ, ActiveMQ, RabbitMQ and ZeroMQ are message queues; Kafka and Pulsar are event-streaming platforms. The line is blurring: RabbitMQ added an optional streams feature on an append-only log, and Pulsar can serve as a plain queue (Xu).',
        'Xu’s scope adds streaming features to a queue: producers send messages and consumers consume them; messages can be consumed repeatedly or only once; data is kept for two weeks and older history can be truncated.',
        'Messages are text in the kilobyte range and must reach consumers in the order they were added, which in practice means order within a partition.',
        'Delivery semantics must be configurable: at-least once is required, and at-most once and exactly once are wanted. The number of producers and consumers is open-ended (“the more the better”).',
        'Out of scope: multimedia payloads and mirroring data across data centers, which Xu sets aside.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Throughput or latency, configurable per use case: high throughput for log aggregation, low latency for traditional queue workloads (Xu).',
        'Scalable: distributed by design and able to absorb a sudden surge in message volume.',
        'Persistent and durable: messages are written to disk and replicated across nodes, so a broker failure loses no acknowledged message.',
        'Ordering: messages with the same key are consumed in the order produced; there is no order across partitions (DDIA).',
        'Isolation between readers: a slow or crashed consumer group must not slow producers or other groups (DDIA).',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Assumptions (Xu sets no volumes): 100 K messages/s on average at 1 KB each, peaks of 3×, two-week retention, 3 replicas, and 3 consumer groups reading every message.',
        'Ingress: 100 K × 1 KB = 100 MB/s on average and 300 MB/s at peak; per day 100 MB/s × 86,400 s ≈ 8.6 TB.',
        'Storage: 8.6 TB × 14 days ≈ 120 TB of messages, × 3 replicas ≈ 360 TB of disk. At ~24 TB usable per broker (assumption) that is 15 brokers, so plan 20 for headroom.',
        'Per broker at peak (20 brokers): disk writes 300 MB/s × 3 copies ÷ 20 = 45 MB/s, far below the several hundred MB/s that a RAID array sustains sequentially (Xu); reads for consumers 3 × 300 MB/s ÷ 20 = 45 MB/s, plus 30 MB/s of follower fetches.',
        'Partitions: if one consumer processes ~5 MB/s (assumption), a topic peaking at 50 MB/s needs at least 10 partitions; create ~30 up front, because the partition count caps consumer parallelism.',
        'Requests: 100 K messages/s sent one per request is 100 K produce requests/s; batches of 100 messages (100 KB) cut that to 1 K/s.',
      ],
    },
    {
      name: 'API',
      points: [
        'produce(topic, key, value, acks = 0 | 1 | all) → { partition, offset }. The client library buffers and batches messages per partition and sends each batch to that partition’s leader broker.',
        'fetch(topic, partition, offset, maxBytes, maxWaitMs) → messages[] starting at offset. maxWaitMs implements long polling, so a fetch with nothing new waits instead of returning empty at once (Xu).',
        'commitOffset(group, topic, partition, offset) records a group’s progress, before processing for at-most once or after it for at-least once; fetchOffsets(group) restores it on start-up.',
        'Group membership, the calls in Xu’s rebalancing flows: heartbeat(group, member), joinGroup(group, member) → { leader, members }, syncGroup(group, plan) → assigned partitions, leaveGroup(group, member).',
        'Admin and metadata: createTopic(name, partitions, replicationFactor = 3, retention = 14 days, minInSyncReplicas), addPartitions(topic, n), and getMetadata(topic) → the leader broker of each partition, so clients connect straight to leaders.',
        'Wire protocol: a binary protocol over TCP that covers producing, consuming and heartbeats, carries large volumes and checks integrity; Xu cites AMQP and the Kafka protocol.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'Message (Xu’s schema): key byte[], value byte[], topic string, partition integer, offset long, timestamp long, size integer, crc integer, plus optional fields such as tags. Topic, partition and offset together locate a message.',
        'The key picks the partition: hash(key) % numPartitions, or a random partition when there is no key, or a mapping the producer supplies. Unlike a key-value store, keys need not be unique, and partition numbers are not exposed to clients.',
        'Producers, brokers and consumers share this one format, so a message travels unchanged and is never copied to be rewritten; a format mismatch anywhere would force expensive copying (Xu).',
        'On disk: each partition is a folder, Partition-{partition_id}, of segment files appended in offset order. A segment named by its first offset with a sparse offset index finds any offset in one seek (Kafka’s layout; general practice, not in the books).',
        'State storage: (group, topic, partition) → last committed offset, and partition → consumer. Frequent small random reads and writes that must stay consistent suit a key-value store such as ZooKeeper; Kafka later moved offsets into the brokers (Xu).',
        'Metadata storage: per topic, the partition count, retention period and replica distribution plan. It is small and rarely changes but must be strongly consistent, so it also lives in ZooKeeper.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Messaging models: point-to-point delivers each message to exactly one consumer and deletes it once acknowledged; publish–subscribe delivers every message of a topic to every subscriber (DDIA calls these load balancing and fan-out). Because messages stay for two weeks, pub-sub is native here and point-to-point is simulated with a consumer group.',
        'Topics, partitions and brokers: a topic is a named category of messages, split into partitions spread evenly over the brokers. Each partition is a FIFO log in which a message’s position is its offset, so order holds inside a partition.',
        'Consumer groups: each group keeps its own offsets and sees every message of its topics, while inside a group each partition goes to exactly one consumer, which preserves the partition’s order. Extra consumers beyond the partition count sit idle, and one group holding every consumer behaves like point-to-point.',
        'Components (Xu fig. 4.8): producers push to topics; brokers hold partitions in data storage; state storage keeps consumer offsets; metadata storage keeps topic configuration; a coordination service (ZooKeeper or etcd) tracks live brokers and elects one active controller that assigns partitions.',
        'Simplification (Xu fig. 4.22): put metadata and state storage in ZooKeeper, which also runs the controller election, so brokers only store messages.',
        'Flow: the producer library batches and sends to the partition’s leader; followers pull from the leader, and once the in-sync replicas have a batch it is committed and acknowledged. Consumers pull from their committed offsets and commit progress as they go.',
      ],
      diagram: `   ZooKeeper or etcd: live brokers · controller election ·
   metadata (topics, replica plan) · state (consumer offsets)
                        ▲ register, watch           commit offsets ▲
                        │                                          │
Producers ─produce─► Broker-1: Topic-A P1 leader ◄─fetch(offset)─ Consumer
(key → partition,      │ followers pull             long poll     group
 buffer, batch)        ├──► Broker-2: P1 follower
                       └──► Broker-3: P1 follower
   committed once the in-sync replicas have it; then the leader acks`,
    },
    {
      name: 'Deep dive: storage as a segmented log',
      points: [
        'Access pattern (Xu): write-heavy and read-heavy at the same time, no updates or deletes, and predominantly sequential reads and writes.',
        'Option 1, a database (a relational table per topic, or a NoSQL collection): it can hold the data, but a database that serves heavy writes and heavy reads at this scale is hard to build, so it becomes the bottleneck.',
        'Option 2, a write-ahead log: a plain append-only file, as in MySQL’s redo log or ZooKeeper’s WAL. A new message goes to the tail of its partition with the next offset; the log is split into segments, only the active segment takes writes, and old inactive segments are deleted once they pass the retention or capacity limit.',
        'Why disks are fast enough: rotational disks are slow only for random access. Sequential access on a RAID array of modern drives sustains several hundred MB/s of reads and writes cheaply, and the OS caches disk data in all free memory, so consumers near the tail read from RAM (Xu). Writing messages in large chunks makes both effects stronger.',
        'DDIA’s view: the log is a bounded buffer on disk. A 6 TB drive written at its full 150 MB/s fills in ~11 hours, but real deployments use a fraction of that bandwidth, so days or weeks fit, and throughput stays flat however much history is kept.',
        'Decision: per-partition segmented logs on RAID disks, with retention enforced by deleting whole segments. Cost: no per-message update or delete, and a consumer that falls behind the retention window loses messages.',
      ],
      diagram: `Topic-A/Partition-1/   (one folder per partition)
  segment-1  offsets 0 … 9    inactive: serves reads only
  segment-2  offsets 10 … 14  active ◄── next message appended at 15
  segments past 14 days (or the capacity limit) are deleted whole
  group-1 committed offset = 6    group-2 committed offset = 13
  each group reads at its own pace; reading never deletes a message`,
    },
    {
      name: 'Deep dive: the producer flow and batching',
      points: [
        'First option (Xu fig. 4.11): producers send to a routing layer, which reads the replica distribution plan from metadata storage, caches it and forwards each message to the partition’s leader, for example Partition-1 of Topic-A on Broker-1.',
        'The leader appends the message and followers pull it; once enough replicas have it, the leader commits it, which makes it consumable, and answers the producer.',
        'Drawbacks: the routing layer adds a network hop and its latency, and it does nothing for batching, one of the main sources of efficiency.',
        'Improved design (Xu fig. 4.12): move the routing logic and a buffer into the producer’s client library. Fewer hops lower latency, producers can apply their own partitioning logic, and the buffer sends larger batches per request, which raises throughput.',
        'Batch size is the throughput–latency dial: larger batches raise throughput but wait longer to fill, smaller ones leave sooner and cost throughput. At 100 K messages/s, 100 messages per request turns 100 K requests/s into 1 K; waiting ~5 ms to fill a batch (assumption) is the latency price.',
        'Decision: a client library that partitions by key, buffers and batches, with batch size tuned per topic (large for log aggregation, small for latency-sensitive queues). Cost: a crash loses messages still in the producer’s buffer, and the library must be built and maintained for every client language.',
      ],
    },
    {
      name: 'Deep dive: the consumer flow and rebalancing',
      points: [
        'A consumer names its offset in a partition and gets back a chunk of messages starting there. In Xu’s example, two consumers read the same partition, one up to offset 6 and the other up to 13.',
        'Push vs pull (Xu): push gives the lowest latency, but a slow consumer can be overwhelmed, and the broker sets one pace for consumers of different power. Pull lets each consumer set its pace, so real-time and batch consumers coexist, a lagging consumer scales out or catches up, and each pull takes everything after the offset, which suits aggressive batching. Empty pulls waste resources, which long polling fixes. Most message queues pull.',
        'Membership: a coordinator tracks each group’s members by heartbeat. When a member joins, leaves or stops heartbeating, the coordinator answers the next heartbeat of each remaining member with “rebalance, please rejoin” (Xu figs. 4.18–4.20).',
        'Rebalance: every member sends JoinGroup; the coordinator picks one as group leader and tells all of them the result; the leader computes the partition dispatch plan and returns it through SyncGroup; each member learns its partitions (in Xu’s example, A gets partitions 1 and 3 and B gets 2 and 4) and starts consuming them.',
        'Crash: a consumer that misses heartbeats for a set time is marked dead and its partitions move to others, which resume from the last committed offset in state storage, so anything processed after that offset is processed again (DDIA).',
        'Decision: pull with long polling, one partition per consumer inside a group, heartbeat-driven rebalancing planned by a group leader. Cost: consumption pauses during a rebalance, parallelism is capped by the partition count, and one slow message holds up the rest of its partition (head-of-line blocking, DDIA).',
      ],
    },
    {
      name: 'Deep dive: replication and in-sync replicas',
      points: [
        'Each partition has 3 replicas on different brokers: a leader that takes all writes and followers that pull from it (Xu fig. 4.23). The controller, a broker elected through the coordination service, writes the replica distribution plan to metadata storage, for example Partition-1 of Topic-A: leader on Broker-1, followers on Broker-2 and Broker-3.',
        'In-sync replicas (ISR): the leader plus the followers within a configured lag of it; the leader tracks every follower’s lag. The committed offset is the highest offset that every ISR member holds, and only committed messages are consumable.',
        'Why ISR: waiting for every replica is the safest way to avoid loss, but one slow replica would then make the whole partition slow or unavailable. The ISR keeps only healthy followers on the commit path.',
        'ACK=all: the producer is acknowledged when every ISR member has the message, the slowest setting and the most durable. ACK=1: acknowledged once the leader persists it, so a leader that dies before followers copy the message loses it. ACK=0: no acknowledgment and no retries, the lowest latency with possible loss, acceptable for metrics or logs (Xu).',
        'Consumers read from the leader: it is simple, each partition has one consumer per group so connections stay few, and a hot topic scales by adding partitions. A consumer in another data center can read from the nearest ISR member instead (Xu).',
        'Decision: 3 replicas, ACK=all with a minimum ISR of 2 for durable topics, ACK=1 or 0 for telemetry. Cost: 3× disk and replication traffic, and ACK=all latency follows the slowest in-sync follower.',
      ],
      diagram: `replica-1 (leader)    10 11 12 13 │ 14 15   committed offset = 13
replica-2 (follower)  10 11 12 13 │ 14      in the ISR
replica-3 (follower)  10 11 12 13 │         in the ISR
replica-4 (follower)  10 11       │         lagging: out of the ISR
ISR = {replica-1, replica-2, replica-3}; ACK=all waits for all three`,
    },
    {
      name: 'Deep dive: delivery semantics',
      points: [
        'At-most once (Xu): the producer sends asynchronously with ACK=0 and never retries, and the consumer commits the offset before processing, so a crash right after the commit skips the message. Messages can be lost but are never redelivered; fine for monitoring metrics.',
        'At-least once (Xu): the producer sends with ACK=1 or ACK=all and retries on failure or timeout, and the consumer commits only after processing succeeds. Nothing is lost, but a retry after a lost acknowledgment stores a duplicate, and a crash between processing and committing reprocesses a message.',
        'Duplicates are handled by the consumer: with a unique key per message, a second write of the same message is rejected by the database (Xu). DDIA generalizes this as idempotence, for example storing the offset of the last applied message with the value, which works because a log replays the same messages in the same order.',
        'Exactly once, which DDIA says is better called effectively once: either all effects of processing a message (output writes and the offset commit) commit atomically or none do, or processing is idempotent and deterministic (DDIA). Retried sends must also be deduplicated on the broker, for example by a sequence number per producer (general practice, not in the books).',
        'Use cases (Xu): exactly once for payments, trading and accounting, especially when a downstream service or third party cannot deduplicate; it is the hardest to build and costs the most in performance and complexity.',
        'Decision: at-least once by default (ACK=all, retries, commit after processing, idempotent consumers), at-most once for metrics, and exactly once only for financial flows. Cost: every consumer must tolerate duplicates, and exactly once adds per-batch transaction overhead.',
      ],
    },
    {
      name: 'Advanced features: filtering and delayed messages',
      points: [
        'Filtering need (Xu): the ordering system publishes every order event to one topic, but the payment system only wants checkout and refund events. A topic per subtype duplicates storage and couples producers to every new consumer request; filtering in the consumer wastes network traffic.',
        'Broker-side filtering by tags: the broker must not decrypt or deserialize payloads, which costs performance and exposes sensitive data, so filter attributes go into message metadata as tags. Consumers subscribe with tags, and several tags allow filtering on several dimensions; arbitrary expressions would need a grammar parser or script executor, too heavy for a broker.',
        'Delayed messages: an order must close if it is not paid within 30 minutes, so a “check payment” message is sent at once but delivered 30 minutes later. The broker parks it in temporary storage (one or more special topics) and moves it to the real topic when time is up.',
        'Timing (out of Xu’s scope, two common designs): delay queues with fixed levels from 1 s up to 2 h, as in RocketMQ (for example 1 s, 5 s, 30 s, 1 m, 10 m, 30 m and 2 h), or a hierarchical timing wheel. Scheduled messages, delivered at a set time, use the same design.',
        'Decision: tags in message metadata for broker-side filtering, and delay-level topics for delayed and scheduled delivery. Cost: tags must be chosen by producers in advance, and fixed delay levels cannot express arbitrary delays.',
      ],
    },
    {
      name: 'Scaling and bottlenecks',
      points: [
        'Producers need no group coordination, so instances can be added or removed freely; consumer groups are isolated from one another, and inside a group, rebalancing absorbs added, removed or crashed members, up to one consumer per partition (Xu).',
        'Adding a broker (Xu fig. 4.29): the controller temporarily gives a partition one extra replica on the new broker, for example Partition-2 on Brokers 2, 3 and 4; once Broker-4 catches up from the leader, the surplus replica on Broker-1 is removed. Nothing is lost, and removing a broker runs the same steps in reverse.',
        'Adding partitions: producers learn of the change from any broker and consumers rebalance. Stored messages stay in the old partitions, so no data migrates, and new messages spread across all of them. Because hash(key) % n changes, a key’s new messages land in a different partition, which breaks per-key order across the change (general practice, not in the books); that is why Xu allocates enough partitions up front.',
        'Removing partitions: the retired partition stops receiving messages but keeps its data until retention expires, because consumers may still be reading it, so it frees no disk early. Producers write to the remaining partitions while consumers read all of them, and groups rebalance once its data expires.',
        'At 10× (1 M messages/s, 1 GB/s on average): ~3.6 PB of replicas over two weeks and ~150 brokers at 24 TB each. Per-broker load stays flat, so the limits shift to partition count per broker, controller metadata and rebalances in very large groups (assumption).',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Broker crash (Xu fig. 4.28): with 4 brokers, Broker-3 dies and its replicas are lost. The controller notices and writes a new plan, for example Partition-1 of Topic-B, whose leader was on Broker-3, gets its leader on Broker-4 and new followers on Brokers 1 and 2, which catch up from the leader.',
        'The new leader must come from the ISR, so every committed message survives (general practice, not in the books); if no replica of a partition survives, its data is gone for good.',
        'Replica placement: never put two replicas of a partition on one broker, because copies on the same node waste resources and die with it. Spreading replicas across data centers is safer but adds latency and cost; Xu leaves cross-data-center mirroring out of scope.',
        'Consumer crash: missed heartbeats trigger a rebalance, and the new owner resumes from the last committed offset; reprocessed messages must be harmless, which at-least-once consumers guarantee by deduplicating.',
        'Poison messages: a message that keeps failing goes to a dedicated retry topic to be consumed later, so it does not block the partition behind it (Xu’s wrap-up).',
        'Controller or coordination-service failure: ZooKeeper or etcd elects a new active controller, and metadata and offsets survive because they live there. A consumer that falls behind the retention window loses messages, so lag alerts must fire well before that (DDIA).',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Consumer lag per group and partition (latest offset minus committed offset, and its age in time). DDIA recommends alerting when a consumer falls well behind, since the disk buffer leaves time to fix it before messages expire.',
        'Under-replicated partitions and the rate at which the ISR shrinks and grows; a partition below its minimum ISR rejects ACK=all writes and pages someone at once.',
        'Produce and fetch latency (p99) per ACK level, batch sizes, and produce error and retry rates.',
        'Broker disk usage against retention, bytes in and out per broker, and fetches served from disk instead of the page cache, which signals lagging consumers reading cold segments.',
        'Rebalances per group per hour and the time spent rebalancing; frequent rebalances point to flapping consumers or heartbeat timeouts set too tight.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: topics split into partitions across brokers; each partition a segmented append-only log on disk; producer libraries that route, buffer and batch; pull-based consumers in groups with heartbeat rebalancing; 3 replicas with ISR and configurable ACK; metadata and offsets in ZooKeeper; configurable delivery semantics.',
        'Tradeoffs accepted: order only within a partition, consumer parallelism capped by the partition count, duplicates under at-least once, pauses during rebalances, and 3× storage.',
        'For a traditional queue such as RabbitMQ (Xu), drop the long retention and ordering: keep messages in memory until consumed, with small on-disk overflow, which removes most of the storage design.',
        'Next steps (Xu’s list): a full wire protocol, retry topics for failed consumption, and archiving truncated history to HDFS or object storage so consumers can still replay it.',
      ],
    },
  ],
  summary:
    'A distributed message queue with streaming features keeps KB-size messages for two weeks, lets them be read repeatedly and keeps order within a partition. Topics are split into partitions spread over brokers; each partition is an append-only log of segment files, because writes and reads are sequential, disks are fast for sequential access and the OS page cache serves recent data. Producer libraries pick the partition from the key, buffer and batch, and send to the partition’s leader; followers pull, and a message is committed once the in-sync replicas have it, with ACK = 0, 1 or all trading durability for latency. Consumers in a group each own some partitions, pull from their committed offsets with long polling, and rebalance through a heartbeat-based coordinator. ZooKeeper holds metadata and offsets and elects the controller. At 100 K messages/s of 1 KB that is 100 MB/s, about 360 TB with three replicas over two weeks, on about 20 brokers. At-least once with idempotent consumers is the default; exactly once needs atomic commits or idempotence.',
};

export const practice = {
  prompt:
    'Design a distributed message queue with Kafka-like features: producers and consumer groups, KB-size messages kept for two weeks and readable repeatedly, ordering within a partition, configurable delivery semantics, and about 100,000 messages per second on average with 3× peaks.',
  stages: [
    {
      q: 'What do you clarify first, and how does this system differ from a traditional message queue?',
      sample:
        'The message format and size (text in the kilobyte range), whether messages can be consumed repeatedly (yes), whether order must be kept (yes, within a partition), the retention period (two weeks), the delivery semantics (at-least once required, ideally all three configurable) and whether throughput or latency matters more (both, configurable). A traditional queue such as RabbitMQ deletes a message once it is consumed and rarely guarantees order, while an event-streaming platform like Kafka keeps messages on disk for replay, which is what we are building.',
      keywords: [
        ['kilobyte', 'kb', 'size'],
        ['repeatedly', 'replay'],
        ['order', 'ordering'],
        ['two weeks', 'retention'],
        ['at-least once', 'delivery semantics'],
        ['event streaming', 'kafka'],
      ],
    },
    {
      q: 'Estimate ingress, storage and the broker count for 100 K messages per second of 1 KB, 3× peaks, two-week retention and 3 replicas.',
      sample:
        '100 K messages of 1 KB is 100 MB/s on average and 300 MB/s at peak, about 8.6 TB a day. Two weeks is about 120 TB, or 360 TB with three replicas, so about 15 brokers at 24 TB each, or 20 with headroom. At peak each of 20 brokers writes about 45 MB/s, far below what sequential disk access sustains, and batching 100 messages per request cuts 100 K requests per second to 1 K.',
      keywords: [
        ['100 mb/s', 'mb/s'],
        ['8.6 tb', 'per day'],
        ['360 tb', 'tb'],
        ['brokers', 'broker'],
        ['batching', 'batch'],
      ],
    },
    {
      q: 'What do the produce and consume APIs look like, and what does a stored message contain?',
      sample:
        'produce(topic, key, value, acks) returns the partition and offset, and the client library batches messages per partition; fetch(topic, partition, offset, maxBytes, maxWait) returns messages from that offset and long-polls when there are none; commitOffset records a group’s progress. A message holds key, value, topic, partition, offset, timestamp, size and a CRC, and topic plus partition plus offset locate it. The key picks the partition with hash(key) % numPartitions, and each partition is a folder of append-only segment files.',
      keywords: [
        ['produce', 'publish'],
        ['fetch', 'consume', 'poll'],
        'offset',
        ['crc', 'checksum'],
        ['hash', 'key'],
        ['segment', 'append-only'],
      ],
    },
    {
      q: 'Walk through the high-level architecture and what happens to one message from producer to consumer.',
      sample:
        'Producers use a client library that picks the partition from the message key, buffers and batches, and sends to the leader replica of that partition on a broker. The leader appends to the active segment, followers pull the data, and once the in-sync replicas have it the message is committed and acknowledged. A consumer group assigns each partition to one consumer, which pulls from its last committed offset and commits progress to state storage. ZooKeeper keeps the metadata, tracks live brokers and elects the controller that assigns partitions.',
      keywords: [
        ['partition', 'partitions'],
        ['leader', 'leader replica'],
        ['in-sync replicas', 'isr', 'followers'],
        ['consumer group', 'group'],
        'offset',
        ['zookeeper', 'coordination', 'controller'],
      ],
    },
    {
      q: 'Why store messages in a segmented write-ahead log rather than a database, and why do consumers pull instead of brokers pushing?',
      sample:
        'The workload is write-heavy and read-heavy with no updates or deletes and mostly sequential access, which a database handles poorly at this scale. An append-only log split into segments gives purely sequential I/O, which rotational disks in RAID serve at several hundred MB/s, uses the OS page cache for recent data, and expires old data by deleting whole segments. Consumers pull because each sets its own pace, can batch aggressively and catches up after falling behind; long polling avoids empty pulls, whereas push can overwhelm a slow consumer.',
      keywords: [
        ['sequential', 'append-only'],
        ['segment', 'segments'],
        ['database', 'relational'],
        ['page cache', 'cache'],
        'pull',
        ['long polling', 'long poll'],
      ],
    },
    {
      q: 'How do ACK settings and replication trade durability for latency, and what happens when a broker or a consumer fails?',
      sample:
        'With ACK=all the producer waits until every in-sync replica has the message, which is durable but as slow as the slowest ISR member; ACK=1 waits only for the leader and loses the message if the leader dies before followers copy it; ACK=0 never waits or retries. When a broker dies, the controller writes a new replica distribution plan, moves leadership to surviving in-sync replicas and adds new followers that catch up. A crashed consumer stops heartbeating, the group rebalances and its partitions resume from the last committed offset, so at-least-once consumers must handle duplicates.',
      keywords: [
        ['ack=all', 'ack all'],
        ['ack=1', 'leader'],
        'ack=0',
        ['controller', 'distribution plan'],
        ['heartbeat', 'rebalance'],
        ['committed offset', 'duplicates'],
      ],
    },
  ],
  summary:
    'I would build it as a partitioned, replicated log. Topics split into partitions over brokers, and each partition is an append-only log of segment files on disk, because the workload is sequential and the OS page cache serves the tail; retention deletes whole segments after two weeks. Producer libraries pick the partition from the key, buffer and batch, and send to the leader; followers pull, and a message commits once the in-sync replicas have it, with ACK = 0, 1 or all trading durability for latency. Consumer groups give each partition to one consumer, which pulls from its committed offset with long polling, and a heartbeat-based coordinator rebalances when members change. ZooKeeper keeps metadata and offsets and elects the controller that reassigns partitions when a broker dies. At 100 K messages/s of 1 KB, that is 360 TB with three replicas on about 20 brokers; at-least once with idempotent consumers is the default.',
};
