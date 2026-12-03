/** Module 08 — Transactions & Consistency. Isolation, concurrency control, consistency models, CAP, 2PC and sagas. */
export default {
  id: 'transactions-consistency',
  title: 'Transactions & Consistency',
  summary: 'Prevent race conditions with the right isolation, choose consistency models per feature, and coordinate work across services.',
  cards: [
    {
      id: 'acid-transactions',
      title: 'ACID, precisely',
      difficulty: 'medium',
      meaning:
        'A transaction groups reads and writes into a unit that commits or aborts as a whole. ACID names its guarantees: atomicity (an aborted transaction’s writes are all discarded), consistency (the application’s invariants hold), isolation (concurrent transactions do not interfere) and durability (committed data survives crashes).',
      why: 'Without atomicity, a crash halfway through a transfer leaves money debited but not credited, and the application cannot tell which writes happened, so a retry risks applying them twice. Transactions reduce that class of partial failure to an abort that is safe to retry.',
      when: 'Any multi-step change protecting an invariant: moving money, a booking plus its payment record, an order plus its inventory decrement, denormalized counters, and records plus their secondary indexes.',
      example:
        'An email app stores messages and an unread counter. Inserting the message and incrementing the counter in one transaction means a failed increment rolls back the insert (atomicity), and no reader sees the new message with the old count (isolation). Without the transaction, the two drift apart.',
      types: [
        'Single-object atomicity (crash-recovery log, per-object lock)',
        'Single-object operations (atomic increment, compare-and-set)',
        'Multi-object transactions (BEGIN … COMMIT)',
        'Distributed transactions (across partitions or systems)',
      ],
      tradeoffs:
        'Transactions cost throughput and latency through locking, aborts and retries, and across partitions or services they need coordination such as 2PC that reduces availability. Leaving them out moves partial-failure handling into application code, where such bugs are hardest to find.',
      phrase:
        'I’d put the debit and credit in one transaction, so any failure aborts both and the client can retry; keeping the books balanced is our code’s job, backed by constraints.',
      hook: 'Atomic really means abortable.',
      tldr: 'All-or-nothing writes, isolated from other sessions and kept after commit; the invariants are yours.',
      details: [
        'Atomicity is not about concurrency. It guarantees that a transaction interrupted by a crash, a network failure, a full disk or a constraint violation is aborted and all its writes undone; DDIA suggests “abortability” as the better name.',
        'ACID consistency means the application’s invariants, such as credits equaling debits, hold. The database checks only what you declare, such as foreign keys and uniqueness, so C is really a property of the application, which relies on A and I to keep it.',
        'Isolation is formally serializability, yet most databases default to weaker levels, and Oracle 11g’s “serializable” is actually snapshot isolation. Durability means written to nonvolatile storage, typically through a write-ahead log, or copied to some number of replicas; it is never absolute, since correlated faults, SSDs that break fsync guarantees on power loss and silent corruption all happen.',
        'Storage engines make single-object writes atomic and isolated, so a 20 KB JSON document is never half-written, using a log and per-object locks. Increment and compare-and-set are single-object operations, not transactions; foreign keys, denormalized fields and secondary indexes need multi-object transactions.',
        'Retrying aborted transactions is the point, with caveats: a commit whose acknowledgment was lost runs twice without deduplication, retrying overload errors without backoff makes the overload worse, and side effects outside the database, such as a sent email, are not undone.',
      ],
      quiz: {
        q: 'A team says, “We use an ACID database, so balances can never go negative.” Two concurrent withdrawals each check the balance, then debit it, and it ends at −$50. What is the most accurate diagnosis?',
        choices: [
          'Durability failed, because one committed write was lost on disk',
          'Atomicity failed, because a withdrawal was only partly applied',
          'The invariant needs a constraint or stricter isolation; ACID alone did not',
          'Consistency failed, because the database must reject negative sums',
        ],
        answer: 2,
        why: 'ACID consistency holds only if transactions are written to preserve the invariant; the database enforces just what you declare, such as CHECK (balance >= 0), and what your isolation level prevents. Under weak isolation, two check-then-debit transactions can both pass the check. Nothing was half-applied or lost, so atomicity and durability held, and the database never knew the invariant existed.',
      },
      refs: [
        { src: 'ddia', ch: 7, sec: 'The Meaning of ACID' },
        { src: 'ddia', ch: 7, sec: 'Single-Object and Multi-Object Operations' },
      ],
    },
    {
      id: 'isolation-levels',
      title: 'Isolation levels',
      difficulty: 'hard',
      meaning:
        'An isolation level defines which concurrency anomalies a database prevents. Read committed prevents dirty reads and dirty writes; snapshot isolation also gives each transaction a consistent point-in-time view; serializable guarantees the outcome of some one-at-a-time order.',
      why: 'Serializability has a performance cost, so many databases default to weaker levels, and weak-isolation race conditions have lost money and corrupted data in systems marketed as ACID (DDIA). Knowing which anomalies each level allows is the only way to know whether your code is safe.',
      when: 'Whenever transactions read data that others write at the same time: balance checks, inventory, bookings, and reports or backups that scan while writes continue.',
      example:
        'Alice has $500 in each of two accounts while $100 moves between them. Under read committed she can read one account before the transfer and the other after, seeing $900 (read skew). A backup taken that way makes the discrepancy permanent; snapshot isolation reads everything as of one moment.',
      types: [
        'Read uncommitted (prevents dirty writes only)',
        'Read committed',
        'Snapshot isolation (MVCC; “repeatable read” in PostgreSQL and MySQL)',
        'Serializable via actual serial execution',
        'Serializable via two-phase locking (2PL)',
        'Serializable snapshot isolation (SSI)',
      ],
      tradeoffs:
        'Stronger levels cost concurrency: serial execution caps write throughput at one CPU core per partition, 2PL makes readers and writers block each other with unstable tail latency and frequent deadlocks, and SSI aborts and retries transactions under contention. Weaker levels are fast but leave lost updates and write skew to the application.',
      phrase:
        'I’d run reads and reports on snapshot isolation but put the booking check-then-insert under serializable isolation, SSI in PostgreSQL, retrying on serialization failures.',
      hook: 'Name the anomaly, then the level.',
      tldr: 'Each level blocks specific races; serializable blocks all of them and pays in locks, aborts or a single core.',
      details: [
        'Read committed, the default in Oracle 11g, PostgreSQL and SQL Server 2012 (DDIA), prevents dirty writes with row locks held until commit. It prevents dirty reads by returning the old committed value while a write is in progress, not with read locks, so one long writer cannot stall many readers.',
        'Snapshot isolation is built on MVCC: each row carries the IDs of the transactions that created and deleted it, an update becomes a delete plus an insert, and a transaction ignores writes from transactions that were in progress or started after it. Readers never block writers and writers never block readers; garbage collection later removes dead versions.',
        'Names are a trap: Oracle calls snapshot isolation “serializable”, PostgreSQL and MySQL call it “repeatable read”, and IBM DB2 uses “repeatable read” for serializability. Check which anomalies a level prevents rather than trusting its name.',
        'Serializable options: actual serial execution (VoltDB/H-Store, Redis, Datomic) needs short stored-procedure transactions over in-memory data, and VoltDB reports only about 1,000 cross-partition writes per second; 2PL (serializable in MySQL InnoDB and SQL Server) uses shared and exclusive locks plus index-range locks against phantoms; SSI (PostgreSQL since 9.1) runs on a snapshot and aborts transactions whose premise changed before commit.',
        'Serializability is not linearizability: SSI reads from a snapshot, so it is serializable but not linearizable, while 2PL and actual serial execution typically provide both, known as strict serializability.',
      ],
      quiz: {
        q: 'A nightly job sums all account balances while transfers continue, and the total is sometimes $100 short. The database runs read committed. What is the narrowest change that fixes the report?',
        choices: [
          'Run the report in one snapshot isolation (repeatable read) transaction',
          'Switch the whole database to serializable isolation with 2PL',
          'Take SELECT … FOR UPDATE locks on every account row in the report',
          'Pause all transfers while the report runs so the data is frozen',
        ],
        answer: 0,
        why: 'The report suffers read skew: it reads some accounts before a transfer and others after it. A snapshot gives it one consistent point in time, and because readers do not block writers, transfers continue. Serializable 2PL or FOR UPDATE locks also fix it but block transfers for the length of a full scan, and pausing transfers turns a reporting bug into an outage.',
      },
      refs: [
        { src: 'ddia', ch: 7, sec: 'Snapshot Isolation and Repeatable Read' },
        { src: 'ddia', ch: 7, sec: 'Read Committed' },
        { src: 'ddia', ch: 7, sec: 'Serializability' },
        { src: 'ddia', ch: 7, sec: 'Serializable Snapshot Isolation (SSI)' },
      ],
    },
    {
      id: 'write-skew-lost-updates',
      title: 'Lost updates, write skew and phantoms',
      difficulty: 'hard',
      meaning:
        'Race conditions between concurrent writers. A lost update happens when two read-modify-write cycles on one object interleave and one overwrites the other; write skew happens when two transactions read the same data, check a condition and update different objects, together breaking the condition; a phantom is a write that changes the result of another transaction’s search.',
      why: 'Snapshot isolation, often sold as repeatable read, still allows write skew, and some implementations allow lost updates. These bugs pass tests and then cause double bookings, oversold stock and negative balances under real concurrency.',
      when: 'Counters and balances updated by read, compute and write back; whole-document saves such as wiki pages; and every check-then-act rule: at least one doctor on call, no overlapping room bookings, unique usernames, no spending beyond the balance.',
      example:
        'Alice and Bob are the only on-call doctors and both click “go off call” at the same moment. Each transaction’s snapshot shows two doctors on call, so each takes itself off, and both commit, leaving none. Serializable isolation prevents it, or lock the rows the check reads: SELECT … WHERE on_call AND shift_id = 1234 FOR UPDATE.',
      types: [
        'Lost update (same object, read-modify-write)',
        'Write skew (different objects, shared premise)',
        'Phantom (a write changes a search result)',
        'Fixes: atomic updates, explicit locks, compare-and-set',
        'Fixes: serializable isolation, materialized conflicts, constraints',
      ],
      tradeoffs:
        'Atomic updates are cheapest but fit only simple changes; explicit locks are easy to forget and add contention; compare-and-set needs a retry loop; materializing conflicts leaks concurrency control into the data model; serializable isolation costs throughput, aborts or both.',
      phrase:
        'This booking is check-then-insert, which snapshot isolation lets two users pass at once; I’d enforce it with a unique constraint on (room, slot) or run it serializable and retry.',
      hook: 'Same premise, different rows, broken rule.',
      tldr: 'Snapshot isolation stops dirty reads, not check-then-act races; lock the premise or go serializable.',
      details: [
        'Lost-update fixes, best first: an atomic write such as UPDATE counters SET value = value + 1 WHERE key = :k; an explicit SELECT … FOR UPDATE around logic the database cannot express; compare-and-set (UPDATE … WHERE content = :old), which is unsafe if that WHERE reads an old snapshot; or automatic detection, which PostgreSQL repeatable read, Oracle serializable and SQL Server snapshot isolation provide and MySQL InnoDB repeatable read does not.',
        'Write skew generalizes the lost update: the transactions read the same objects but write different ones. PostgreSQL and MySQL repeatable read, Oracle serializable and SQL Server snapshot isolation do not detect it; preventing it automatically requires true serializability.',
        'Phantoms: when the check looks for rows that are absent (no booking for room 123 from noon to 1 pm, the username is free), FOR UPDATE has nothing to lock. Materializing conflicts creates lock rows in advance, such as one per room per 15-minute slot for six months; DDIA calls it a last resort.',
        'Constraints where they fit: a unique index makes the second claim of a username abort, and a CHECK constraint can forbid a negative balance. Multi-row rules such as “at least one doctor on call” usually need serializable isolation or locks, because few databases support constraints across objects.',
        'With multi-leader or leaderless replication there is no single up-to-date copy, so locks and compare-and-set do not apply. Commutative operations such as increments and set additions merge safely across replicas (Riak’s datatypes), while last write wins loses updates.',
      ],
      quiz: {
        q: 'A meeting-room app counts overlapping bookings and inserts if the count is 0, all in one transaction under snapshot isolation, yet double bookings occur. Why did adding FOR UPDATE to the count not help?',
        choices: [
          'FOR UPDATE is ignored under snapshot isolation in every database',
          'The check matched no rows, so there was nothing for it to lock',
          'Inserts into one table are already serialized by the database',
          'Its locks are released after the SELECT, before the INSERT runs',
        ],
        answer: 1,
        why: 'This is a phantom: the query looks for the absence of conflicting bookings, and FOR UPDATE can lock only rows that exist. The fixes are serializable isolation (index-range locks or SSI), materializing conflicts as one lockable row per room and slot, or a constraint the database can enforce. FOR UPDATE does lock returned rows under snapshot isolation and holds them until commit, and concurrent inserts are not serialized unless a constraint or index lock makes them collide.',
      },
      refs: [
        { src: 'ddia', ch: 7, sec: 'Write Skew and Phantoms' },
        { src: 'ddia', ch: 7, sec: 'Preventing Lost Updates' },
      ],
    },
    {
      id: 'concurrency-control',
      title: 'Pessimistic vs optimistic concurrency control',
      difficulty: 'medium',
      meaning:
        'Two ways to keep concurrent updates from corrupting shared state. Pessimistic control locks the data before changing it so others wait; optimistic control lets transactions proceed and rejects a write at commit if the data changed since it was read, typically detected with a version number.',
      why: 'Every last-item flow, a hotel room, a seat, a unit of stock, has two buyers who can both read “1 left”. Without one of these controls both reservations succeed, which is the overbooking Xu’s hotel reservation deep dive starts from.',
      when: 'Reservations, inventory decrements, seat selection, editing shared records, and any read-modify-write that one atomic UPDATE cannot express.',
      example:
        'room_type_inventory holds total_inventory = 100 and total_reserved = 99. Two users read the row at version 7. The first runs UPDATE … SET total_reserved = 100, version = 8 WHERE version = 7 and succeeds; the second matches no row and must re-read and retry, or fail. A CHECK (total_inventory - total_reserved >= 0) constraint backs both up.',
      types: [
        'Pessimistic: SELECT … FOR UPDATE row locks',
        'Optimistic: version number or timestamp check',
        'Compare-and-set on the value itself',
        'Database constraints (UNIQUE, CHECK) as the last guard',
        'Temporary holds with an expiry',
      ],
      tradeoffs:
        'Pessimistic locking costs throughput and risks deadlocks, worst when locks are held long or span many rows; optimistic control costs wasted work and retries, which collapse throughput under heavy contention; constraints are cheap but fail late, so users see “sold out” after the item looked available.',
      phrase:
        'Hotel bookings see low contention, so I’d use optimistic locking with a version column, backed by a CHECK constraint so inventory can never go negative.',
      hook: 'Lock first, or check at commit.',
      tldr: 'Lock when contention is high, check versions when it is low, and let constraints catch the rest.',
      details: [
        'Xu’s hotel comparison: pessimistic SELECT … FOR UPDATE is simple and serializes updates but risks deadlocks and scales poorly, so Xu does not recommend it there; optimistic locking with a version number (preferred to timestamps, because server clocks drift) fits because reservations run at about 3 per second; a database constraint is easy and also fits.',
        'Optimistic control degrades sharply under contention: if 1,000 clients read the same version, one write succeeds and 999 retry, round after round. DDIA adds that retries add load near capacity, while with spare capacity and low contention optimistic schemes beat pessimistic ones.',
        'Constraints are the last guard: UNIQUE (room_id, date) or CHECK (total_inventory - total_reserved >= 0) makes the database reject an overbooking even if application logic races. Xu’s caveats: many failures under contention, constraints are harder to version-control than code, and not every database supports them.',
        'Checkout holds: reserve the item with an expiry, as Acing’s Airbnb availability service locks a listing’s dates for about five minutes, then confirm on payment or let the hold lapse. Holds stop stock vanishing mid-checkout but strand it when users abandon, so expiry must be reliable.',
        'Databases detect deadlocks and abort one transaction, which the application must retry. Keep locked sections short and acquire locks in a consistent order, such as by row ID, to make deadlocks rarer.',
      ],
      quiz: {
        q: 'A hotel booking service handles about 3 reservations per second spread over thousands of room types. Which concurrency control fits best, following Xu’s analysis?',
        choices: [
          'SELECT … FOR UPDATE on each inventory row for the whole booking',
          'Serializable isolation on every query, including search pages',
          'A distributed lock in Redis around every room-type update',
          'Optimistic locking with a version column and a CHECK constraint',
        ],
        answer: 3,
        why: 'At low contention, version checks almost always succeed without holding locks, and the constraint rejects any overbooking that slips through. Pessimistic locks add waiting and deadlock risk for no benefit at this rate, serializable isolation on read-only search adds overhead and aborts where no invariant is at stake, and a Redis lock adds a second system whose failures can block bookings or grant the same room twice.',
      },
      refs: [
        { src: 'xu2', ch: 7, sec: 'Concurrency issues' },
        { src: 'ddia', ch: 7, sec: 'Serializable Snapshot Isolation (SSI)' },
        { src: 'acing', ch: 15, sec: '15.8' },
      ],
    },
    {
      id: 'consistency-models',
      title: 'Consistency models',
      difficulty: 'hard',
      meaning:
        'A consistency model is the contract for what reads may return from replicated data. Linearizability makes the system behave as if there were one copy with atomic operations, so every read sees the latest completed write; causal consistency guarantees only that effects never appear before their causes; eventual consistency promises only that replicas converge once writes stop.',
      why: 'Too weak a model produces bugs that surface only under faults or high concurrency; too strong a model pays coordination latency on every request and becomes unavailable during network problems. The right model differs per feature, even within one product.',
      when: 'Every replicated or cached path: locks and leader election, uniqueness and balance constraints, a file written and then processed through a queue, and user-facing feeds and counters.',
      example:
        'A web server writes a photo to file storage, then enqueues “resize it”. If storage is not linearizable, the queue can outrun storage replication, so the resizer fetches an old image or nothing and the thumbnail never matches the original (DDIA’s cross-channel example). The feed that shows the photo to followers can be eventually consistent.',
      types: [
        'Linearizability (strong consistency)',
        'Causal consistency',
        'Session guarantees: read-your-writes, monotonic reads, consistent prefix',
        'Eventual consistency (convergence)',
      ],
      tradeoffs:
        'Linearizability costs latency on every operation, at least proportional to the uncertainty in network delay, and makes cut-off replicas unavailable; causal consistency avoids both but needs dependency tracking; eventual consistency is cheapest and leaves the reasoning about stale reads to the application.',
      phrase:
        'I’d route username claims and the payment lock through linearizable, consensus-backed storage, and let feeds, likes and search be eventually consistent with read-your-writes for the author.',
      hook: 'Strong for invariants, eventual for views.',
      tldr: 'Linearizable where one value must be agreed, causal where order matters, eventual everywhere else.',
      details: [
        'Linearizability is a recency guarantee on single objects: once a write completes, every later read returns it, from any client. DDIA’s example: Bob reloads after hearing Alice announce the World Cup result, but his request hits a lagging replica that still shows the match in progress.',
        'Where it is required (DDIA): locks and leader election, since all nodes must agree who holds the lock, which is what ZooKeeper and etcd provide; hard uniqueness constraints such as usernames or one booking per seat; and cross-channel timing, when a second channel such as a queue can outrun replication.',
        'Which replication can be linearizable: single-leader with reads from the leader or synchronous followers (potentially), consensus algorithms (yes), multi-leader (no), leaderless quorums (assume not, especially with last write wins or sloppy quorums).',
        'Causal consistency orders cause before effect and leaves concurrent operations unordered, a partial order; snapshot isolation is causally consistent. DDIA calls it the strongest model that neither slows down for network delays nor becomes unavailable during network failures, and many cases thought to need linearizability need only causality.',
        'The session guarantees from replication lag (read-your-writes, monotonic reads, consistent prefix) sit between eventual and causal and are often all a user-facing path needs. Eventual consistency alone says nothing about when replicas converge, so DDIA suggests “convergence” as the better name.',
      ],
      quiz: {
        q: 'Which requirement needs linearizability rather than eventual or causal consistency?',
        choices: [
          'A like counter that may lag a few seconds behind',
          'Showing a reply only after the comment it answers',
          'Two users must never both claim the same username',
          'A user always sees their own profile edits on refresh',
        ],
        answer: 2,
        why: 'A hard uniqueness constraint needs every node to agree on one current value at the moment of the claim, effectively a linearizable compare-and-set. Reply-after-comment is a causal ordering requirement, seeing your own edits is read-your-writes, and a lagging like counter is fine eventually consistent; none of the three needs to pay linearizability’s latency.',
      },
      refs: [
        { src: 'ddia', ch: 9, sec: 'Linearizability' },
        { src: 'ddia', ch: 9, sec: 'Relying on Linearizability' },
        { src: 'ddia', ch: 9, sec: 'Ordering and Causality' },
        { src: 'ddia', ch: 9, sec: 'Consistency Guarantees' },
      ],
    },
    {
      id: 'cap-pacelc',
      title: 'CAP and PACELC',
      difficulty: 'hard',
      meaning:
        'CAP, stated precisely: when a network fault cuts replicas off from each other, a system must either keep linearizability, by refusing or delaying requests on the cut-off side, or stay available, by answering with possibly stale data. PACELC adds the normal case: else, with no partition, the choice is between latency and consistency.',
      why: 'The popular “pick 2 of 3” framing is wrong, because partitions are a fault you cannot opt out of, and it hides the cost paid every day: linearizable operations are slow even when the network is healthy. Interviewers want each feature’s partition behavior and its everyday latency cost.',
      when: 'Multi-region and multi-zone databases, leader placement, and any claim of “strong consistency” or “always available”; every critical path needs a stated partition behavior.',
      example:
        'Two datacenters lose their link. With single-leader replication, clients at the follower site can still read stale data but cannot write or read linearizably until the link returns: consistent, not available. With multi-leader replication, both sites keep accepting writes and reconcile conflicts later: available, not linearizable.',
      types: [
        'Consistent when partitioned: refuse or wait',
        'Available when partitioned: answer locally, reconcile later',
        'PACELC: PA/EL vs PC/EC systems',
        'A per-feature choice within one product',
      ],
      tradeoffs:
        'Choosing consistency costs availability during partitions and latency at all times; choosing availability costs conflict resolution and stale reads the product must tolerate. A CP or AP label on a whole database hides that one system behaves differently per operation and configuration.',
      phrase:
        'During a region partition I’d fail payment writes closed to keep one ledger and serve feed reads stale; even without partitions, linearizable cross-region writes cost a round trip.',
      hook: 'Partitioned: C or A; else L or C.',
      tldr: 'During a partition choose linearizability or availability; the rest of the time, consistency costs latency.',
      details: [
        'CAP is narrow (DDIA): it covers one consistency model, linearizability, and one fault, network partitions, and says nothing about network delays, dead nodes or other trade-offs, so it has little practical value for design. DDIA restates it as “either Consistent or Available when Partitioned” and advises against CP/AP labels.',
        'Linearizability is slow all the time, not only during faults: Attiya and Welch proved that its response time is at least proportional to the uncertainty of network delays, and many databases drop it for performance rather than fault tolerance (DDIA). Even RAM on a multi-core CPU is not linearizable without memory barriers.',
        'Xu’s framing for a key-value store: CA cannot exist because partitions are unavoidable; a CP system blocks writes while a replica is cut off, as banks do rather than show a stale balance; an AP system keeps accepting reads and writes and syncs after the partition heals.',
        'PACELC is Daniel Abadi’s extension, which Acing only names as further reading: with a partition (P), choose availability (A) or consistency (C); else (E), choose latency (L) or consistency (C). Dynamo-style stores tuned for small quorums lean PA/EL; consensus-backed stores such as etcd are PC/EC.',
        'Interview use: state behavior per path, such as “checkout fails closed during a partition; browsing serves cached data”, instead of calling the whole system CP or AP.',
      ],
      quiz: {
        q: 'A ledger keeps one leader in Virginia for global linearizability. Tokyo users report that every write is slow, although no network partition has occurred. What explains it?',
        choices: [
          'The system chose C under CAP, so Tokyo is partly unavailable',
          'Linearizable writes pay cross-region latency even with no fault',
          'Async followers in Tokyo make each write wait for them to catch up',
          'Clock skew between regions forces each write to wait for resync',
        ],
        answer: 1,
        why: 'With one leader, every Tokyo write makes a round trip to Virginia; linearizability charges that latency all the time, the “else, latency or consistency” half of PACELC that CAP ignores. Nothing is unavailable, so CAP’s partition choice is not in play; asynchronous followers never delay the leader’s writes; and a single-leader design does not wait on clock synchronization.',
      },
      refs: [
        { src: 'ddia', ch: 9, sec: 'The Cost of Linearizability' },
        { src: 'xu1', ch: 6, sec: 'CAP theorem' },
        { src: 'acing', ch: 3, sec: '3.11' },
      ],
    },
    {
      id: 'two-phase-commit',
      title: 'Two-phase commit (2PC)',
      difficulty: 'hard',
      meaning:
        'An atomic commit protocol across nodes. A coordinator asks every participant to prepare; a participant that votes yes promises it can commit whatever happens; the coordinator commits only if all voted yes, records the decision in its log, and then sends it to every participant, retrying until each one acts on it.',
      why: 'Sending commit to each node independently can leave some committed and others aborted after a constraint violation, a lost message or a crash, and a commit cannot be retracted once other transactions may have read it. 2PC makes the all-or-nothing decision in one place.',
      when: 'Database-internal transactions across partitions, or between a row and a term-partitioned index entry on another node (VoltDB, MySQL Cluster’s NDB), and XA transactions across heterogeneous systems such as a database plus a message broker; rarely between microservices.',
      example:
        'An order writes to the orders shard and the inventory shard. In the prepare phase both persist their writes and vote yes; the coordinator logs “commit”, its commit point, then sends commit to both. If it crashes right after logging, the inventory shard sits in doubt holding row locks until the coordinator recovers and resends the decision.',
      types: [
        'Database-internal distributed transactions',
        'Heterogeneous XA transactions (JTA in Java EE)',
        'Three-phase commit (assumes bounded delays)',
        'Heuristic decisions (manual escape hatch)',
      ],
      tradeoffs:
        'Atomicity across nodes costs extra disk forces (fsync) and network round trips, locks held for the whole protocol, and blocking when the coordinator fails; every participant must be up for any commit, so failures are amplified. DDIA cites MySQL distributed transactions running over 10× slower than single-node ones.',
      phrase:
        'I’d keep 2PC inside one database that supports it and avoid it across services: a crashed coordinator leaves participants holding locks in doubt, so I’d use a saga with an outbox instead.',
      hook: 'A yes vote is a promise.',
      tldr: 'Prepare everywhere, log the decision, then commit everywhere; a dead coordinator blocks everyone.',
      details: [
        'Two points of no return: a participant that votes yes has written its data durably and checked its constraints, and gives up the right to abort; the coordinator’s decision, once in its log (the commit point), is irrevocable and is retried until every participant applies it.',
        'If the coordinator fails after the votes, participants are in doubt: aborting alone is unsafe because another may have committed, and committing alone is unsafe because another may have aborted, so they keep their locks until it recovers from its log. A 20-minute coordinator restart means 20 minutes of locked rows; a lost log means locks held until an administrator steps in.',
        'Three-phase commit avoids blocking only with bounded network delay and response times, which real networks lack; nonblocking atomic commit needs a perfect failure detector, so 2PC remains in use. XA “heuristic decisions” let a participant decide alone in an emergency, which in practice means probably breaking atomicity.',
        'XA (from 1991) is a C API, not a network protocol, supported by PostgreSQL, MySQL, DB2, SQL Server and Oracle and by brokers such as ActiveMQ and IBM MQ. The coordinator is often a library inside the application server, making that server stateful and a single point of failure, and XA cannot detect deadlocks across systems or work with SSI.',
        'Why services avoid it (Acing appendix D, Xu): every service must implement the protocol, many systems cannot take part (Acing names Cassandra, MongoDB, Kafka and RabbitMQ), locks are held while waiting, the coordinator is a single point of failure, and every participant must be available for any commit. Sagas or TC/C take its place.',
      ],
      quiz: {
        q: 'In a 2PC transaction across two databases, both participants voted yes and the coordinator crashed before sending its decision. One participant times out waiting. What must it do?',
        choices: [
          'Wait, holding its locks, until the coordinator recovers',
          'Abort after the timeout, since no commit request arrived',
          'Commit after the timeout, since every participant voted yes',
          'Abort, and tell the other participant to abort as well',
        ],
        answer: 0,
        why: 'After voting yes, a participant is in doubt: the coordinator may already have logged commit and told the other database, so aborting alone can break atomicity, and it cannot commit alone because it does not know the outcome of every vote. The only safe move is to wait for the coordinator’s logged decision, which is why 2PC is called a blocking protocol and why in-doubt transactions hold locks.',
      },
      refs: [
        { src: 'ddia', ch: 9, sec: 'Atomic Commit and Two-Phase Commit (2PC)' },
        { src: 'ddia', ch: 9, sec: 'Distributed Transactions in Practice' },
        { src: 'acing', ch: 'D' },
        { src: 'xu2', ch: 12, sec: 'Distributed transaction: Two-phase commit' },
      ],
    },
    {
      id: 'saga-pattern',
      title: 'Sagas: choreography and orchestration',
      difficulty: 'hard',
      meaning:
        'A saga runs a cross-service business transaction as a sequence of local transactions, each committed in its own service’s database; when a step fails, compensating transactions undo the completed steps in reverse order. A saga of n steps needs up to 2n operations: the steps and their compensations.',
      why: 'Microservices own separate databases, and 2PC across them holds locks, needs every service up and is unsupported by many stores and brokers. A saga keeps each step local and available, trading isolation for eventual consistency through compensation.',
      when: 'Multi-service workflows that can expose intermediate states: order, payment, inventory and shipping; travel bookings across flight and hotel services; wallet transfers between partitions.',
      example:
        'Acing’s tour booking: the ticket and hotel services each reserve with state AWAITING_PAYMENT, then the payment service charges. If a reservation or the payment fails, the completed reservations are cancelled; once payment succeeds it is the pivot, and the later confirmations to CONFIRMED are retried until they succeed.',
      types: [
        'Choreography (services react to each other’s events)',
        'Orchestration (a coordinator state machine issues commands)',
        'Compensable, pivot and retriable steps',
        'TC/C (Try-Confirm/Cancel)',
        'Transaction supervisor for detection and repair',
      ],
      tradeoffs:
        'Sagas give up isolation: other requests see intermediate states, so you need pending statuses and semantic locks; compensations are business logic you must design, test and make idempotent; and debugging a failed flow means reconstructing state from events across services.',
      phrase:
        'I’d run checkout as an orchestrated saga: reserve stock, charge the card as the pivot, then retry confirmation; a failed charge triggers an idempotent stock release while the order shows PENDING.',
      hook: 'Commit locally, compensate globally.',
      tldr: 'Chain local transactions with compensations: no locks across services, and no isolation either.',
      details: [
        'Choreography: each service consumes the previous step’s event and emits its own, with no central coordinator. Acing notes lower latency and less traffic (its ticket and hotel steps run in parallel), but the flow is spread across every service’s code and grows hard to follow as services multiply; Xu adds that each service must keep its own state machine.',
        'Orchestration: an orchestrator, a finite-state machine holding only the step sequence and compensation logic, commands each service and consumes its result. It is easier to read and change, and it is Xu’s preferred choice for a digital wallet, at the cost of about twice the events of choreography (Acing) and an orchestrator that must be highly available.',
        'Compensations are semantic, not physical: refund a charge or release a hold rather than deleting rows, because others may already have seen the effects. They must be idempotent because messages are redelivered, and Acing’s rule is to log every compensating transaction, whether run manually or automatically.',
        'No isolation between steps: a booking in AWAITING_PAYMENT is visible to other requests, so model explicit pending states and treat them as semantic locks that other flows respect. In Acing’s terms, steps before the pivot are compensable and steps after it must be retriable.',
        'Xu’s digital-wallet comparison: 2PC holds database locks and depends on one coordinator; TC/C reserves in a Try phase and confirms or cancels in separate local transactions, can run steps in parallel, and suits latency-sensitive flows across many services; a saga runs steps in linear order and is the de facto microservice standard. Acing’s transaction supervisor, a periodic job that finds and repairs inconsistencies, should start as a manual review tool.',
      ],
      quiz: {
        q: 'In an orchestrated checkout saga, stock is reserved and the card is charged, then creating the shipment fails permanently because the address is invalid. What should the orchestrator do?',
        choices: [
          'Roll back all three steps with a distributed abort message',
          'Delete the payment and reservation rows so no trace remains',
          'Retry the shipment forever, since steps after payment cannot fail',
          'Refund the charge, then release the stock, each idempotently',
        ],
        answer: 3,
        why: 'Each step already committed in its own database, so the only way back is new compensating transactions in reverse order: refund the charge, then release the reservation, each safe to repeat if a message is redelivered. No distributed abort exists for committed local transactions, deleting rows destroys the audit trail others may rely on, and retrying forever only fits steps that can eventually succeed; a step that can fail permanently belongs before the pivot.',
      },
      refs: [
        { src: 'acing', ch: 5, sec: '5.6' },
        { src: 'xu2', ch: 12, sec: 'Distributed transaction: Saga' },
        { src: 'acing', ch: 5, sec: '5.5' },
        { src: 'xu2', ch: 12, sec: 'Comparison between TC/C and Saga' },
      ],
    },
  ],
};
