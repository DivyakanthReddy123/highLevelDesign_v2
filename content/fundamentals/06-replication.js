/** Module 06 — Replication. Copies of data on several machines: topologies, lag, failover, quorums, repair and conflicts. */
export default {
  id: 'replication',
  title: 'Replication',
  summary: 'Keep copies of data on several machines and reason precisely about lag, failover and conflicting writes.',
  cards: [
    {
      id: 'replication',
      title: 'Replication topologies',
      difficulty: 'medium',
      meaning:
        'Keeping a copy of the same data on several nodes. Single-leader replication sends all writes to one leader, which streams a log to followers; multi-leader lets several nodes accept writes and exchange them; leaderless lets clients or a coordinator write to several replicas directly.',
      why: 'Replication keeps data available when a node fails, spreads reads over more machines and puts copies near users. The topology and the synchronous-or-asynchronous choice decide what a failure costs: blocked writes, lost writes, or conflicts that someone has to merge.',
      when: 'When one database node is a single point of failure or cannot serve the read load: read-heavy web workloads (add followers), multi-region deployments (a leader per region, or leaderless), and apps that must accept writes while offline (each device acts as a leader).',
      example:
        'A PostgreSQL primary with one synchronous standby in a second zone and two asynchronous read replicas, a semi-synchronous setup. Each commit waits for the standby, so losing the primary loses no acknowledged write, while the replicas serve product-page reads and normally trail by well under a second.',
      types: [
        'Single-leader (leader–follower, primary–replica)',
        'Multi-leader (a leader per region or device)',
        'Leaderless (Dynamo-style quorums)',
        'Synchronous, asynchronous or semi-synchronous followers',
        'Log formats: statement, WAL shipping, logical (row), trigger-based',
      ],
      tradeoffs:
        'Synchronous replication buys no data loss on failover and costs write latency, plus blocked writes whenever the synchronous follower is down. Asynchronous replication keeps writes fast and available but can lose acknowledged writes when the leader dies. Multi-leader and leaderless setups buy write availability across regions and cost conflict resolution.',
      phrase:
        'I’d run a single leader with one synchronous follower so failover loses nothing, plus async read replicas for scale, and read what a user just wrote from the leader.',
      hook: 'Who takes writes, and who waits?',
      tldr: 'Choose who accepts writes and how many replicas confirm before the client hears “success”.',
      details: [
        'Semi-synchronous is the usual compromise: making every follower synchronous would block all writes when any one is down, so databases typically keep one synchronous follower and promote an asynchronous one if it fails. Every acknowledged write is then on at least two nodes (DDIA).',
        'Statement-based replication ships each SQL statement and breaks on nondeterminism: NOW(), RAND(), auto-increment ordering and side-effecting triggers can diverge across replicas. MySQL used it before 5.1; VoltDB still does, safely, by requiring deterministic transactions.',
        'Write-ahead log shipping (PostgreSQL, Oracle) sends byte-level changes to disk blocks, which couples followers to the leader’s storage format: leader and followers usually cannot run different versions, so upgrades need downtime.',
        'A logical (row-based) log, such as MySQL’s row-based binlog, records inserted, deleted and updated rows independently of the storage engine. Followers can run a newer version (upgrade them, then fail over, for a zero-downtime upgrade), and external systems can consume the log as change data capture. Trigger-based replication (Databus, Bucardo) adds flexibility at higher overhead.',
        'Adding a follower without downtime: take a consistent snapshot without locking the whole database, copy it over, then replay the leader’s log from the snapshot’s exact position (PostgreSQL’s log sequence number, MySQL’s binlog coordinates) until the follower has caught up.',
      ],
      quiz: {
        q: 'Writes come from one region at about 500 per second, reads are global, and an acknowledged order must survive a crash of the primary. Which setup fits best?',
        choices: [
          'Multi-leader with a leader in every region and last write wins',
          'One leader with fully asynchronous replicas and automatic failover',
          'One leader, one synchronous follower, async read replicas per region',
          'One leader with every follower replicating synchronously',
        ],
        answer: 2,
        why: 'One synchronous follower guarantees each acknowledged write exists on two nodes, and asynchronous replicas near users serve the global reads. Fully asynchronous replication can lose acknowledged orders on failover, making every follower synchronous blocks all writes when any one replica is slow or down, and multi-leader adds conflict resolution for a write rate one leader handles easily, with last write wins able to drop orders silently.',
      },
      refs: [
        { src: 'ddia', ch: 5, sec: 'Synchronous Versus Asynchronous Replication' },
        { src: 'ddia', ch: 5, sec: 'Implementation of Replication Logs' },
        { src: 'ddia', ch: 5, sec: 'Setting Up New Followers' },
        { src: 'acing', ch: 4, sec: '4.3' },
      ],
    },
    {
      id: 'replication-lag',
      title: 'Replication lag anomalies',
      difficulty: 'hard',
      meaning:
        'The anomalies users see when reads go to asynchronous followers that trail the leader: missing their own recent write, data moving backward in time, or an effect appearing before its cause. Read-your-writes, monotonic reads and consistent prefix reads are the guarantees that rule each one out.',
      why: 'Lag is usually a fraction of a second, but it grows to seconds or minutes when a follower is recovering, the system runs near capacity or the network struggles (DDIA). A design that treats async replicas as current then shows users lost posts, vanishing comments and answers before questions.',
      when: 'Any setup that reads from async followers, caches or remote-region replicas: profile edits, comment threads, chat, carts, and anything a user writes and then views straight away, possibly on another device.',
      example:
        'A user edits their bio; the write goes to the leader, but the reload is served by a follower 3 s behind and shows the old bio. Fixes: route that user’s reads to the leader for 60 s after their last write, or have the client send its last write’s log position and accept answers only from followers that have applied it.',
      types: [
        'Read-your-writes (read-after-write) consistency',
        'Cross-device read-your-writes',
        'Monotonic reads',
        'Consistent prefix reads',
        'Eventual consistency (no ordering promise)',
      ],
      tradeoffs:
        'Every fix spends something: leader reads erode the read scaling the replicas were added for, tracking last-write positions needs metadata (centralized, for cross-device), pinning users to replicas needs rerouting when one fails, and causal ordering across partitions needs dependency tracking.',
      phrase:
        'Followers lag, so I’d give read-your-writes by sending a user’s reads to the leader for a minute after they write, and pin each user to one replica for monotonic reads.',
      hook: 'Lag shows up as time travel.',
      tldr: 'Async followers trail the leader; name the session guarantee each read path needs.',
      details: [
        'Read-your-writes techniques (DDIA): read what the user can edit, such as their own profile, from the leader; read everything from the leader for a minute after the user’s last write; stop querying followers more than a minute behind; or remember the client’s last write timestamp or log sequence number and use only replicas that have applied it.',
        'Cross-device read-your-writes is harder: the phone cannot know what the laptop just wrote, so last-write metadata must be centralized, and home broadband and cellular may route the two devices to different datacenters, so leader reads may first need all of a user’s devices routed to one datacenter.',
        'Monotonic reads: two refreshes hit a fresh follower and then a lagging one, so a comment appears and then disappears. Pin each user to one replica, for example by hashing the user ID, and reroute only if that replica fails.',
        'Consistent prefix reads: when causally related writes go through partitions that replicate at different speeds, an observer can see the answer before the question. Partitions have no global write order, so put causally related writes in the same partition or track causal dependencies explicitly.',
        'Leaderless quorums usually give none of these guarantees, and “eventually” has no upper bound, so measure lag: in leader-based systems it is the leader’s log position minus the follower’s, exported as a metric and alerted on.',
      ],
      quiz: {
        q: 'Users see a new comment appear, vanish on refresh, then reappear. Each read goes to one of five async followers at random. What is the cheapest change that stops this?',
        choices: [
          'Send each user’s reads to the leader for a minute after they post',
          'Store every comment in the same partition as its parent thread',
          'Switch all five followers to synchronous replication',
          'Pin each user’s reads to one replica chosen by hashing user ID',
        ],
        answer: 3,
        why: 'Appear, vanish, reappear is a monotonic-reads violation: successive reads land on followers with different lag, and pinning each user to one replica stops time going backward. Leader reads after posting give read-your-writes to the author, not to other viewers; same-partition placement fixes consistent prefix, a different anomaly; synchronous replication to all five followers would block writes whenever any one is slow.',
      },
      refs: [
        { src: 'ddia', ch: 5, sec: 'Reading Your Own Writes' },
        { src: 'ddia', ch: 5, sec: 'Monotonic Reads' },
        { src: 'ddia', ch: 5, sec: 'Consistent Prefix Reads' },
        { src: 'ddia', ch: 5, sec: 'Problems with Replication Lag' },
      ],
    },
    {
      id: 'failover-split-brain',
      title: 'Failover and split brain',
      difficulty: 'hard',
      meaning:
        'Recovering from a dead replica. A failed follower catches up by requesting every change after the last one in its local log; a failed leader needs failover: detect the failure, promote a follower, and reconfigure clients and the other followers to use it. Split brain is the failure mode where two nodes both act as leader.',
      why: 'Failover is where replicated systems lose data. With asynchronous replication the promoted follower may lack the old leader’s last writes, which are usually discarded, and two leaders accepting writes at once can lose or corrupt data when nothing resolves the conflicts.',
      when: 'Any single-leader database or broker that must survive losing its leader: PostgreSQL or MySQL primaries, Kafka partition leaders, and any design where you claim automatic failover.',
      example:
        'DDIA’s GitHub incident: an out-of-date MySQL follower was promoted, and because its auto-increment counter lagged, it reissued primary keys the old leader had already used. Redis held data under those keys too, so the two stores disagreed and some private data was shown to the wrong users.',
      types: [
        'Follower catch-up recovery from its local log',
        'Manual failover by an operator',
        'Automatic failover: timeout, election, reconfiguration',
        'Fencing (STONITH) of the old leader',
      ],
      tradeoffs:
        'A short failure-detection timeout means faster recovery and more false failovers during load spikes and network glitches, adding work exactly when the system is struggling; a long one means longer write outages. Never losing acknowledged writes requires synchronous replication or consensus, which costs write latency.',
      phrase:
        'On leader failure I’d promote the most up-to-date replica, fence the old leader so it cannot accept writes, and accept that async replication can drop its last few writes.',
      hook: 'Two leaders means lost data.',
      tldr: 'Failover is detect, elect, reconfigure, and each step can lose writes.',
      details: [
        'Automatic failover (DDIA): declare the leader dead after a timeout such as 30 s, choose the new leader by election or a controller node (the replica with the most recent data loses least), then point clients and followers at it. Getting all nodes to agree on the new leader is a consensus problem.',
        'Lost writes: when the old leader rejoins, its unreplicated writes are usually discarded, breaking the durability clients were promised. The GitHub incident shows the damage spreads once another system, Redis there, already holds keys or data derived from those writes.',
        'Split brain: a paused or partitioned old leader can keep believing it leads. Fencing, or STONITH (Shoot The Other Node In The Head), shuts one node down, but a careless design can shut down both; fencing tokens, which storage uses to reject writes from a stale leader, are the stronger fix (DDIA ch. 8).',
        'Timeout choice: too long prolongs the outage; too short fails over on load spikes and network blips, and an unnecessary failover on an overloaded system makes it worse. Some teams fail over manually for this reason, even when the software can do it automatically.',
        'Followers are the easy case: each keeps a log of the changes received from the leader, so after a crash or disconnect it asks for everything after the last transaction it processed and catches up.',
      ],
      quiz: {
        q: 'Automatic failover uses a 5-second timeout. During a traffic spike the leader’s responses take 7 s, a follower is promoted, and the cluster gets slower still. What is the best fix?',
        choices: [
          'Raise the timeout well above spike latency, or fail over manually',
          'Lower the timeout so a slow leader is replaced even sooner',
          'Make every follower synchronous so any one can take over',
          'Add read replicas so the spike spreads across more nodes',
        ],
        answer: 0,
        why: 'The leader was slow, not dead: a timeout below spike latency triggers unnecessary failovers, and promoting, catching up and reconnecting clients add work when the system is already overloaded. A shorter timeout makes false failovers more frequent, synchronous followers make writes block on any slow replica without fixing false detection, and read replicas take no write load off the leader.',
      },
      refs: [
        { src: 'ddia', ch: 5, sec: 'Handling Node Outages' },
        { src: 'ddia', ch: 8, sec: 'The Truth Is Defined by the Majority' },
        { src: 'acing', ch: 4, sec: '4.3' },
      ],
    },
    {
      id: 'quorum',
      title: 'Quorum reads and writes',
      difficulty: 'hard',
      meaning:
        'In leaderless replication each key is stored on n replicas; a write succeeds once w of them acknowledge it, and a read queries r of them and keeps the newest version. When w + r > n, every read set overlaps every successful write set in at least one replica.',
      why: 'Quorums let a Dynamo-style store keep serving reads and writes while some replicas are down or slow, with no failover, because each operation waits only for the fastest w or r responses. The overlap is what makes reading the latest value likely.',
      when: 'Leaderless stores such as Cassandra, Riak and Voldemort, in high-availability, low-latency workloads that tolerate occasional stale reads: carts, sessions, user activity and similar key-value data.',
      example:
        'n = 3, w = 2, r = 2: a write to replicas A, B and C succeeds once A and B acknowledge. A read from B and C gets B’s new version and C’s old one, returns the newer by version number and repairs C. One replica can be down without blocking reads or writes; with n = 5 and w = r = 3, two can.',
      types: [
        'Strict quorum (w + r > n)',
        'Majority quorum (w = r = (n + 1) / 2, rounded up)',
        'Read-optimized (r = 1, w = n)',
        'Write-optimized (w = 1, r = n)',
        'Partial quorum (w + r ≤ n)',
        'Sloppy quorum with hinted handoff',
      ],
      tradeoffs:
        'Raising w or r costs latency, because the coordinator waits for the slowest replica it needs, and availability, because fewer failures make an operation fail; w = n makes one dead node fail every write. Lower values are faster and more available but return stale data more often.',
      phrase:
        'With n = 3 and w = r = 2, reads overlap the latest write and we survive one dead replica, though concurrent writes and sloppy quorums can still return stale data.',
      hook: 'w + r > n forces an overlap.',
      tldr: 'Wait for w acks on writes and r replies on reads; w + r > n makes the sets overlap.',
      details: [
        'Requests go to all n replicas in parallel; w and r only set how many replies to wait for. Xu stresses that w = 1 still writes to every replica, just acknowledging after the first. If fewer than w or r replicas respond, the operation returns an error.',
        'Xu’s configurations: r = 1 with w = n for fast reads, w = 1 with r = n for fast writes, w + r > n (usually n = 3, w = r = 2) for strong consistency, and w + r ≤ n for none. Xu calls the overlap strong consistency; DDIA shows why that claim is too strong.',
        'DDIA’s cases where w + r > n still returns stale data: a sloppy quorum puts writes outside the n home nodes; concurrent writes need a merge, and last write wins can drop one; a read concurrent with a write may see either value; a write that reached fewer than w replicas is reported as failed but not rolled back where it landed; and a node restored from a stale replica can push the count below w.',
        'Even strict quorums are not linearizable: with variable network delay, one reader can see the new value and a later reader the old one. Making them linearizable needs synchronous read repair plus a read before each write, and compare-and-set needs consensus (DDIA ch. 9).',
        'Sloppy quorum: when a partition hides a key’s home nodes, the write goes to any w reachable nodes, which forward it to the home nodes by hinted handoff once the partition heals. That raises write availability but means a read of r nodes may miss the value; Riak enables it by default, Cassandra and Voldemort do not.',
      ],
      quiz: {
        q: 'A key has n = 5 replicas. Reads and writes must each keep working with two replicas down, and every read must overlap the latest successful write. Which setting meets both goals?',
        choices: ['w = 5, r = 1', 'w = 4, r = 2', 'w = 3, r = 3', 'w = 2, r = 2'],
        answer: 2,
        why: 'w = r = 3 gives 3 + 3 > 5, so read and write sets overlap, and each operation needs only three of five replicas, so two can be down. w = 4, r = 2 also overlaps, but writes fail once two replicas are down; w = 5, r = 1 fails writes during any outage; w = 2, r = 2 survives outages, but 2 + 2 ≤ 5 lets a read miss the latest write.',
      },
      refs: [
        { src: 'ddia', ch: 5, sec: 'Writing to the Database When a Node Is Down' },
        { src: 'ddia', ch: 5, sec: 'Limitations of Quorum Consistency' },
        { src: 'ddia', ch: 5, sec: 'Sloppy Quorums and Hinted Handoff' },
        { src: 'xu1', ch: 6, sec: 'Consistency' },
      ],
    },
    {
      id: 'anti-entropy',
      title: 'Read repair, anti-entropy and Merkle trees',
      difficulty: 'hard',
      meaning:
        'How leaderless replicas converge after missing writes. Read repair writes the newest version back to stale replicas that a read contacted; hinted handoff replays writes a stand-in node accepted for a temporarily unavailable one; and a background anti-entropy process compares replicas, using Merkle trees to find the key ranges that differ.',
      why: 'Quorum writes leave some replicas behind whenever a node was down or a write missed it. Without repair, rarely read keys stay stale or under-replicated indefinitely, which also reduces their durability.',
      when: 'Dynamo-style stores (Cassandra, Riak) after node restarts, network partitions and disk replacements, and in a key-value-store interview when asked how temporary and permanent failures are handled.',
      example:
        'A replica returns from a disk replacement missing a week of writes. Comparing every key would move the whole dataset; instead the two replicas compare Merkle tree hashes from the root down, find the handful of buckets that differ, and copy only those keys. Xu’s sizing is 1 M buckets for 1 B keys, about 1,000 keys per bucket.',
      types: [
        'Read repair (on the read path)',
        'Hinted handoff (temporary failures)',
        'Anti-entropy with Merkle trees (permanent failures)',
        'Synchronous vs asynchronous read repair',
      ],
      tradeoffs:
        'Read repair is cheap but fixes only keys that are read, and doing it synchronously adds latency to those reads. Anti-entropy reaches every key but spends background disk and network I/O, copies data in no particular order and can trail well behind; Merkle trees cost CPU and memory to keep the hashes current.',
      phrase:
        'I’d use hinted handoff for short outages, read repair for hot keys, and a background Merkle-tree anti-entropy job so cold keys converge too, copying only the ranges that differ.',
      hook: 'Compare hashes, ship only differences.',
      tldr: 'Repair on reads, hand off hints for short outages, diff Merkle trees for everything else.',
      details: [
        'Read repair: a read that gets version 7 from two replicas and version 6 from a third writes version 7 back to the third. It suits frequently read values; Voldemort has no anti-entropy process, so its rarely read values can stay missing from some replicas (DDIA).',
        'Hinted handoff handles temporary failures: while s2 is down, s3 serves its reads and writes and hands the data back when s2 returns (Xu). Anti-entropy handles permanent failures and anything the hints missed.',
        'Building a Merkle tree (Xu): divide the key space into buckets, hash each key, hash each bucket, then hash pairs of children up to a root. Replicas compare roots; equal roots mean identical data, otherwise they descend only into children whose hashes differ, so the data transferred is proportional to the differences, not to the dataset.',
        'Without anti-entropy there is no bound on how stale a rarely read value can be (DDIA), and leaderless stores have no single log position to subtract, so measure staleness explicitly instead of assuming “eventual” is short.',
        'Synchronous read repair also strengthens quorum reads: repairing before returning stops a later reader from seeing an older value. Riak skips it for performance; Cassandra waits for it on quorum reads (DDIA ch. 9).',
      ],
      quiz: {
        q: 'A replica’s disk failed and it rejoined with part of its data restored from an old backup. Most keys are rarely read. What brings that replica’s cold keys up to date?',
        choices: [
          'Read repair as quorum reads touch each key',
          'Hinted handoff from the nodes that stood in for it',
          'Raising w so that new writes reach every replica',
          'Background anti-entropy that compares Merkle trees',
        ],
        answer: 3,
        why: 'Only anti-entropy examines every key regardless of reads, and Merkle trees limit the copy to buckets that differ. Read repair fixes only keys that get read, which excludes cold keys; hinted handoff replays writes made during a temporary outage, not data lost with a disk; a larger w affects future writes only and makes writes fail more often.',
      },
      refs: [
        { src: 'xu1', ch: 6, sec: 'Handling permanent failures' },
        { src: 'ddia', ch: 5, sec: 'Writing to the Database When a Node Is Down' },
        { src: 'xu1', ch: 6, sec: 'Handling temporary failures' },
      ],
    },
    {
      id: 'conflict-resolution',
      title: 'Write conflicts: LWW, version vectors and CRDTs',
      difficulty: 'hard',
      meaning:
        'Writes are concurrent when neither knew about the other, and concurrent writes to the same data conflict. Resolution either picks a winner (last write wins, LWW), or detects concurrency with version vectors and keeps both values as siblings to merge, ideally with a data type that merges itself (a CRDT).',
      why: 'Multi-leader, leaderless and offline-capable systems accept writes that no single node orders. Replicas that apply writes in arrival order diverge permanently, and a careless resolution rule silently discards writes that were acknowledged.',
      when: 'Active–active multi-region writes, Dynamo-style stores, offline-first mobile apps and calendar sync, collaborative editing, and the brief window when two leaders exist during a bad failover.',
      example:
        'Two phones edit a shared shopping list offline: one adds eggs, the other milk. Last write wins keeps one list and loses an item. Version vectors mark the two versions as concurrent and return both as siblings; the app merges them by union and records removals as tombstones, so a deleted item does not come back.',
      types: [
        'Conflict avoidance (one home leader per record)',
        'Last write wins (timestamp or highest ID)',
        'Version vectors with siblings merged by the app',
        'CRDTs (counters, sets, maps, ordered lists)',
        'Operational transformation (collaborative text)',
        'Custom handlers on write or on read',
      ],
      tradeoffs:
        'Last write wins costs data: concurrent writes that were reported successful disappear, and clock skew can drop non-concurrent ones too. Version vectors cost metadata on every value and push merge logic onto clients; CRDTs limit you to data types that come with a merge rule.',
      phrase:
        'I’d avoid last write wins for user data: version vectors detect concurrent cart edits, and the client merges siblings by union, with tombstones for removals, or we use a CRDT set.',
      hook: 'Concurrent means neither saw the other.',
      tldr: 'Detect concurrency with version vectors and merge it deliberately; last write wins quietly drops writes.',
      details: [
        'Concurrency is about knowledge, not clock time: A happens before B if B knew about A or built on it; if neither knew of the other, they are concurrent even if seconds apart (DDIA). Only concurrent writes need resolving; a causally later write simply overwrites.',
        'Last write wins is the only conflict resolution Cassandra supports and an option in Riak. It is safe only if each key is written once, which is why DDIA cites the Cassandra recommendation of a fresh UUID key per write.',
        'Version vectors, which Xu calls vector clocks: each value carries a [server, counter] pair per replica. D([s0, 1], [s1, 2]) descends from D([s0, 1], [s1, 1]) and replaces it; D([s0, 1], [s1, 2]) and D([s0, 2], [s1, 1]) are concurrent siblings. Xu’s costs: clients must implement merging, and the pairs grow, so systems drop the oldest beyond a threshold, which can blur ancestry.',
        'Merging siblings is application logic: union works for additions, but removals need tombstones, or deleted items reappear, as happened for a time with Amazon’s shopping cart (DDIA). CRDTs, such as Riak’s datatypes, perform these merges automatically, deletions included.',
        'Operational transformation, behind Etherpad and Google Docs, merges concurrent edits to an ordered sequence such as a document’s characters. The cheapest strategy is still avoidance: route every write for a user to one home datacenter, which breaks down only when that home has to change.',
      ],
      quiz: {
        q: 'A multi-region profile store resolves conflicts with last write wins on server timestamps. Two regions accept edits to the same profile 50 ms apart, and both are acknowledged. What happens when the regions converge?',
        choices: [
          'Both edits are kept as siblings for the client to merge',
          'One acknowledged edit is discarded without any error',
          'The edit that truly happened later in real time wins',
          'The second edit is rejected with a conflict error',
        ],
        answer: 1,
        why: 'Last write wins keeps the value with the larger timestamp and silently drops the other, even though both writes were acknowledged. Siblings appear only with version vectors, clock skew between regions means the larger timestamp need not belong to the later edit, and a conflict error at write time is single-leader behavior: a multi-leader system detects the conflict asynchronously, after both writes have succeeded.',
      },
      refs: [
        { src: 'ddia', ch: 5, sec: 'Handling Write Conflicts' },
        { src: 'ddia', ch: 5, sec: 'Detecting Concurrent Writes' },
        { src: 'xu1', ch: 6, sec: 'Inconsistency resolution: versioning' },
      ],
    },
  ],
};
