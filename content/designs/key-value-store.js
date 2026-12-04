/** Design a distributed key-value store (Xu Vol. 1 ch. 6, DDIA ch. 3, 5, 6). */
export const guided = {
  id: 'key-value-store',
  title: 'Design a Key-Value Store',
  category: 'infrastructure',
  difficulty: 'hard',
  tags: ['consistent hashing', 'quorum', 'vector clocks', 'gossip', 'Merkle tree', 'LSM-tree'],
  concepts: [
    'cap-pacelc',
    'consistent-hashing',
    'quorum',
    'consistency-models',
    'logical-clocks',
    'conflict-resolution',
    'gossip-failure-detection',
    'anti-entropy',
    'storage-engines',
    'bloom-filters',
  ],
  refs: [
    { src: 'xu1', ch: 6 },
    { src: 'ddia', ch: 5, sec: 'Leaderless Replication' },
    { src: 'ddia', ch: 6, sec: 'Partitioning of Key-Value Data' },
    { src: 'ddia', ch: 3, sec: 'SSTables and LSM-Trees' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'Operations (Xu’s scope): put(key, value) stores a value under a key and get(key) returns it. The value is opaque to the store, as in Dynamo, Memcached and Redis, and short keys perform better than long ones.',
        'Size and volume: every key-value pair is under 10 KB, but the data set is big, far beyond what one server can hold.',
        'High availability: the store keeps answering quickly while servers fail. High scalability with automatic scaling: servers are added and removed automatically as traffic changes.',
        'Tunable consistency and low latency: each caller decides how many replicas must answer, trading freshness for speed.',
        'Out of scope: range scans, secondary indexes and multi-key transactions. Hashing keys scatters neighboring keys across nodes, so a range query would have to visit every partition (DDIA ch. 6).',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Availability first: writes keep succeeding while some replicas are unreachable, and stale reads or conflicting versions are reconciled later. This is the trade Dynamo and Cassandra make and Xu recommends.',
        'Latency: single-digit milliseconds at p99 for get and put inside one data center (assumption; Xu asks only for low latency). With W and R below N, the coordinator never waits for the slowest replica.',
        'Durability: an acknowledged write survives a node crash (commit log plus W replicas) and the loss of a whole data center (replicas in more than one).',
        'Scalability: capacity and throughput grow with the node count, and adding or removing a node moves only about 1/n of the keys.',
        'No single point of failure: there is no master; every node runs the same code and can coordinate any request (Xu).',
        'Heterogeneity: a server with more capacity takes a proportionally bigger share of the keys (Xu).',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Assumptions (Xu gives no traffic figures): 10 B keys averaging 1 KB, well under the 10 KB cap, and N = 3 replicas. Data: 10 B × 1 KB = 10 TB, × 3 = 30 TB stored. At the 10 KB cap the same keys would need 300 TB.',
        'Nodes: with 2 TB disks kept about half full to leave room for compaction and growth (assumption), 30 TB ÷ 1 TB = 30 nodes, each holding ~1 B key copies.',
        'Writes (assume 100 K puts/s at peak): every put goes to all 3 replicas, so 300 K replica writes/s × 1 KB = 300 MB/s across the cluster, ~10 K writes/s and 10 MB/s per node, an easy rate for sequential appends.',
        'Reads (assume 400 K gets/s at peak): the coordinator sends each read to all 3 replicas and waits for R of them (DDIA), so 1.2 M replica reads/s, ~40 K/s per node. Quorums triple the internal traffic.',
        'Bloom filters: at ~10 bits per key for a ~1% false-positive rate (standard sizing, not in the books), 1 B keys need 10^10 bits ≈ 1.25 GB of RAM per node, so every filter stays in memory.',
        'A second data center for outages doubles storage and nodes (60 TB, 60 nodes) and adds ~100 MB/s ≈ 0.8 Gbps of cross-data-center replication if each write crosses the link once (assumption).',
      ],
    },
    {
      name: 'API',
      points: [
        'get(key) → { values[], context }: usually one value, but after concurrent writes every conflicting version (the siblings), plus an opaque context that carries the vector clock; Riak calls it the causal context (DDIA).',
        'put(key, value, context) → ok after W acknowledgments. The context from the preceding get tells the store which versions the new value replaces; a put without one counts as concurrent with every stored version (DDIA).',
        'delete(key, context) writes a tombstone, a deletion marker that merges and compaction respect, so a replica that missed the delete cannot copy the old value back during repair (DDIA ch. 3 and 5). Xu’s API stops at get and put.',
        'Consistency per call: N is fixed per keyspace, while W and R can be chosen per request, for example get(key, R = 1) for a page that tolerates staleness (per-request levels as in Cassandra; general practice, not in the books).',
        'Transport: a compact binary RPC, or HTTP as GET, PUT and DELETE on /v1/kv/{key}. A partition-aware client library can hash the key itself and send the request straight to a replica, saving a hop (DDIA ch. 6).',
        'Node-to-node RPCs: replicate(key, value, clock, hint) from coordinator to replica, gossip(membershipList) for failure detection, and merkleHashes(range, level) plus syncBucket(range) for anti-entropy.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'Stored record: key (short), value (opaque bytes under 10 KB), vector clock (a list of [server, counter] pairs) and a tombstone flag. A key can hold several sibling records until a client merges them.',
        'Partition key: hash(key), for example MD5, which DDIA names for Cassandra and MongoDB, places the key on the ring, and the record lives on the next N distinct servers clockwise. There is no other index.',
        'On each node, an LSM-tree engine following Xu’s Cassandra-based design: a commit log, a memtable, SSTables sorted by key, and one Bloom filter per SSTable. Writes become sequential appends; a read may have to check several SSTables.',
        'Cluster state, held by every node and spread by gossip: the membership list (member ID, heartbeat counter, last-updated time) and the ring (virtual-node token → server and data center).',
        'Repair state: hinted writes held for a down node, keyed by that node’s ID, and a Merkle tree per key range for anti-entropy.',
      ],
    },
    {
      name: 'Single server and the CAP choice',
      points: [
        'Single server: a hash table in memory is fast and simple. Compressing values and keeping only hot data in memory, with the rest on disk, stretches it further, but one machine still fills up quickly (10 TB here, far beyond one server’s memory) and is a single point of failure.',
        'Distributing the pairs across servers (a distributed hash table) raises CAP. Xu’s definitions: consistency means all clients see the same data at the same time on any node; availability means every request gets a response even if some nodes are down; partition tolerance means the system keeps working through a communication break between nodes.',
        'Network partitions cannot be avoided, so a CA system cannot exist in practice; the real choice is what to give up while a partition lasts. Xu’s example: replica n3 is cut off from n1 and n2.',
        'CP: block writes to n1 and n2 so the replicas never diverge, and return errors until the partition heals, as a bank that must show the exact balance would. AP: keep serving reads, possibly stale, and writes on n1 and n2, then sync n3 once the partition heals.',
        'DDIA’s caution: formally, CAP covers one consistency model (linearizability) and one kind of fault (a network partition) and says nothing about delays or dead nodes, so it has little practical value. DDIA treats it as a choice that applies only while partitioned and advises against CP/AP labels.',
        'Decision: AP with tunable consistency, the Dynamo and Cassandra model Xu recommends. Cost: reads can be stale and concurrent writes create conflicting versions, so the design needs versioning, conflict resolution and repair.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'A client sends get or put to any node; that node becomes the coordinator, a proxy between the client and the replicas (Xu fig. 6-17).',
        'The coordinator hashes the key, walks the ring clockwise to the first N distinct servers, sends the request to all N in parallel and replies after W acknowledgments (put) or R responses (get).',
        'Nodes learn the ring and each other’s health through gossip, so any node can route any key without a central directory. Cassandra and Riak work this way; HBase and Kafka keep the mapping in ZooKeeper instead (DDIA ch. 6).',
        'Fully decentralized: every node carries the same duties (client API, replication, conflict resolution, failure detection, failure repair and a storage engine), so there is no single point of failure and nodes can be added or removed automatically (Xu fig. 6-18).',
        'Replicas span data centers, and background processes (hinted handoff, read repair and Merkle-tree anti-entropy) bring diverged replicas back together.',
      ],
      diagram: `              hash ring: 8 servers, each with many virtual nodes
Client ─get/put─► n6 = coordinator (any node can take this role)
   ▲              │ hash(key), walk clockwise to the first N = 3
   │              │ distinct servers: n0, n1, n2
   │              ├─write/read─► n0 ─┐
   │              ├─write/read─► n1 ─┼─ ack, or value + vector clock
   │              └─write/read─► n2 ─┘
   └── reply after W acks (put) or R replies (get)
Every node: client API, replication, conflict resolution, gossip,
            hinted handoff, Merkle repair, storage engine`,
    },
    {
      name: 'Deep dive: partitioning and replication',
      points: [
        'Goals (Xu): spread data evenly, and move as little data as possible when servers join or leave. Hash mod n fails the second goal: in DDIA’s example, hash 123456 sits on node 6 of 10 but node 3 of 11, so growing the cluster relocates most keys.',
        'Consistent hashing: servers and keys hash onto one ring, and each key is stored on the first server clockwise from it, so adding or removing a server remaps only about k/n of the k keys (Xu ch. 5). DDIA prefers the name hash partitioning, since “consistent” here has nothing to do with replica consistency.',
        'Virtual nodes: each server takes many ring positions. With 100–200 virtual nodes per server, the standard deviation of load falls to 10%–5% of the mean (Xu ch. 5); Cassandra defaulted to 256 per node when DDIA was written. A server with twice the capacity gets twice the virtual nodes.',
        'Replication: from the key’s position, walk clockwise and store copies on the first N servers, skipping virtual nodes of a server already chosen, so the N copies land on N distinct machines (Xu). The coordinator waits for W of them; the others are written asynchronously.',
        'Placement: servers in one data center fail together (power, network, natural disasters), so replicas also go to other data centers joined by high-speed links (Xu). DDIA’s Cassandra-style refinement sets a replica count per data center and waits only for a quorum in the local one.',
        'Decision: consistent hashing with ~256 virtual nodes per server and N = 3 distinct servers per data center, in two data centers. Cost: no efficient range scans, ring metadata on every node, and a new node must stream data from many peers before it serves at full share.',
      ],
    },
    {
      name: 'Deep dive: quorum consensus and consistency models',
      points: [
        'Definitions (Xu): N replicas hold each key; a put succeeds once W replicas acknowledge it, and a get succeeds once R replicas respond. The coordinator still sends every request to all N: W = 1 means it stops waiting after the first acknowledgment, not that only one replica gets the data.',
        'Latency: with W = 1 or R = 1, the coordinator returns as soon as the fastest replica answers. A larger W or R gives better consistency but waits for slower replicas, so tail latency rises.',
        'Settings: R = 1 with W = N favors reads, but one dead replica then blocks every write (DDIA); W = 1 with R = N favors writes; W + R > N makes the write set and the read set overlap in at least one replica; W + R ≤ N gives no overlap but the lowest latency. N = 3, W = R = 2 tolerates one unavailable replica, and N = 5, W = R = 3 tolerates two.',
        'Consistency models (Xu): strong (a read never returns out-of-date data), weak (a read may miss the latest write) and eventual (weak, but all replicas converge given enough time). Strong consistency usually blocks new reads and writes until every replica agrees on the current write, which costs availability.',
        'DDIA’s caveat: Xu says W + R > N guarantees strong consistency, but stale reads still occur with sloppy quorums, concurrent writes, a read that overlaps a write, a write that failed on some replicas without being rolled back, or a replica restored from stale data. DDIA advises assuming Dynamo-style quorums are not linearizable.',
        'Decision: eventual consistency with N = 3, W = R = 2 counted in the local data center, and W = 1 or R = 1 for callers that value latency over freshness. Cost: each operation waits for the second-fastest of three replicas, and “up to date” is likely, not guaranteed.',
      ],
    },
    {
      name: 'Deep dive: versioning with vector clocks',
      points: [
        'How conflicts arise (Xu): replicas n1 and n2 both hold name = “john”. Two clients concurrently write “johnSanFrancisco” through server 1 and “johnNewYork” through server 2, creating versions v1 and v2. Both replace the original, so it can go, but nothing says whether v1 or v2 should win.',
        'Vector clock: a list of [server, version] pairs per data item; when server Si writes the item, it increments its own counter vi, or adds [Si, 1] if it has none. DDIA calls this structure a version vector, the right tool for comparing replica states.',
        'Xu’s example: Sx writes D1([Sx, 1]), then D2([Sx, 2]). Two clients both read D2 and write through Sy and Sz, giving D3([Sx, 2], [Sy, 1]) and D4([Sx, 2], [Sz, 1]). A client that reads both sees the conflict, merges them and writes D5([Sx, 3], [Sy, 1], [Sz, 1]) through Sx.',
        'Comparison: X is an ancestor of Y, safe to overwrite, if every counter in Y is ≥ the matching one in X. Two versions are siblings (a conflict) only if each has a counter higher than the other’s, as with ([s0, 1], [s1, 2]) and ([s0, 2], [s1, 1]); Xu’s wording checks one direction only, which would also flag a plain ancestor.',
        'Merging is application logic in the client: a shopping cart takes the union, but an item removed in one sibling then reappears unless removals leave tombstones (DDIA). Last write wins by timestamp, Cassandra’s only method, converges without client work but silently drops concurrent writes and depends on clocks.',
        'Decision: vector clocks with client-side merge, capped by dropping the oldest pairs past a threshold, say 10 pairs of ~12 B, ≤ 120 B or 12% of a 1 KB value (assumption). Cost: every client needs merge logic, reads may return several versions, and a capped clock can report false conflicts, though the Dynamo paper says Amazon has not hit that in production (Xu).',
      ],
      diagram: `D1([Sx,1]) ─write via Sx─► D2([Sx,2])
                            ├─write via Sy─► D3([Sx,2],[Sy,1]) ─┐
                            └─write via Sz─► D4([Sx,2],[Sz,1]) ─┤
      D3 and D4 are siblings: neither descends from the other   │
D5([Sx,3],[Sy,1],[Sz,1]) ◄─client merges, writes via Sx─────────┘`,
    },
    {
      name: 'Deep dive: the write and read paths',
      points: [
        'Write path (Xu, based on Cassandra): append the write to the commit log on disk, insert it into the memtable (an in-memory tree sorted by key) and acknowledge. When the memtable reaches its threshold, typically a few megabytes (DDIA), it is flushed to disk as a new SSTable while a fresh memtable takes writes.',
        'The commit log exists only to rebuild the memtable after a crash, so it needs no sorting and is discarded once its memtable is flushed. Each SSTable is immutable and sorted, holds each key once, and has a sparse in-memory index (one key every few kilobytes) over compressed blocks (DDIA).',
        'Read path (Xu): check the memtable; on a miss, ask each SSTable’s Bloom filter whether it might hold the key, and read only the SSTables that answer “maybe”, newest first. A Bloom filter never misses a present key, so its only error is an occasional wasted disk read, and it saves a full search for keys that do not exist (DDIA).',
        'Compaction merges SSTables in the background, like a merge sort, keeping the newest value per key and discarding overwritten and deleted values. Size-tiered compaction merges newer, smaller tables into older, larger ones; leveled compaction splits the key range into smaller SSTables and moves older data into separate levels, so it works more incrementally and uses less disk (DDIA).',
        'Why LSM rather than a B-tree (DDIA ch. 3): sequential writes sustain high write throughput and files compress better. Costs: a read may check several structures, compaction can spike tail latency, and if compaction falls behind, SSTables pile up until the disk fills, because the engine does not throttle writes.',
        'Decision: an LSM engine with a Bloom filter per SSTable, sized for the ~10 MB/s of writes per node in the estimates. Cost: write amplification, since compaction rewrites each value several times over its life, and a compaction backlog that must be monitored.',
      ],
      diagram: `put ─1─► commit log on disk (append-only, replayed after a crash)
 └──2──► memtable in RAM (sorted by key) ◄─1: look up─ get
              │ 3: flush when full                      │ 2: miss
              ▼                                         ▼
         SSTables on disk (sorted, ◄─3: “maybe”─── Bloom filter per SSTable
         immutable, compacted)                     (“no” = skip that table)`,
    },
    {
      name: 'Deep dive: failure detection with gossip',
      points: [
        'One server’s word is not enough: Xu marks a node down only when at least two independent sources agree, because a slow or cut-off node looks the same as a dead one.',
        'All-to-all multicast: every node heartbeats every other node. It is simple, but traffic grows with n², so 1,000 nodes send ~1 M heartbeats per round.',
        'Gossip (Xu): each node keeps a membership list of member IDs, heartbeat counters and last-update times, increments its own counter periodically, and sends heartbeats to a few random nodes, which pass them on. Receivers keep the latest information, and a member whose counter has not risen for a set period is considered offline.',
        'Xu’s example: s0’s list shows member 2 stuck at counter 9908, last updated at 11:58:02, while the others updated around 12:00. s0 gossips this; once other nodes confirm that s2’s counter has stopped, s2 is marked down and the news spreads.',
        'Cost (assumption: one round per second, 3 random peers each): 1,000 nodes send ~3,000 gossip messages/s instead of ~1 M heartbeats/s, and news reaches every node in on the order of log n rounds, about 10 here (a general property of gossip, not in the books). The same channel spreads ring membership (DDIA ch. 6).',
        'Decision: gossip with heartbeat counters, where “down” only reroutes requests (sloppy quorum, hinted handoff) and removing a node for good is a separate, operator-approved step. Cost: detection takes several seconds and views differ briefly between nodes; DDIA warns that automatic rebalancing on top of automatic detection can overload a merely slow node and cascade.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Temporary failure: with a strict quorum, an operation fails when fewer than W (or R) of the key’s N home replicas answer. A sloppy quorum (Xu, from Dynamo) instead uses the first W healthy servers for writes and the first R healthy servers for reads on the ring, skipping offline ones.',
        'Hinted handoff: while s2 is down, s3 accepts its writes along with a hint naming s2, and hands them back when s2 returns (Xu fig. 6-12). DDIA’s caveat: a sloppy quorum only guarantees that W nodes somewhere hold the write, so a read of the home replicas can miss it until handoff completes. Riak enables sloppy quorums by default; Cassandra and Voldemort do not.',
        'Permanent failure: anti-entropy compares replicas and copies the newest version wherever it is missing (Xu), while read repair fixes stale replicas that a read happens to touch (DDIA). A Merkle tree makes the comparison cheap: hash each key, give each bucket of keys one hash, then hash pairs of children up to a single root.',
        'Two replicas compare roots; equal roots mean identical data. Otherwise they descend only where child hashes differ and sync just those buckets: in Xu’s example (keys 1–12 in 4 buckets, key 8 missing on server 2), only the bucket holding keys 7–9 is transferred.',
        'Scale: Xu suggests 1 M buckets per 1 B keys, 1,000 keys per bucket. On a node with 1 B keys of 1 KB, each mismatched bucket costs ~1 MB instead of resending the node’s 1 TB, and the tree is only about 20 levels deep (2^20 ≈ 1 M). Transfer grows with the differences, not the data size.',
        'Data-center outage (power, network, disaster): data is replicated across data centers, so clients carry on through another one (Xu). In DDIA’s Cassandra-style setup, writes wait for a quorum in the local data center and reach the remote one asynchronously, so a cross-data-center link failure does not block writes.',
      ],
    },
    {
      name: 'Scaling and bottlenecks',
      points: [
        'Adding capacity: a new node claims its virtual-node positions and streams its share from many peers at once. Growing from 30 to 31 nodes moves ~1 TB (30 TB ÷ 31); throttled to 100 MB/s (assumption), that takes ~3 hours.',
        'Rebalancing competes with live traffic, and DDIA warns that fully automatic rebalancing can overload nodes and the network; throttle streaming and keep an operator in the loop for large moves.',
        'Hot keys: hashing cannot split one very hot key. For a hot write key, append a two-digit random suffix to spread writes over 100 keys, at the cost of reading all 100 and combining them (DDIA); for a hot read key, cache it in front of the store (general practice, not in the books).',
        'Compaction: at high write rates it can fall behind, and the engine does not slow writes down, so SSTables accumulate and reads slow (DDIA). Plan for disks about half full, add nodes before they pass ~70% (assumption) and alert on compaction backlog.',
        'At 10× (100 B keys, 1 M puts/s): ~300 TB per data center and ~300 nodes. Per-node load stays flat because nodes grow with the data; what grows is gossip traffic, ring metadata (300 × 256 ≈ 77 K tokens, still small) and the time to stream data onto new nodes.',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Latency: p99 of get and put per consistency level, and the rate of operations that cannot gather W or R replies. That rate pages first, because it is user-visible unavailability.',
        'Staleness and conflicts: reads that trigger read repair, reads that return siblings, and Merkle mismatches per anti-entropy run. DDIA urges measuring staleness so that “eventual” has a number.',
        'Repair backlog: pending hinted writes per node and their age. A backlog that keeps growing means a node has been down for longer than a blip and needs the permanent-failure path.',
        'Membership: nodes marked down by gossip, and nodes flapping between up and down, which usually means overload or a bad network link rather than a crash.',
        'Storage engine: SSTables read per get, the Bloom filters’ false-positive rate, pending compaction bytes and disk usage per node; alert before a compaction backlog or a full disk slows reads.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Xu’s goals and techniques: big data, dataset partition, incremental scalability and heterogeneity → consistent hashing with virtual nodes; highly available reads → replication across data centers; highly available writes → versioning and conflict resolution with vector clocks; tunable consistency → quorum consensus.',
        'Failures and techniques: detection → gossip; temporary failures → sloppy quorum and hinted handoff; permanent failures → Merkle-tree anti-entropy; data-center outage → cross-data-center replication. Each node stores data in an LSM engine with Bloom filters.',
        'Tradeoffs accepted: stale reads during partitions, quorums that are probabilistic rather than linearizable (DDIA), conflict merging pushed to clients, no range queries, and compaction overhead.',
        'Next steps: values built from CRDTs that merge themselves (DDIA cites Riak’s data types), staleness metrics per keyspace, and a strongly consistent mode for keys that need it, which takes consensus rather than quorums (DDIA ch. 9).',
      ],
    },
  ],
  summary:
    'A key-value store for pairs under 10 KB and far more data than one server holds must stay available through failures, so it is AP with tunable consistency, like Dynamo and Cassandra. Keys are placed by consistent hashing with virtual nodes and copied to the next N = 3 distinct servers clockwise, in more than one data center. Any node can coordinate a request: it sends it to all N replicas and answers after W acknowledgments or R responses, and W = R = 2 makes reads and writes overlap, though DDIA warns that this is not linearizable. Concurrent writes are kept as siblings with vector clocks and merged by the client. Gossip with heartbeat counters detects failures, sloppy quorums with hinted handoff cover temporary ones, and Merkle trees sync only the buckets that differ after permanent ones. Each node writes to a commit log and memtable, flushes sorted SSTables and uses Bloom filters on reads. At 10 B keys of 1 KB, that is 30 TB on ~30 nodes per data center.',
};

export const practice = {
  prompt:
    'Design a distributed key-value store like Dynamo or Cassandra: get and put for pairs under 10 KB, about 10 billion keys, 100 K writes and 400 K reads per second at peak, high availability, automatic scaling and tunable consistency.',
  stages: [
    {
      q: 'What do you clarify first, and which requirements drive the design?',
      sample:
        'The operations, just get and put by key, and the pair size, under 10 KB. The data set is too big for one server, and the store must stay available during failures, scale automatically as servers are added or removed, offer tunable consistency and keep latency low. Range scans and transactions are out of scope, and since availability matters more than consistency during a network partition, I would build an AP store.',
      keywords: [
        ['get', 'put'],
        ['10 kb', 'small'],
        ['availability', 'available'],
        ['automatic', 'scale', 'scaling'],
        ['tunable', 'consistency'],
        ['partition', 'cap', 'ap'],
      ],
    },
    {
      q: 'Estimate storage, node count and internal traffic for 10 billion keys of 1 KB, 100 K puts and 400 K gets per second.',
      sample:
        '10 billion keys at 1 KB is 10 TB, or 30 TB with three replicas; with 2 TB disks kept half full, that is about 30 nodes. Every put goes to all three replicas, so 300 K replica writes per second, about 10 K per node, and every get is sent to three replicas too, 1.2 M replica reads per second. Bloom filters at about 10 bits per key need about 1.25 GB of memory per node.',
      keywords: [
        ['30 tb', 'terabyte'],
        ['30 nodes', 'nodes'],
        ['three replicas', 'replica'],
        ['per second', '/s'],
        ['bloom filter', 'bloom'],
      ],
    },
    {
      q: 'What does the API look like, and what does each node store for a key?',
      sample:
        'get(key) returns the value, or several sibling versions after concurrent writes, plus a context holding the vector clock; put(key, value, context) sends that context back so the store knows which versions the new value replaces. Each record holds the key, the opaque value, its vector clock and a tombstone flag for deletes. The hash of the key places it on the ring, and each node keeps records in an LSM engine: a commit log, a memtable and sorted SSTables with Bloom filters.',
      keywords: [
        ['get', 'put'],
        ['context', 'vector clock'],
        ['sibling', 'versions'],
        ['tombstone', 'delete'],
        ['hash', 'ring'],
        ['sstable', 'memtable', 'lsm'],
      ],
    },
    {
      q: 'Walk through a put and a get from the client to the replicas.',
      sample:
        'The client sends the request to any node, which acts as coordinator. It hashes the key onto the consistent-hashing ring, walks clockwise to the first three distinct servers and sends the request to all of them in parallel. A put returns after W acknowledgments and a get after R responses; with N = 3 and W = R = 2 the read and write sets overlap. On each replica a write goes to the commit log and the memtable, and a read checks the memtable, then the Bloom filters, then the SSTables.',
      keywords: [
        'coordinator',
        ['consistent hashing', 'ring'],
        ['clockwise', 'distinct servers'],
        ['quorum', 'acknowledgments', 'overlap'],
        ['commit log', 'memtable'],
        ['bloom filter', 'sstable'],
      ],
    },
    {
      q: 'Two clients update the same key at the same moment through different servers. How does the store detect and resolve the conflict, and what does that cost?',
      sample:
        'Each value carries a vector clock of server and counter pairs, and the server that handles a write increments its own counter. If one clock is at least the other in every entry, the newer version replaces the older; if each has a higher counter somewhere, the versions are concurrent siblings. The store keeps both and returns them on the next get, and the client merges them, for example by taking the union of a shopping cart, and writes the result back. The cost is merge logic in every client and clock metadata on every value, so clocks are capped by dropping the oldest pairs, which can create false conflicts.',
      keywords: [
        ['vector clock', 'version vector'],
        ['counter', 'increment'],
        ['sibling', 'concurrent', 'conflict'],
        ['merge', 'reconcile'],
        ['client', 'client side'],
        ['oldest', 'threshold', 'capped'],
      ],
    },
    {
      q: 'How does the store detect failures, and how does it recover from temporary, permanent and data-center failures?',
      sample:
        'Nodes gossip membership lists with heartbeat counters, and a node whose counter stops rising is marked down once other nodes confirm it, which is far cheaper than all-to-all heartbeats. For a temporary failure, a sloppy quorum writes to the next healthy server, which keeps a hint and hands the data back when the node returns. For a permanent failure, anti-entropy compares Merkle trees from the root down and syncs only the buckets that differ. Replicas in several data centers keep data reachable through a data-center outage.',
      keywords: [
        ['gossip', 'heartbeat'],
        ['sloppy quorum', 'sloppy'],
        ['hinted handoff', 'hint'],
        ['merkle tree', 'merkle'],
        ['anti-entropy', 'anti entropy'],
        ['data center', 'cross data center'],
      ],
    },
  ],
  summary:
    'I would build an AP store in the Dynamo style. Keys are hashed onto a consistent-hashing ring with virtual nodes and copied to the next three distinct servers clockwise, across data centers. Any node coordinates a request, sends it to all three replicas and answers after W acknowledgments or R responses; W = R = 2 overlaps reads and writes, and W = 1 or R = 1 trades freshness for latency. Vector clocks detect concurrent writes, which come back as siblings for the client to merge. Gossip with heartbeat counters detects failures, sloppy quorums with hinted handoff cover temporary ones, and Merkle-tree anti-entropy repairs permanent ones by syncing only differing buckets. Each node runs an LSM engine: commit log, memtable, SSTables and Bloom filters. For 10 billion 1 KB keys that is 30 TB on about 30 nodes per data center.',
};
