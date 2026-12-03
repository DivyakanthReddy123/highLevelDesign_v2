/** Module 09 — Distributed Systems Core. Partial failure, unreliable clocks, ordering, consensus and coordination: the problems underneath every distributed design. */
export default {
  id: 'distributed-systems',
  title: 'Distributed Systems Core',
  summary: 'Reason about partial failure, unreliable clocks, ordering and consensus, the problems underneath every distributed design.',
  cards: [
    {
      id: 'partial-failures-timeouts',
      title: 'Partial failures and timeouts',
      difficulty: 'hard',
      meaning:
        'In a distributed system some components fail while others keep working, and the network can lose, delay, duplicate or reorder messages. A caller that hears nothing cannot tell a lost request from a dead or paused node or a lost response, so a timeout is the only general failure detector, and it can be wrong.',
      why: 'Every remote call can end in “no answer yet”, and the system still has to decide whether to retry, fail over or give up. A timeout that fires too eagerly declares healthy nodes dead and shifts their load onto others; one that waits too long leaves users stalled behind a crashed node.',
      when: 'Whenever you set an RPC deadline, a health-check interval or a failover timeout, design retries, or explain what happens when a dependency stops answering. Symptoms of bad choices: failover storms during load spikes, duplicate side effects after retries, and requests hanging for minutes behind a dead dependency.',
      example:
        'Checkout calls payments with a 200 ms timeout while payments’ p99 is 180 ms. A garbage-collection pause pushes payments’ latency past 400 ms, so many calls time out and are retried, adding load to an already slow service, and some of the timed-out charges had in fact succeeded. Setting the deadline from the measured p99.9, capping retries with backoff and sending an idempotency key fixes both problems.',
      types: [
        'Lost request or lost response',
        'Queueing delay (switch, OS run queue, hypervisor, TCP flow control)',
        'Node crash or long process pause',
        'Asymmetric fault (a link that works in one direction only)',
        'Fixed timeout chosen from measured round trips',
        'Adaptive timeout (Phi Accrual failure detector)',
      ],
      tradeoffs:
        'Short timeouts detect crashes quickly but misfire on slow-but-alive nodes, triggering needless failovers, duplicated work and cascading overload. Long timeouts avoid false alarms but make users wait through every real failure. Adaptive detectors follow jitter but still guess, and tolerating partial failure at all costs redundancy, retries and idempotency on every remote path.',
      phrase:
        'A timeout can’t tell me whether the payment service is dead, slow or already processed my request, so I’d set deadlines from measured p99.9 latency, cap retries, and make the call idempotent.',
      hook: 'Silence is not a diagnosis.',
      tldr: 'No reply can mean lost, slow or dead; timeouts only guess, so size them from data and make retries safe.',
      details: [
        'DDIA lists six outcomes of an unanswered request: the request was lost, it is waiting in a queue, the remote node crashed, the node is paused (for example by garbage collection), the node processed it but the response was lost, or the response is delayed. To the sender they look identical, and a request it has given up on may still be delivered later.',
        'If the network guaranteed delivery within d and every node answered within r, 2d + r would be a safe timeout. Asynchronous packet networks and ordinary servers guarantee neither, so DDIA advises measuring round-trip distributions over a long period and many machines, or adapting continuously: a Phi Accrual detector (used in Akka and Cassandra) scales its suspicion by observed jitter, much as TCP sets its retransmission timeout.',
        'Most delay variance is queueing: a switch port fed by several senders (dropping packets when its queue fills), a busy CPU’s run queue, a hypervisor pausing a VM for tens of milliseconds while another VM runs, and TCP flow control holding data at the sender. Queues grow fastest near full utilization, so latency spikes and false timeouts cluster at peak load.',
        'Declaring a slow node dead is not free: its work moves to other nodes and onto the network, which can overload them in turn, and if it was alive, an action such as sending an email may happen twice. In the extreme, DDIA notes, all nodes declare each other dead and everything stops.',
        'Faults are routine: one study DDIA cites counted about 12 network faults a month in a medium-sized data center, half isolating a single machine and half a whole rack. A switch software upgrade has delayed packets for over a minute, and a network interface can drop all inbound packets while still sending. Inject such faults deliberately, as Chaos Monkey does.',
      ],
      quiz: {
        q: 'Service A calls service B with a 100 ms timeout. B’s median latency is 20 ms, but during B’s nightly batch its p99 reaches 300 ms, and A’s retries then push B into overload. What is the best fix?',
        choices: [
          'Cut the timeout to 50 ms so that slow calls are abandoned sooner',
          'Retry each timed-out call immediately, up to five times in a row',
          'Set the timeout from B’s measured latency and cap retries with backoff',
          'Move the calls from TCP to UDP to avoid retransmission delays',
        ],
        answer: 2,
        why: 'A 100 ms deadline against a 300 ms p99 declares a slow-but-alive B failed, and every retry adds load exactly when B is queueing. Sizing the timeout from the measured distribution (or adapting it) and capping retries with backoff breaks the feedback loop. A shorter timeout misfires more often, immediate retries multiply the overload, and UDP drops TCP’s retransmissions but not B’s queueing delay.',
      },
      refs: [
        { src: 'ddia', ch: 8, sec: 'Timeouts and Unbounded Delays' },
        { src: 'ddia', ch: 8, sec: 'Unreliable Networks' },
        { src: 'ddia', ch: 8, sec: 'Faults and Partial Failures' },
        { src: 'ddia', ch: 8, sec: 'Detecting Faults' },
      ],
    },
    {
      id: 'unreliable-clocks',
      title: 'Unreliable clocks',
      difficulty: 'hard',
      meaning:
        'Every machine keeps time with its own drifting quartz oscillator. A time-of-day clock returns wall-clock time, kept in sync by NTP, and can jump backward or forward; a monotonic clock only moves forward and measures durations on one machine. Neither gives machines an exact, shared “now”.',
      why: 'Code that orders events, expires leases or resolves conflicts by comparing timestamps from different machines silently loses data when clocks disagree by a few milliseconds. Unlike a dead CPU or network card, a drifting clock breaks nothing visibly, so the damage appears as quietly dropped writes rather than errors.',
      when: 'Whenever a design compares timestamps across machines: last-write-wins conflict resolution, lease or lock expiry, Snowflake-style IDs, cache TTLs, log correlation, or deciding which request came first. Also whenever you measure a timeout or a latency, which must use the monotonic clock.',
      example:
        'In DDIA’s example, client A writes x = 1 on node 1, stamped 42.004 s. Client B then increments x to 2 on node 3, whose clock runs under 3 ms behind, stamped 42.003 s. Node 2 receives both writes, keeps the “later” x = 1 under last-write-wins and discards B’s increment, and nobody receives an error.',
      types: [
        'Time-of-day clock (CLOCK_REALTIME, System.currentTimeMillis)',
        'Monotonic clock (CLOCK_MONOTONIC, System.nanoTime)',
        'NTP synchronization: slewing vs stepping',
        'GPS receivers, atomic clocks and PTP for tighter bounds',
        'Confidence intervals (Spanner’s TrueTime)',
        'Logical clocks (counters instead of oscillators)',
      ],
      tradeoffs:
        'Trusting wall clocks is simple and coordination-free but silently corrupts ordering under skew. Tighter synchronization (GPS, atomic clocks, PTP) costs hardware and operational effort, and confidence-interval schemes such as Spanner’s add a wait to every commit. Logical clocks order events safely but carry no real-time meaning, so they cannot drive expiries or “last five minutes” queries.',
      phrase:
        'I won’t order writes across nodes by wall-clock time, because a few milliseconds of skew silently drops writes under last-write-wins. Timeouts use the monotonic clock, and ordering uses version numbers or a single sequencer.',
      hook: 'A timestamp is a range, not a point.',
      tldr: 'Measure durations with monotonic clocks, never order cross-machine events by wall-clock timestamps, and treat readings as intervals.',
      details: [
        'Drift and sync accuracy (DDIA): Google assumes 200 ppm of drift for its servers, which is 6 ms for a clock resynchronized every 30 seconds and 17 seconds for one synchronized once a day. Over the public internet NTP manages tens of milliseconds at best; one experiment measured a 35 ms minimum error, with spikes of about a second when network delay jumped.',
        'Clocks jump: a clock too far from its NTP server may be stepped back, leap seconds produce 59- or 61-second minutes, a VM’s clock leaps forward after the hypervisor pauses it, and a node firewalled off from NTP can drift unnoticed. NTP may slew the monotonic clock’s rate by up to 0.05% but never makes it jump, which is why durations belong on it.',
        'Last-write-wins hazards (DDIA): a node with a lagging clock cannot overwrite values written by a fast-clocked node until the skew has elapsed, LWW cannot tell sequential writes from truly concurrent ones, and millisecond timestamps can tie. Detect concurrency with version vectors, or make keys write-once, as Cassandra users do by keying each write with a UUID.',
        'Spanner’s TrueTime returns [earliest, latest] instead of a point. Two non-overlapping intervals are certainly ordered, so Spanner waits out the interval’s width before committing a read-write transaction; a GPS receiver or atomic clock in each data center keeps the uncertainty around 7 ms, which bounds that wait.',
        'Process pauses break leases: DDIA’s leader checks that its lease has at least 10 s left, then a 15 s pause lets the lease expire while the thread still believes it holds it. Stop-the-world GC pauses have lasted minutes, and VM suspension, swapping, SIGSTOP and slow disk I/O pause threads too. Monitor clock offsets and remove nodes that drift too far.',
      ],
      quiz: {
        q: 'A multi-region store resolves conflicting writes by last-write-wins on server timestamps. Users report that some profile edits, made seconds after an earlier edit, “never saved”, yet nothing was logged. What is the most likely cause?',
        choices: [
          'Clock skew gave the newer edit an older timestamp, so LWW dropped it',
          'Replication lag delayed the edit, and users read a stale replica',
          'A network partition rejected the edit because no quorum was reachable',
          'Monotonic clocks on two servers drifted until their readings tied',
        ],
        answer: 0,
        why: 'Last-write-wins keeps the highest timestamp, so a node whose clock lags stamps a causally later edit as older, and the edit is discarded without an error: exactly “never saved, nothing logged”. Replication lag shows stale data only until the replica catches up, a missing quorum returns an error to the client, and monotonic clocks are not comparable across machines, so they are never used as write timestamps.',
      },
      refs: [
        { src: 'ddia', ch: 8, sec: 'Relying on Synchronized Clocks' },
        { src: 'ddia', ch: 8, sec: 'Clock Synchronization and Accuracy' },
        { src: 'ddia', ch: 8, sec: 'Monotonic Versus Time-of-Day Clocks' },
        { src: 'ddia', ch: 8, sec: 'Process Pauses' },
      ],
    },
    {
      id: 'logical-clocks',
      title: 'Lamport timestamps and vector clocks',
      difficulty: 'hard',
      meaning:
        'Logical clocks order events with counters instead of physical time. A Lamport timestamp is a (counter, node ID) pair giving a total order consistent with causality; a vector clock, or version vector, keeps one counter per node, so comparing two vectors shows whether one event happened before the other or the two were concurrent.',
      why: 'Physical timestamps can place a causally later write before its cause. Logical clocks capture happens-before exactly: if A could have influenced B, A is ordered first. Vector clocks go further and detect concurrent writes, so a replicated store can keep both versions for merging instead of silently dropping one.',
      when: 'Multi-leader or leaderless replication that must detect conflicting writes (Dynamo-style stores, Riak), causally consistent replication, sync for offline clients, and any time someone proposes ordering by wall clocks. When a decision must be final the moment it is made, such as claiming a username, use total order broadcast or consensus instead.',
      example:
        'Xu’s key-value store: server Sx writes D1 [(Sx, 1)], then D2 [(Sx, 2)]. Two clients both read D2; one writes D3 through Sy, giving [(Sx, 2), (Sy, 1)], the other D4 through Sz, giving [(Sx, 2), (Sz, 1)]. Neither vector dominates, so the next reader receives both, resolves the conflict and writes D5 through Sx as [(Sx, 3), (Sy, 1), (Sz, 1)].',
      types: [
        'Happens-before relation (causal partial order)',
        'Lamport timestamp: (counter, node ID)',
        'Vector clock / version vector: one counter per node',
        'Dotted version vectors (Riak 2.0)',
        'Total order broadcast, when the order must be final',
      ],
      tradeoffs:
        'Lamport timestamps cost a few bytes but cannot reveal concurrency, so they cannot tell a conflict from an overwrite. Vector clocks detect conflicts but grow with every node that writes a key, push merge logic onto clients, and lose precision when pruned. Neither says when an order is final, which is what uniqueness checks need.',
      phrase:
        'Wall clocks can’t order these writes safely, so I’d attach version vectors: a dominating vector means an overwrite; if neither dominates, the writes are concurrent and both siblings go back for merging.',
      hook: 'Count causes, not seconds.',
      tldr: 'Lamport timestamps totally order events consistently with causality; vector clocks also reveal which writes were concurrent.',
      details: [
        'Happens-before (DDIA): A happens before B if B knew about, depended on or built on A; if neither knew of the other, they are concurrent, whatever their wall-clock times. Causality is therefore a partial order, while linearizability imposes one total order on all operations.',
        'Lamport’s rule: every node and client tracks the largest counter it has seen and sends it with each request, and a node receiving a larger value moves its own counter up to it. In DDIA’s figure, node 1, at counter 1, receives a maximum of 5 from client A, so its next operation gets 6. Ties break on node ID, so every timestamp is unique.',
        'Why Lamport timestamps are not enough: to grant a username, a node must know right now that no other node holds an earlier-stamped claim, which means asking every node and stalling if any is unreachable. The total order is known only after all operations are collected; total order broadcast fixes the order at delivery time, and is equivalent to consensus.',
        'Comparing vectors (Xu): X is an ancestor of Y if every counter in Y is greater than or equal to its counterpart in X, as with [(s0, 1), (s1, 1)] and [(s0, 1), (s1, 2)]. They conflict if each has some counter larger than the other’s, as with [(s0, 1), (s1, 2)] and [(s0, 2), (s1, 1)].',
        'Costs (Xu, DDIA): clients must implement merging, and an item removed in one sibling reappears after a union merge unless the removal is kept as a tombstone, or CRDTs do the merge. Vectors grow with every writer, so Dynamo caps their length and drops the oldest pairs, accepting imprecise ancestry; per Xu, Amazon had not hit that problem in production.',
      ],
      quiz: {
        q: 'Two users edit the same document at the same moment through different replicas of a leaderless store. Which metadata lets the store detect that the edits conflict, rather than silently keeping one?',
        choices: [
          'A Lamport timestamp on each write, keeping the larger value',
          'A synchronized wall-clock timestamp with microsecond precision',
          'A per-key sequence number assigned independently by each replica',
          'A version vector with one counter per replica that wrote the key',
        ],
        answer: 3,
        why: 'Version vectors show concurrency directly: if neither vector is greater than or equal to the other in every entry, neither write saw the other, so both are kept as siblings. A Lamport timestamp always produces a total order and cannot tell concurrent writes from sequential ones, finer wall-clock precision does nothing about skew, and counters assigned independently per replica cannot be compared across replicas.',
      },
      refs: [
        { src: 'ddia', ch: 9, sec: 'Sequence Number Ordering' },
        { src: 'ddia', ch: 5, sec: 'Detecting Concurrent Writes' },
        { src: 'xu1', ch: 6, sec: 'Inconsistency resolution: versioning' },
        { src: 'ddia', ch: 9, sec: 'Ordering and Causality' },
      ],
    },
    {
      id: 'consensus',
      title: 'Consensus and coordination services',
      difficulty: 'hard',
      meaning:
        'Consensus gets a group of nodes to decide a value, or a sequence of values, such that no two nodes decide differently (agreement), none decides twice (integrity), only a proposed value can be chosen (validity), and every node that does not crash eventually decides (termination). Coordination services such as ZooKeeper and etcd package it for applications.',
      why: 'Leader election, atomic commit, uniqueness constraints, locks and totally ordered logs all reduce to consensus. Built ad hoc from timeouts and heartbeats they produce split brain and lost writes; a proven protocol keeps every node’s decisions consistent and keeps deciding while a majority is up.',
      when: 'When exactly one node must win (a leader, a lock holder, a partition owner, the last seat), when replicas must apply the same writes in the same order, and when a cluster needs an agreed membership list or configuration. Keep that small, slowly changing metadata in a coordination service, never the main data.',
      example:
        'A five-node etcd cluster survives two node failures, because any three still form a majority. Three replicas of a billing scheduler each try to create the key /scheduler/leader tied to a 10 s lease; one create succeeds and the others watch the key. When the winner stops renewing, the lease expires, the key disappears and a standby’s create succeeds.',
      types: [
        'Majority quorum: 2f + 1 voters tolerate f failures',
        'Raft (terms, elected leader, replicated log)',
        'Paxos and Multi-Paxos (ballot numbers)',
        'Zab (ZooKeeper) and Viewstamped Replication',
        'Coordination services: ZooKeeper, etcd, Consul',
      ],
      tradeoffs:
        'Every decision waits for a majority round trip, so writes are slower than with asynchronous replication, and a partitioned minority cannot make progress at all. Clusters need 3 or 5 voters and usually fixed membership; in networks with variable delay, false timeouts cause repeated elections, and the service becomes a critical dependency that has to be operated expertly.',
      phrase:
        'I wouldn’t hand-roll leader election. I’d use etcd or ZooKeeper, a five-node Raft or Zab ensemble that survives two failures, and keep only small coordination data there, not the request path.',
      hook: 'Majority rules, once and for all.',
      tldr: 'Consensus makes nodes agree irrevocably while a majority is up; use ZooKeeper or etcd rather than building it.',
      details: [
        'Majorities: with 2f + 1 voters the system decides as long as f + 1 respond, so 3 nodes tolerate 1 failure and 5 tolerate 2. Any two majorities share a node, so two conflicting decisions cannot both win. DDIA notes that most implementations keep agreement, integrity and validity even when a majority fails; only progress stops.',
        'Epochs: Raft terms, Paxos ballot numbers and Viewstamped Replication view numbers make the leader unique within an epoch. A leader must win a quorum vote for every proposal, and because the election quorum and the proposal quorum overlap, a vote that reveals no higher epoch proves the leader is still current. Unlike 2PC, the coordinator is elected and only a majority must vote yes.',
        'FLP, as DDIA states it: no algorithm can always reach consensus if a node may crash, but the proof assumes the asynchronous model, a deterministic algorithm with no clocks or timeouts. Allow timeouts to suspect crashed nodes, even wrongly at times, or random numbers, and consensus becomes solvable; real systems reach it routinely.',
        'What ZooKeeper and etcd provide (DDIA): linearizable compare-and-set for locks; a total order of operations with increasing IDs such as ZooKeeper’s zxid, usable as fencing tokens; failure detection through client sessions and ephemeral nodes that vanish when a session times out; and change notifications (watches). Kafka relied on ZooKeeper for years before Kafka 4.0 replaced it with a built-in Raft quorum (KRaft).',
        'Use them for leader election, partition assignment, service discovery and configuration: data that fits in memory and changes over minutes or hours, such as “the node at 10.1.1.23 leads partition 7”. They run on a fixed 3 or 5 nodes and serve many clients, but they are not built for application state that changes thousands of times per second.',
      ],
      quiz: {
        q: 'A team runs its ZooKeeper ensemble on 4 nodes “for extra safety”, split 2 + 2 across two data centers. The link between the data centers fails. What happens?',
        choices: [
          'Both halves keep accepting writes and reconcile once the link heals',
          'Neither half has 3 of 4 votes, so no writes are accepted anywhere',
          'The half that holds the current leader keeps serving the writes',
          'Each half elects a leader, and the higher epoch wins after healing',
        ],
        answer: 1,
        why: 'A 4-node ensemble needs 3 votes, and a 2 + 2 split leaves both sides short, so the ensemble stops deciding: 4 nodes tolerate only 1 failure, the same as 3. The leader’s half cannot continue, because the leader also needs a quorum for every proposal, and writes on both sides or two elected leaders are exactly the split brain consensus prevents. An odd number of voters spread over three sites fixes it.',
      },
      refs: [
        { src: 'ddia', ch: 9, sec: 'Fault-Tolerant Consensus' },
        { src: 'ddia', ch: 9, sec: 'Membership and Coordination Services' },
        { src: 'ddia', ch: 9, sec: 'Distributed Transactions and Consensus' },
        { src: 'xu2', ch: 12, sec: 'Consensus' },
      ],
    },
    {
      id: 'leader-election',
      title: 'Leader election and leases',
      difficulty: 'hard',
      meaning:
        'Leader election picks one node to act as coordinator (a primary, a scheduler, a partition owner) and replaces it when it fails. The leader usually holds a lease, a lock with an expiry that it must keep renewing, and each new leader takes a higher epoch number so that commands from an old leader can be recognized and refused.',
      why: 'Some work must happen in exactly one place at a time: one primary accepting writes, one scheduler firing the nightly billing job, one owner per partition. Without a sound election, a network fault or long pause produces two leaders (split brain) that both act, corrupting data or doing work twice; without failover, the coordinator is a single point of failure.',
      when: 'Single-leader databases and replication groups, cron-style schedulers, shard or partition assignment, a controller that plans replica placement (Xu’s message-queue broker cluster), and singleton background workers. Skip it when the work can be partitioned by key or made idempotent so several workers can run safely.',
      example:
        'Three scheduler instances try to create /scheduler/leader in ZooKeeper as an ephemeral node; one succeeds and starts the nightly billing run, and the others watch the node. The leader’s host freezes, its session times out after 10 s, the node disappears and a standby takes over with a higher epoch, which the job store checks before accepting any run.',
      types: [
        'Election through a coordination service (ZooKeeper ephemeral node, etcd lease)',
        'Election inside a consensus protocol (Raft terms, Paxos ballots)',
        'Lease-based leadership with periodic renewal',
        'Leader appointed by an elected controller node',
        'Random leader selection (duplicate leaders tolerated)',
        'Manual failover by an operator',
      ],
      tradeoffs:
        'A correct election depends on a consensus system and leaves a failover gap (detection timeout plus election) in which nothing is coordinated, and all coordinated work funnels through one node. Short leases fail over quickly but cause needless elections during GC pauses or network jitter; long leases mean long outages. A deposed leader can still act until it notices, so downstream systems need fencing.',
      phrase:
        'I’d elect the scheduler leader through etcd with a lease the leader renews every few seconds, and pass its epoch as a fencing token so a paused former leader’s writes get rejected.',
      hook: 'One captain, numbered terms.',
      tldr: 'Elect one leader through consensus, hold it with a renewable lease, and number every term so stale leaders can be refused.',
      details: [
        'DDIA’s automatic failover: detect the failure (usually a timeout, for example 30 s), choose a new leader (by majority vote or by a controller, ideally the most up-to-date replica), and reconfigure clients and followers. A returning old leader must learn that it was demoted, and with asynchronous replication its unreplicated writes are usually discarded.',
        'Discarded writes can leak beyond the database: in a GitHub incident DDIA describes, a lagging MySQL follower was promoted and reissued auto-increment keys the old leader had already used; those keys were also stored in Redis, so some private data was shown to the wrong users.',
        'Split brain is the core hazard: two nodes both believe they lead and both accept writes. Shutting one node down when two leaders are detected (STONITH, “shoot the other node in the head”) is a safety catch that, badly designed, can shut down both. Consensus avoids it by making leadership valid only for an epoch confirmed by a majority.',
        'A lease is time-based, so it inherits clock and pause problems: its expiry is set by another machine, and a thread paused after checking its lease can act after expiry. Check leases against the monotonic clock with a safety margin, and fence every side effect with the epoch.',
        'Acing’s options: a coordination service such as ZooKeeper, built on algorithms like Paxos, Raft or Zab, is designed to elect exactly one leader but is complex to run; random leader selection is simpler but may elect several leaders, acceptable only when an extra leader causes duplicate messages rather than corruption, as in Acing’s rate limiter sharing request counts.',
      ],
      quiz: {
        q: 'Database nodes A (primary) and B (standby) exchange heartbeats, and B promotes itself if it misses A’s heartbeats for 5 s. Which failure does this design handle worst?',
        choices: [
          'Node A crashes and B must take over within a few seconds',
          'Node B is restarted during a planned maintenance window',
          'The A–B link fails while both nodes stay reachable by clients',
          'A slow disk on A delays some of its writes by about 50 ms',
        ],
        answer: 2,
        why: 'With only two nodes, B cannot tell a dead A from a broken link, so a link failure makes B promote itself while A keeps serving: split brain, with both accepting writes. A majority needs a third voter, such as a witness node or a coordination service, so that only the side holding 2 of 3 votes may lead. A crash is exactly what the timeout handles, restarting the standby needs no failover, and 50 ms of disk delay is far below the 5 s timeout.',
      },
      refs: [
        { src: 'ddia', ch: 5, sec: 'Handling Node Outages' },
        { src: 'ddia', ch: 8, sec: 'The Truth Is Defined by the Majority' },
        { src: 'ddia', ch: 9, sec: 'Fault-Tolerant Consensus' },
        { src: 'acing', ch: 3, sec: '3.5' },
      ],
    },
    {
      id: 'distributed-locking',
      title: 'Distributed locks and fencing tokens',
      difficulty: 'hard',
      meaning:
        'A distributed lock lets one client at a time act on a shared resource across machines, usually as a lease that expires if the holder disappears. A fencing token is a number that increases with every grant; the protected resource remembers the highest token it has seen and rejects requests that carry a lower one.',
      why: 'A lease holder can stall (garbage collection, VM migration, a slow disk) until its lease expires, then resume and write to a resource that a new holder now owns, with no way to notice in time. Checking the token at the resource turns that silent corruption into a rejected request.',
      when: 'Rare, coarse-grained mutual exclusion: one writer for a file or object, one compactor or migration per dataset, one worker per job. Not as the default on hot request paths, where partition ownership, unique constraints, conditional writes (compare-and-set) or idempotency keys are cheaper and safer.',
      example:
        'DDIA’s storage example: client 1 gets a lease with token 33, then pauses longer than the lease lasts. Client 2 gets token 34 and writes the file. Client 1 wakes up and sends its write with token 33; the storage service has already accepted 34, so it rejects 33 instead of letting the two writes interleave and corrupt the file.',
      types: [
        'Lease-based lock (expiry plus renewal)',
        'Consensus-backed lock (ZooKeeper, etcd, Chubby)',
        'Fencing token (zxid, lock version, log position)',
        'Conditional write (compare-and-set) at the resource',
        'Lock-free alternatives: partition ownership, unique constraints, idempotency keys',
      ],
      tradeoffs:
        'Fencing needs the resource to take part: it must store the highest token and check every write, which off-the-shelf stores may not support. Locks add a round trip per acquisition, serialize work, and put the lock service on the critical path; short leases risk expiring mid-task, long ones stall progress after a crash, and a lock kept in an asynchronously replicated store can vanish on failover.',
      phrase:
        'If I need a lock, it comes from ZooKeeper or etcd with a fencing token the storage layer checks, so a client that paused past its lease can’t overwrite the new holder.',
      hook: 'The resource checks the ticket.',
      tldr: 'Leases expire behind a paused holder’s back; a rising token checked by the resource rejects the stale writer.',
      details: [
        'Why the holder cannot protect itself: DDIA’s Figure 8-4 shows a bug HBase once had. The client checks its lease, then stalls; by the time it writes, the lease has expired and another client holds it. No check by the client closes this gap, because the pause can fall between the check and the write.',
        'Where tokens come from: any number that increases with every grant. With ZooKeeper, DDIA suggests the transaction ID (zxid) or the node version (cversion); a lock service built on total order broadcast can use the log position. A lock service with no such counter cannot be fenced.',
        'The resource must enforce it: storage keeps the highest token seen and rejects lower ones. If it cannot check tokens, put them where conflicts become visible, such as the file name (DDIA’s suggestion), or use a conditional write such as UPDATE jobs SET state = :s, epoch = :t WHERE id = :id AND epoch <= :t, which matches no row once a newer holder has written.',
        'Fencing stops honest but confused nodes, not malicious ones: a client could forge a token. DDIA assumes no Byzantine faults inside a data center; tolerating them needs protocols in which more than two-thirds of the nodes are honest, which is rarely worth the cost in server-side systems.',
        'Prefer designs without locks on hot paths: give each worker ownership of whole partitions (as consumer groups do), enforce uniqueness with a database constraint, use compare-and-set on a version column, or make the operation idempotent so that two concurrent runs produce one effect.',
      ],
      quiz: {
        q: 'Workers take a 30 s lease from a lock service before rewriting a shared report file in storage. After a 45 s GC pause, one worker finishes its rewrite on top of a newer worker’s output. Which change prevents this?',
        choices: [
          'Have storage reject writes whose fencing token is lower than one it has seen',
          'Have each worker check that its lease is still valid just before writing',
          'Extend the lease to 60 s so that it outlasts any garbage-collection pause',
          'Move the lock to a three-node consensus service with linearizable writes',
        ],
        answer: 0,
        why: 'Only the resource can tell a stale writer from the current one, so the token has to be checked where the write lands. A check just before writing still leaves a window for a pause between check and write, no lease length outlasts every pause (stop-the-world GC has lasted minutes), and a consensus-backed lock service makes the grants safe but cannot stop a client that slept past its lease.',
      },
      refs: [
        { src: 'ddia', ch: 8, sec: 'The Truth Is Defined by the Majority' },
        { src: 'ddia', ch: 8, sec: 'Process Pauses' },
        { src: 'ddia', ch: 9, sec: 'Total Order Broadcast' },
        { src: 'ddia', ch: 8, sec: 'Byzantine Faults' },
      ],
    },
    {
      id: 'gossip-failure-detection',
      title: 'Gossip protocols and failure detection',
      difficulty: 'medium',
      meaning:
        'A gossip protocol spreads cluster state peer to peer: each node periodically exchanges its view, such as a membership list of heartbeat counters, with a few randomly chosen nodes, so updates reach the whole cluster without a central coordinator. Failure detection built on it marks a node down when its heartbeat counter stops advancing.',
      why: 'All-to-all heartbeats cost a number of messages that grows with the square of the cluster size, and a central monitor is both a bottleneck and a single point of failure. Gossip keeps each node’s cost roughly constant, tolerates arbitrary node failures, and still lets every node learn about joins, departures and failures.',
      when: 'Leaderless, peer-to-peer clusters that must agree on membership and health without a coordinator: Cassandra and other Dynamo-style stores, cluster-wide configuration or counters, and fleets too large for full mesh. When the answer must be authoritative, such as who the leader is, combine failure detection with consensus.',
      example:
        'In Xu’s key-value store each node holds member IDs with heartbeat counters, bumps its own counter and gossips the list to random peers. When s0 sees that s2’s counter has not risen for longer than the threshold, it gossips the stale entry; once others confirm it, s2 is marked down everywhere. With 1,000 nodes, all-to-all heartbeats would be about a million messages per round; gossip to 3 peers is about 3,000.',
      types: [
        'Heartbeat-counter membership gossip (Cassandra, Dynamo)',
        'Gossip of shared state (configuration, counters)',
        'Full-mesh (all-to-all) heartbeats',
        'Central registry that receives heartbeats',
        'Fixed-timeout heartbeat detector',
        'Phi Accrual (adaptive) detector',
      ],
      tradeoffs:
        'Gossip is eventually consistent: news takes several rounds to reach everyone, nodes briefly disagree about who is alive, and the protocol adds steady background traffic. Detection still rests on timeouts, so it trades detection speed against false suspicion, and no single node’s view is authoritative enough for leader election or locking.',
      phrase:
        'For a leaderless cluster I’d use gossip: each node bumps a heartbeat counter and shares its membership list with a few random peers, and a node whose counter stops rising is marked down.',
      hook: 'Tell a few, and everyone knows.',
      tldr: 'Nodes gossip heartbeat counters to random peers; a counter that stops rising marks a node down, with no central monitor.',
      details: [
        'Xu’s protocol: each node keeps member IDs with heartbeat counters, periodically increments its own, sends heartbeats to a random set of nodes that pass them on, updates its list with the newest values it receives, and treats a member as offline once its counter has not increased for a set period. Xu also requires at least two independent sources of information before marking a server down.',
        'Convergence is fast and cheap: in the standard analysis of epidemic protocols (a result from the literature, not these books), an update reaches all n nodes in O(log n) rounds with high probability, while each node sends a constant number of messages per round. Full mesh, Acing notes, grows quadratically with the number of hosts and only suits small clusters.',
        'Heartbeat vs accrual detection: a fixed timeout either reacts slowly or misfires under load. A Phi Accrual detector, which DDIA notes is used by Cassandra and Akka, turns the observed distribution of heartbeat arrival times into a suspicion level, so a jittery network automatically raises the bar for declaring a node dead.',
        'Acing groups gossip with random leader selection as techniques that give up some consistency for lower cost and complexity: views converge eventually. Use gossip for membership, health and approximate shared state, and consensus wherever one answer must be authoritative.',
        'Detection is only half the job: Dynamo-style stores keep serving by writing to the next healthy nodes on the ring (sloppy quorum), handing data back when the node returns (hinted handoff), and repairing permanent losses with Merkle-tree anti-entropy.',
      ],
      quiz: {
        q: 'A 2,000-node storage cluster sends all-to-all heartbeats every second, and heartbeat traffic now saturates the network during deploys. Which redesign keeps failure detection decentralized and cheap?',
        choices: [
          'Have every node report to one central monitor that pings all of them',
          'Raise the heartbeat interval from one second to one minute',
          'Elect a Raft leader and have it probe every node once a second',
          'Gossip heartbeat counters to a few random peers each round',
        ],
        answer: 3,
        why: 'All-to-all heartbeats cost about n² messages per round, roughly 4 million here; gossip with a fan-out of 3 costs about 6,000 and still spreads every counter within a few rounds. A central monitor or a Raft leader concentrates the load on one node and makes it a single point of failure, and a one-minute interval cuts traffic only by making detection 60 times slower.',
      },
      refs: [
        { src: 'xu1', ch: 6, sec: 'Failure detection' },
        { src: 'acing', ch: 3, sec: '3.5' },
        { src: 'ddia', ch: 8, sec: 'Timeouts and Unbounded Delays' },
        { src: 'xu1', ch: 6, sec: 'Handling temporary failures' },
      ],
    },
    {
      id: 'unique-id-generation',
      title: 'Unique ID generation',
      difficulty: 'medium',
      meaning:
        'Generating identifiers that never collide across many machines without a coordinating round trip per ID. The options trade coordination, size and ordering: database auto-increment with per-server offsets, random 128-bit UUIDs, a central ticket server, or Snowflake-style 64-bit IDs that pack a timestamp, a worker ID and a sequence number.',
      why: 'Once writes land on many servers, one database’s auto-increment becomes a bottleneck and a single point of failure, while numbers generated independently collide. The ID scheme also decides index locality, how much space keys take, whether IDs sort by time, and what an ID reveals to outsiders.',
      when: 'Primary keys in sharded databases; message, post and order IDs; trace IDs and short-URL keys. The requirements pick the scheme: Xu’s brief is unique, numeric, 64-bit, ordered by time and more than 10,000 IDs per second.',
      example:
        'A Snowflake ID is 1 sign bit, a 41-bit millisecond timestamp from a custom epoch, 5 data-center bits, 5 machine bits and a 12-bit sequence. 2^41 ms is about 69 years, 10 bits name 1,024 generators, and 12 bits allow 4,096 IDs per millisecond per worker, about 4 M per second, all generated in-process with no network hop.',
      types: [
        'Multi-master auto-increment (each of k servers steps by k)',
        'UUIDv4 (122 random bits, no coordination)',
        'UUIDv7 (millisecond timestamp plus random bits, 128-bit)',
        'Ticket server (Flickr’s central counter)',
        'Snowflake-style 64-bit IDs',
        'Pre-allocated ID blocks per node',
      ],
      tradeoffs:
        'UUIDs need no coordination but take 16 bytes, are not numeric and, as v4, scatter B-tree inserts. A ticket server is compact and strictly increasing but adds a network hop and a single point of failure. Snowflake IDs are compact and roughly time-ordered but need unique worker IDs, depend on clocks that can jump, only approximate order across machines and reveal creation time.',
      phrase:
        'I’d generate 64-bit Snowflake-style IDs in-process: 41 bits of milliseconds, 10 bits of leased worker ID, 12 bits of sequence, with a guard that stops issuing IDs if the clock moves backward.',
      hook: 'Time, place, count: 64 bits.',
      tldr: 'Choose the scheme from the requirements; Snowflake packs time, worker and sequence into 64 sortable bits without per-ID coordination.',
      details: [
        'Xu’s verdicts: multi-master auto-increment scales with the number of servers but is not time-ordered across them and breaks when servers are added or removed; UUIDs are trivial to generate but 128-bit, not time-ordered and possibly non-numeric; a ticket server, Flickr’s approach, gives compact numeric IDs but is a single point of failure, and running several brings back synchronization problems.',
        'Worker IDs are the real correctness problem: two processes sharing one will collide. Xu fixes data-center and machine IDs at startup; with autoscaling, lease them from ZooKeeper or etcd (an ephemeral node or a lease key) and stop issuing IDs as soon as the lease is lost, before another process can claim the same ID.',
        'Clocks: the timestamp comes from the wall clock, which NTP can step backward, and reusing a millisecond can repeat a sequence. Remember the last timestamp used; if the clock reads earlier, wait out a small skew, and refuse and alert on a large one. A sequence exhausted within one millisecond simply waits for the next millisecond.',
        'Order is only approximate: clocks on different machines disagree, so IDs created moments apart on two workers can sort out of real-time order. DDIA notes that such generators, like pre-allocated blocks (node A takes 1–1,000, node B 1,001–2,000), cannot guarantee an order consistent with causality; use a single sequencer or consensus when causal order matters.',
        'IDs leak information: a Snowflake ID reveals its creation time to the millisecond and hints at per-worker volume, and sequential IDs expose growth and can be enumerated. For public, unguessable identifiers use UUIDv4; for time-ordered 128-bit keys with good index locality use UUIDv7.',
      ],
      quiz: {
        q: 'A public photo site needs IDs for new photos. A teammate proposes Snowflake IDs for short, sortable URLs, but product requires that competitors cannot estimate upload volume or enumerate photos. What fits best?',
        choices: [
          'Snowflake IDs, since a 64-bit space is too large to enumerate',
          'Random UUIDv4s in URLs, with an internal key for time ordering',
          'A ticket server, since a central counter cannot be predicted',
          'Multi-master auto-increment, since the offsets hide true volume',
        ],
        answer: 1,
        why: 'Snowflake and counter-based IDs encode time or sequence, so two sampled IDs reveal creation times and volume, and neighbors can be found by stepping the number. UUIDv4 carries 122 random bits, so public IDs leak nothing, while an internal Snowflake key or created_at column keeps sorting and index locality. A ticket server is perfectly sequential, and stepping by k only interleaves predictable sequences.',
      },
      refs: [
        { src: 'xu1', ch: 7, sec: 'Twitter snowflake approach' },
        { src: 'xu1', ch: 7, sec: 'Step 3 - Design deep dive' },
        { src: 'ddia', ch: 9, sec: 'Sequence Number Ordering' },
      ],
    },
  ],
};
