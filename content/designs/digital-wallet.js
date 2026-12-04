/** Design a digital wallet: balance transfers at 1 M TPS with reproducible balances (Xu Vol. 2 ch. 12, DDIA ch. 9, 11, 12). */
export const guided = {
  id: 'digital-wallet',
  title: 'Design a Digital Wallet',
  category: 'money-booking',
  difficulty: 'hard',
  tags: ['event sourcing', 'TC/C', 'saga', 'Raft', 'CQRS', 'two-phase commit'],
  concepts: [
    'back-of-envelope',
    'sharding',
    'acid-transactions',
    'two-phase-commit',
    'saga-pattern',
    'event-sourcing-cqrs',
    'storage-engines',
    'consensus',
    'idempotency',
    'reconciliation-auditing',
  ],
  refs: [
    { src: 'xu2', ch: 12 },
    { src: 'ddia', ch: 9, sec: 'Atomic Commit and Two-Phase Commit (2PC)' },
    { src: 'ddia', ch: 11, sec: 'Event Sourcing' },
    { src: 'ddia', ch: 12, sec: 'Enforcing Constraints' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'Users of a payment platform such as PayPal keep money in a digital wallet and can move it straight into another user’s wallet on the same platform, which is faster than a bank-to-bank transfer and usually free (Xu).',
        'Xu’s scope is the backend of one operation: a balance transfer between two wallets. Topping up from a bank card, paying online shops and foreign exchange are out of scope.',
        'Requirements (Xu): 1,000,000 transfers per second (TPS), at least 99.99% reliability, and transactional guarantees, so a transfer takes effect completely or not at all.',
        'Proving correctness: reconciling internal records against bank statements shows that balances differ but not how the difference arose. So the system must be reproducible: any historical balance can be rebuilt by replaying the data from the very beginning.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Atomic transfers: a debit without its credit, or a credit without its debit, must never be a final state, and two accounts must hold the same total after a transfer between them as before it.',
        'Throughput: 1 M TPS is far beyond one database node, so accounts must be sharded, and most transfers then touch two shards. That one fact drives the rest of the design.',
        'Reliability: at least 99.99%, and no acknowledged transfer may ever be lost, so every write must survive the loss of a machine.',
        'Reproducibility and auditability: every balance change is kept and can be replayed, so auditors can check any balance at any moment and verify a code change against past data.',
        'Responsiveness: a client should learn its transfer’s outcome at once rather than by polling. Xu sets no numeric latency target, but latency is what later decides between TC/C and a saga.',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Load: 1 M TPS is the capacity Xu asks for, so treat it as the peak. Each transfer is two database operations, a debit from one account and a credit to the other, so the data tier must handle 2 M operations/s.',
        'Nodes: a relational database on a typical data-center node handles a few thousand transactions per second (Xu cites TPC-E results). At an assumed 1,000 TPS per node, 2 M ÷ 1,000 = 2,000 nodes, not the 1,000 that counting transfers instead of operations would give.',
        'Sensitivity (Xu’s Table 12.1): at 100 TPS per node the system needs 20,000 nodes, at 1,000 it needs 2,000, and at 10,000 only 200. Node count, and hardware cost, falls in proportion to per-node throughput, so raising it is an explicit design goal.',
        'Target for the final design (our combination of Xu’s numbers): if each partition’s leader reaches 10,000 TPS, 2 M operations/s needs 200 partitions; in 3-node Raft groups that is 600 machines, still fewer than the 2,000 unreplicated database nodes.',
        'Downtime budget: 99.99% of a year’s 525,600 minutes leaves ≈ 53 minutes, about 4.4 minutes a month, which only automatic failover can meet.',
        'Event volume (assumed ~100 bytes per event, two events per transfer, 1 M TPS sustained): 2 M events/s × 100 B = 200 MB/s ≈ 17 TB a day ≈ 6.3 PB a year, before Raft keeps 3 copies. Replaying from the very beginning soon becomes impractical without snapshots.',
      ],
    },
    {
      name: 'API',
      points: [
        'POST /v1/wallet/balance_transfer is Xu’s only endpoint, in REST style. Request: from_account (the debit account), to_account (the credit account), amount, currency (an ISO 4217 code) and transaction_id, a UUID used for deduplication.',
        'Response: a status such as success, plus the transaction_id. The client creates the ID, so a retry after a timeout carries the same ID and is recognized as a repeat all the way down to the stored data (DDIA’s end-to-end operation identifier).',
        'amount is a string, not a double: protocols, software and hardware serialize floating-point numbers with different precision, which causes rounding errors, and values reach ~5 × 10^14 yen (Japan’s 2020 GDP) or shrink to 10^-8 bitcoin (a satoshi). Parse it only to display or calculate (Xu’s payment chapter).',
        'Balance reads (beyond Xu’s API, served by the CQRS query service): GET /v1/wallet/{account}/balance → { balance, currency, asOf }, with an optional ?at=<time> answered by replaying history to that moment, which is exactly what reproducibility buys.',
        'Internal commands (our sketch of Xu’s final flow): the coordinator sends each partition one leg of a transfer, such as { transaction_id, account: A, amount: −1 }, and the partition’s read path pushes back the execution status.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'State (Xu): the balances of all accounts, a map of account_id → balance. A key-value store fits; a relational table can serve as one, with the primary key as key and the row as value. In the final design each node keeps the map in a local RocksDB.',
        'Command list (on a partition’s leader) and event list (on every node of its Raft group): append-only files in strict order. An event is one validated change to one account, such as “A: −$1”, tagged with its transaction_id and stored in the order of the commands that produced it (the fields are our sketch).',
        'Phase status table, in a transactional database (Xu): the transaction’s ID and content, the Try status per participant (not sent yet, has been sent, response received), the second phase’s name (Confirm or Cancel) and status, and an out-of-order flag. The final design keeps it beside the coordinator.',
        'Snapshots: the complete state at one moment, for example daily at 00:00, written as one large binary file to object storage such as HDFS (Xu). Read views: balance tables and historical states that read-only state machines build for queries.',
        'Partition key: a hash of the account ID (Xu uses hash(key) % n, with n = 2 in his example). One account’s commands, events, balance and snapshots live in one partition, so a transfer between accounts in different partitions needs a distributed transaction.',
      ],
    },
    {
      name: 'High-level design: in-memory sharding and 2PC',
      points: [
        'First design (Xu): keep the account → balance map in a Redis cluster, because one Redis node cannot serve 1 M TPS. A key’s partition is accountID.hashCode() % partitionNumber, and ZooKeeper stores the partition count and every Redis node’s address as highly available configuration.',
        'A stateless wallet service, easy to scale horizontally, receives each transfer command, validates it and updates both balances, usually on two Redis nodes: −$1 on the node that holds A, +$1 on the node that holds B.',
        'Why it fails: nothing ties the two updates together. If the wallet service crashes after debiting A and before crediting B, the transfer is half done and $1 has vanished. Redis data is also not durable (Xu’s wrap-up).',
        'Second design: replace each Redis node with a transactional relational database. A local transaction is atomic, but one transfer still updates two databases, so it needs a distributed transaction: low-level, inside the databases (2PC), or high-level, in the application (TC/C or saga).',
        '2PC: the coordinator, here the wallet service, reads and writes on both databases, which lock the rows; it then asks each to prepare, and commits everywhere if all vote yes or aborts everywhere if any votes no. Prepare needs special database support, such as the X/Open XA standard.',
        'Why not 2PC: locks stay held while the coordinator waits on other nodes, and a participant that voted yes cannot decide alone, so a coordinator crash leaves it in doubt, holding its locks until the coordinator recovers (DDIA calls 2PC blocking). DDIA reports MySQL’s distributed transactions as over 10× slower than single-node ones.',
      ],
      diagram: ` transfer “A −$1 → B”
          │
          ▼
 wallet service (stateless, ×2) ─lookup─► ZooKeeper: partition count
          │                               and Redis node addresses
          ├──A: −$1──► Redis 1 {A: balance}
          └──B: +$1──► Redis 2 {B: balance}      Redis 3 {C: balance}
 partition = accountID.hashCode() % partitionNumber
 a crash between the two writes leaves A debited and B never credited`,
    },
    {
      name: 'Distributed transaction: Try-Confirm/Cancel',
      points: [
        'TC/C, a compensating transaction (Xu): in phase 1, Try, the coordinator asks every database to reserve resources; in phase 2 it asks them all to Confirm if every Try succeeded, or to Cancel if any failed. Each phase runs as separate local transactions that commit at once, whereas 2PC wraps both phases in one transaction.',
        'Xu’s example, $1 from A (balance $1) to C ($0): Try debits A and sends C a NOP; Confirm credits C and sends A a NOP. If C’s Try fails, say because a regulator froze C, A’s debit has already committed, so Cancel runs a new local transaction that adds the $1 back.',
        'Not 2PC (Xu’s Table 12.3): when phase 2 starts, 2PC’s local transactions are unfinished and locked, and phase 2 commits or aborts them; TC/C’s have already committed, and phase 2 runs new ones or undoes committed ones in business logic. TC/C works on any transactional database, but the application owns the complexity.',
        'Unbalanced state: after Try, A + C = $0 against $1 at the start, which breaks the accounting rule that a transaction preserves the sum, until Confirm restores it. The transactional guarantee still holds; the application simply sees intermediate states that 2PC keeps hidden inside the databases.',
        'Valid order (Xu’s Table 12.4): debit in Try, credit in Confirm. Crediting C first lets someone move the $1 out of C before a Cancel can take it back; debiting and crediting together in Try can leave C credited when A’s debit fails.',
        'Decision: TC/C over sharded relational databases, debit first. Cost: compensation code for every operation, a window in which money is in flight, and coordinator state that must survive restarts, which the next step handles.',
      ],
      diagram: `$1 from A to C   Try (phase 1)    Confirm (phase 2)   Cancel (phase 2)
account A ($1)   −$1 → A = $0     NOP                 +$1 → A = $1
account C ($0)   NOP              +$1 → C = $1        NOP
A + C            $0: unbalanced   $1: balanced        $1: balanced
each cell is a separate local transaction that commits at once;
Cancel replaces Confirm when any Try fails`,
    },
    {
      name: 'TC/C restarts and out-of-order execution',
      points: [
        'Restarts: if the wallet service restarts in the middle of a TC/C, it loses track of which transfers reached which phase and can neither finish nor undo them.',
        'Phase status table (Xu): store each TC/C’s progress in a transactional database: the transaction’s ID and content; the Try status for each database (not sent yet, has been sent, response received); the second phase’s name, Confirm or Cancel, derived from the Try results; its status; and an out-of-order flag.',
        'Placement: usually the database that holds the account being debited (Xu). A restarted coordinator reads the unfinished rows and resends what each still needs, so Try, Confirm and Cancel must be safe to repeat (our application of DDIA’s idempotence; Xu does not spell it out).',
        'Out-of-order execution (Xu’s example): the Try against A fails, so the coordinator sends Cancel to both A and C; but C’s database has network trouble and receives the Cancel before the Try, when there is nothing to cancel yet.',
        'Fix: a node may Cancel without having seen a Try. The early Cancel leaves a flag saying a Cancel arrived before any Try, and every Try first checks for that flag and fails if it is set; otherwise the late Try could reserve resources that no Cancel will ever release.',
        'Decision: write phase status before acting, and make Cancel tolerate a missing Try. Cost: an extra transactional write per phase, flags that every participant must keep and check, and failure paths that need as much testing as the happy path.',
      ],
    },
    {
      name: 'Distributed transaction: sagas vs TC/C',
      points: [
        'Saga (Xu; the de facto standard in microservices): operations run one after another in a fixed order, each an independent transaction on its own database. When one fails, compensating transactions roll back in reverse order to the first operation, so n operations need 2n prepared.',
        'For the transfer: A −$1, then C +$1, debit first as in TC/C; if C +$1 fails, A +$1 reverses the debit and the client gets an error. Xu’s fig. 12.13 also compensates the failed step (C −$1), but a failed local transaction has already rolled back, so only committed steps need undoing (our correction).',
        'Coordination: choreography, where each service subscribes to the others’ events and keeps its own state machine to decide what to do, which gets hard to manage with many services; or orchestration, where one coordinator issues every step in order. Xu prefers orchestration for a wallet.',
        'TC/C vs saga (Xu’s Table 12.5): both compensate (TC/C in its Cancel phase, a saga in rollback), both have a central coordinator (a saga in orchestration mode), both expose partially inconsistent states, and both are application logic. The difference: TC/C can run operations in any order, even in parallel; a saga only in sequence.',
        'Choosing (Xu): with no latency requirement or very few services, as in a two-account transfer, either works, and a saga follows the microservice trend; a latency-sensitive system with many operations favors TC/C.',
        'Decision: an orchestrated saga for the two-leg transfer. Cost, raised by Xu’s interviewer: a wrong amount entered at the application level commits cleanly, and with only current balances stored nobody can trace the root cause or audit every operation, which the next design fixes.',
      ],
    },
    {
      name: 'Event sourcing and CQRS',
      points: [
        'Why (Xu): auditors ask what a balance was at any given time, how we know past and current balances are correct, and how we prove the logic is still correct after a code change. Event sourcing, a technique from domain-driven design, answers all three by keeping every change.',
        'Command: an intended action from outside, such as “transfer $1 from A to C”, queued in FIFO order; it may be invalid, for example if A’s balance would go negative. Event: the result of a validated command, a fact in the past tense (“transferred $1 from A to C”) that must be applied.',
        'State is the account → balance map. A state machine validates each command against it, in order, and emits one event per account, “A: −$1” and “C: +$1”; a second state machine applies events to the balances. Generating events may involve randomness or I/O, but applying them must be deterministic.',
        'Reproducibility: changes are saved first as immutable history and the state store is only a view, so every replay yields the same states (diagram, last line). For the auditors: replay up to time t for the balance at t, recompute balances from events to check them, and run two code versions over the same events.',
        'CQRS: publish the events rather than the balances. One state machine owns writes, while read-only state machines build views: a balance table for queries, or the state over one period to investigate a possible double charge. Views lag behind but always catch up, so reads are eventually consistent.',
        'Decision: event sourcing with CQRS. Cost (Xu’s interviewer): this first version keeps commands and events in Kafka and state in a remote database, handles one command at a time and crosses the network at every step, so it is slow; and the history grows without end.',
      ],
      diagram: `write path
client ─“A −$1 → C”─► command queue ─► state machine ◄─read── state
                      (FIFO, Kafka)     │ validate         A $5, B $4,
                                        ▼                  C $3, D $2
                      event queue: “A: −$1” “C: +$1”          ▲
                              │                               │ update
                              ├─► state machine (apply) ──────┘
read path                     │ publish events
                              ▼
         read-only state machines ─► views ◄─query── query service
         (balances, a past period)
replay: A $5, C $3 ─A → C $1─► A $4, C $4 ─A → B $1─► A $3, B $5`,
    },
    {
      name: 'Deep dive: high-performance event sourcing',
      points: [
        'Go local (Xu): the first version kept commands and events in Kafka and state in a remote database, paying network transit at every step. Instead, append commands and events to files on the node’s own disk; appends are sequential writes, which disks and the operating system handle fast even on magnetic drives.',
        'Cache recent entries in memory, since they are processed right after they are written. mmap does both at once: it maps a file into memory as an array, so writes reach the file while the OS keeps recently used sections cached, and an append-only list is read back almost entirely from RAM.',
        'File-based state: a local SQLite (relational) or RocksDB (key-value) replaces the database server across the network. Xu picks RocksDB, whose log-structured merge-tree (LSM) is optimized for writes, with the most recent data cached for reads.',
        'Snapshots: periodically pause the state machine and save its state to a file. A restart, or a read-only state machine, loads the latest one and resumes from where it left off; finance wants one at 00:00 daily to verify that day’s transactions. They are large binary files, stored in object storage such as HDFS.',
        'Why snapshots matter (assumed rates): a partition applying 10,000 events/s accumulates 864 M events a day. Replaying at 1 M events/s takes ~14 minutes per day of history and ~3.6 days per year of it, so daily snapshots cap a rebuild at minutes.',
        'Decision: mmap’d local files, RocksDB state and daily snapshots in HDFS. Cost: the server is now stateful and a single point of failure (Xu), and mmap’d writes sit in the page cache until flushed, so new entries need a flush or replication before a transfer is acknowledged (general practice, not in the books).',
      ],
      diagram: `memory:  command list ─► state machine ─► event list
              ▲              │ ▲               ▲
              │ mmap         ▼ │               │ mmap
disk:    command file    RocksDB state     event file
                         (file + memory cache)
                              │ take snapshot, daily 00:00
                              ▼
               object store (HDFS) ─load snapshot─► read-only state machine`,
    },
    {
      name: 'Deep dive: reliable event sourcing with Raft',
      points: [
        'Reliability analysis (Xu): a node does data and computation. Lost computation can be rerun on another node, but lost data is lost forever, so reliability is about data, of which there are four kinds: the command list, the event list, the state and the snapshots.',
        'Only events need strong protection. State and snapshots can be regenerated by replaying events, while commands cannot regenerate events, because generating events may involve random numbers or external I/O. Events are the immutable facts that rebuild everything else.',
        'Replication must lose nothing and keep entries in the same order on every node, so Xu uses consensus; DDIA explains that Raft implements total order broadcast, the same messages in the same order everywhere. Raft keeps the lists identical while more than half the nodes are up: 3 nodes tolerate 1 failure, 5 tolerate 2.',
        'Raft node group (Xu’s fig. 12.24): 3 event-sourcing nodes, at most one of them leader. The leader turns users’ commands into events and appends them to its event list, and Raft replicates the new events to the followers. Every node applies the list to its own state, so identical lists give identical balances.',
        'Leadership (DDIA): Raft numbers leaders with terms, and a leader needs a majority to accept each entry, so a deposed leader cannot commit anything, and a node cut off with the minority stops instead of diverging. A Raft node is a leader, a candidate or a follower (Xu).',
        'Decision: one 3-node Raft group per partition, applying an event only after a majority holds it. Cost: a consensus round trip on every write, 3 copies of every event, a partition that stalls if it loses its majority, and throughput capped by what one leader can validate, which the next step addresses.',
      ],
      diagram: `user ─command─► leader: command list ─► state machine ─► event list
                                                             │ Raft
                                  ┌──────────────────────────┤
                                  ▼                          ▼
                       follower 1: event list    follower 2: event list
every node applies its own event list to its own state;
an event counts once 2 of the 3 nodes hold it`,
    },
    {
      name: 'Deep dive: distributed event sourcing',
      points: [
        'Two limits remain (Xu): with CQRS a client cannot tell when its transfer took effect, so it polls; and one Raft group’s capacity is limited, because its leader validates commands one at a time (lock-free but bound to one CPU core, DDIA’s serial execution), so 1 M TPS needs sharding.',
        'Pull vs push (Xu): polling the read-only state machine is not real time and can overload the service. A reverse proxy that forwards commands and polls for the client simplifies clients but is still not real time; having the read-only state machine push each status to the proxy the moment it sees the event is.',
        'Sharding (Xu’s fig. 12.28): partition accounts by a hash of the key (his example: A in partition 1, C in partition 2). Each partition is a Raft group with its own reverse proxy; since every group now answers synchronously, a TC/C or saga coordinator with a phase status table can treat groups like databases.',
        'Saga flow (Xu’s fig. 12.29): the coordinator records the transfer in its phase status table and sends A: −$1 to partition 1, whose Raft leader validates it, turns it into an event, replicates and applies it; the read path pushes success back, the coordinator records it, and C: +$1 runs on partition 2 likewise.',
        'Alternative (DDIA ch. 12): log the transfer once under its request ID, then derive a debit instruction for A’s partition and a credit for C’s, each carrying the request ID so consumers can deduplicate. Both apply exactly once with no atomic commit; an overdraft check runs first in a processor partitioned by payer.',
        'Decision: hash-partitioned Raft groups behind reverse proxies with pushed status, and an orchestrated saga for cross-partition transfers (Xu’s choice; DDIA’s approach drops the coordinator but completes asynchronously). Cost: two consensus rounds in sequence plus coordinator writes per transfer, money briefly in flight, and a phase status table as critical as the partitions.',
      ],
      diagram: `user ─transfer─► coordinator (saga or TC/C) ◄─► phase status table
                  │ ▲                   │ ▲
      1st: A: −$1 ▼ │ status            ▼ │ 2nd: C: +$1, status
           reverse proxy 1       reverse proxy 2
                  │ ▲ pushed            │ ▲ pushed
                  ▼ │                   ▼ │
       partition 1 (account A)  partition 2 (account C)
       3-node Raft group:       3-node Raft group:
       events → RocksDB,        events → RocksDB,
       read-only state machine  read-only state machine`,
    },
    {
      name: 'Failure handling',
      points: [
        'Coordinator crash mid-transfer: the phase status table, written before each step, shows which legs finished, so the restarted coordinator resends the next leg or runs the compensation. Partitions drop a leg whose transaction_id they already applied, so a resend takes effect once (DDIA’s end-to-end request ID).',
        'Raft leader crash (Xu): Raft elects a new leader from the healthy nodes and service continues. If the crash came before a command became an event, the client times out or gets an error and resends the command to the new leader; if the event had in fact committed, the transaction_id makes the resend harmless.',
        'Follower crash (Xu): requests to it fail, and Raft retries indefinitely until it restarts or is replaced; a 3-node group keeps committing with 2. Losing 2 of 3 stops writes to that partition only, because the minority side must never diverge (DDIA).',
        'Rejected leg: insufficient funds or a frozen account produces no event, only a failure status. The saga compensates the legs that finished (A: +$1); TC/C cancels, and the out-of-order flag covers a Cancel that arrives before its Try.',
        'Lost or corrupt local files: state and snapshots are rebuilt from the latest good snapshot plus the replicated event list (Xu). DDIA suggests hashes over the event storage to detect corruption, and rerunning the derivation to check derived state.',
        'Bugs: if the apply logic was wrong, fix it and rebuild every view by replaying. If validation accepted a wrong transfer, the event is now a fact, so issue a compensating transfer, as accountants add a correcting entry rather than erase one (DDIA).',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Xu does not cover monitoring for this design; the signals below are general practice, not in the books, except where noted.',
        'Transfer latency (p99) from command to pushed status, split into coordinator time and time per partition, and each partition’s throughput against what its leader can validate.',
        'Raft health per group: leader elections per hour, commit latency and follower lag. Page at once when a group runs on a bare majority, because one more failure stops its partition.',
        'Stuck transactions: phase status rows not in a final state after a threshold, and the rate of compensations and Cancels. Xu’s payment chapter uses the same idea: a scheduled job alerts when an in-flight payment does not finish in time.',
        'Read path: how far each read-only state machine trails its event list, and failed pushes to reverse proxies; a growing gap means callers wait or fall back to polling.',
        'Integrity: with only internal transfers in scope, the sum of all balances never changes, so every daily 00:00 snapshot must total the same as the last, and an independent replay of the day must reproduce it exactly (DDIA’s “trust, but verify”).',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Path (Xu): sharded Redis lacks atomicity and durability; 2PC over sharded databases blocks; TC/C and sagas make transfers atomic in the application but leave nothing to audit; event sourcing adds reproducibility; local files, mmap and RocksDB make it fast; Raft makes it reliable; partitions, pushed status and a coordinator make it scale.',
        'Tradeoffs accepted: money briefly in flight during a cross-partition transfer, eventually consistent read views, two sequential consensus rounds per such transfer, compensation logic in application code, 3× storage for events, and a history that grows forever.',
        'Next steps (our suggestions, not in the books): move old events to cheaper storage behind snapshots, keep reconciling against bank statements, add the scoped-out features (bank top-ups, merchant payments, foreign exchange), and spread a very hot account, such as a large merchant’s, over sub-accounts so one partition’s leader does not become the bottleneck.',
      ],
    },
  ],
  summary:
    'A wallet that transfers balances at 1 M TPS with 99.99% reliability, transactional guarantees and reproducibility performs 2 M database operations/s, about 2,000 nodes at 1,000 TPS each, so per-node throughput is the lever. Sharding balances in Redis, with ZooKeeper holding the shard map, cannot make the debit and the credit atomic, and 2PC across sharded databases holds locks and blocks when its coordinator fails, so atomicity moves into the application: Try-Confirm/Cancel (debit in Try, credit in Confirm, a phase status table, an out-of-order flag) or an orchestrated saga. Event sourcing provides reproducibility: a deterministic state machine validates commands into immutable events, balances are a view rebuilt by replay, and CQRS read-only state machines serve queries. Commands and events go to local mmap’d files, state to RocksDB and daily snapshots to HDFS; a 3-node Raft group replicates each partition’s events; reverse proxies receive pushed status; and a saga coordinator runs cross-partition transfers, deduplicated by transaction ID.',
};

export const practice = {
  prompt:
    'Design the backend of a digital wallet on a payment platform like PayPal: balance transfers between two users’ wallets at 1,000,000 transfers per second, at least 99.99% reliability, transactional guarantees, and the ability to rebuild any historical balance by replaying the data from the very beginning.',
  stages: [
    {
      q: 'What do you clarify before designing the wallet, and why is reconciliation alone not enough?',
      sample:
        'Only balance transfers between two wallets on the same platform are in scope, at 1 million transfers per second with at least 99.99% reliability; foreign exchange is out. Transactional guarantees are enough, so a transfer happens completely or not at all. Reconciliation against bank statements only shows that records disagree, not how a difference arose, so the system must also be reproducible: any historical balance can be rebuilt by replaying the data from the very beginning.',
      keywords: [
        ['balance transfer', 'transfer'],
        ['1 million', 'million'],
        ['99.99', 'reliability'],
        ['transactional', 'atomic', 'all or nothing'],
        ['reproducible', 'reproducibility', 'replay'],
        ['reconciliation', 'bank statement'],
      ],
    },
    {
      q: 'Estimate how many database nodes 1 M transfers per second needs, and show how per-node throughput changes the answer.',
      sample:
        'Each transfer is two operations, a debit and a credit, so 1 million transfers per second means 2 million database operations per second. A relational node handles a few thousand transactions per second, so at an assumed 1,000 per node that is 2,000 nodes; at 100 per node it is 20,000, and at 10,000 per node only 200. Node count falls in proportion to per-node throughput, which is why the design moves state and logs onto local files and RocksDB.',
      keywords: [
        ['two operations', 'debit and a credit', 'debit'],
        ['2 million', 'two million'],
        ['2,000', '2000'],
        ['per node', 'per-node'],
        ['20,000', '200'],
      ],
    },
    {
      q: 'What does the transfer API look like, and what data does the event-sourced wallet store, and where?',
      sample:
        'POST /v1/wallet/balance_transfer takes from_account, to_account, an amount as a string rather than a double to avoid rounding errors, a currency code and a transaction_id UUID used for deduplication. Each partition, chosen by a hash of the account ID, keeps an append-only command list and event list in local files through mmap, and the state, an account-to-balance map, in RocksDB. Daily snapshots of the state go to object storage such as HDFS, and a phase status table in a transactional database tracks each cross-partition transfer.',
      keywords: [
        ['balance_transfer', 'post'],
        ['transaction_id', 'deduplication', 'uuid'],
        ['string', 'rounding'],
        ['event list', 'append-only'],
        ['rocksdb', 'key-value'],
        ['snapshot', 'hdfs'],
      ],
    },
    {
      q: 'Walk through a transfer of $1 from account A to account C when the two accounts live in different partitions of the final design.',
      sample:
        'A saga coordinator records the transfer in its phase status table and sends A minus $1 to partition 1 first, because the debit must precede the credit. Partition 1’s Raft leader validates the balance, turns the command into an event, replicates it to a majority and applies it; the read-only state machine pushes the success status through the reverse proxy to the coordinator, which records it. Then C plus $1 runs on partition 2 the same way, and the user gets the result once both legs succeed.',
      keywords: [
        ['saga', 'coordinator'],
        ['phase status', 'status table'],
        ['raft', 'leader'],
        ['validate', 'event'],
        ['push', 'reverse proxy'],
        ['debit', 'first'],
      ],
    },
    {
      q: 'Why not run two-phase commit across the sharded databases, and how does Try-Confirm/Cancel handle a failure, a restart or an out-of-order Cancel?',
      sample:
        'In 2PC the local transactions stay locked until the coordinator decides, and a coordinator crash after the yes votes leaves participants in doubt, blocked on those locks. TC/C commits each phase as its own local transaction: Try debits A and sends C a no-op, then Confirm credits C, or Cancel adds the $1 back to A if any Try failed. A phase status table records progress so a restarted wallet service can finish. A Cancel that arrives before its Try sets an out-of-order flag, and the late Try sees the flag and fails.',
      keywords: [
        ['lock', 'locked', 'blocking'],
        ['in doubt', 'coordinator'],
        ['try', 'confirm'],
        ['cancel', 'compensating'],
        ['phase status', 'status table'],
        ['out-of-order', 'flag'],
      ],
    },
    {
      q: 'Why event sourcing, which data must be replicated, and what happens when a partition’s Raft leader crashes?',
      sample:
        'Event sourcing keeps every validated change as an immutable event and treats balances as a view, so replay reproduces any past balance. State and snapshots can be rebuilt from events, but commands cannot regenerate events, whose generation may involve randomness or I/O, so only the event list needs strong replication, in 3-node Raft groups that survive one failure. When a leader crashes, Raft elects a new one; a command that never became an event times out and is resent with the same transaction ID, so any duplicate is dropped. The price is a consensus round trip on every write.',
      keywords: [
        ['immutable', 'event'],
        ['replay', 'reproduce'],
        ['event list', 'only events'],
        ['raft', 'majority'],
        ['resend', 'resent', 'retry'],
        ['transaction id', 'duplicate'],
      ],
    },
  ],
  summary:
    'I would build the wallet on event sourcing. Each transfer is a debit and a credit, so 1 M transfers per second is 2 M operations/s, about 2,000 database nodes at 1,000 TPS each, which makes per-node throughput the lever. Sharded Redis cannot make the two updates atomic and 2PC blocks on locks and on its coordinator, so atomicity moves into the application: TC/C, debiting in Try and crediting in Confirm, or an orchestrated saga, both tracked in a phase status table. A deterministic state machine turns commands into immutable events, balances are a replayable view, and CQRS read-only state machines serve queries. Each partition keeps mmap’d command and event files and RocksDB state locally, snapshots daily to HDFS and replicates events in a 3-node Raft group; reverse proxies get status pushed, and a saga coordinator runs cross-partition transfers, deduplicated by transaction ID.',
};
