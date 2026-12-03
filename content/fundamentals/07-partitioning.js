/** Module 07 — Partitioning. Splitting data by key: range vs hash, consistent hashing, hot keys, secondary indexes, rebalancing. */
export default {
  id: 'partitioning',
  title: 'Partitioning',
  summary: 'Split data across machines by key without hot spots, keep secondary indexes usable, and rebalance safely.',
  cards: [
    {
      id: 'sharding',
      title: 'Partitioning by key range vs hash',
      difficulty: 'medium',
      meaning:
        'Splitting a dataset so each record belongs to exactly one partition (shard), each stored on its own node or replica set. Key-range partitioning gives each partition a contiguous, sorted range of keys; hash partitioning gives each partition a range of the key’s hash.',
      why: 'Replication copies the whole dataset to every node, so it cannot fix data too big for one machine or a write rate one leader cannot absorb. Partitioning spreads both, so 10 nodes can in principle handle 10× the data and throughput of one (DDIA).',
      when: 'When data outgrows one machine’s disk or memory, or the write rate outgrows one leader even after tuning and batching. Until then, one leader plus read replicas is simpler and keeps joins and transactions local.',
      example:
        'A chat app keys messages by (conversation_id, sent_at). Hashing conversation_id spreads conversations evenly over 64 shards, and sorting by sent_at within each shard makes “last 50 messages in this chat” a single-shard range scan: Cassandra’s compound-key pattern.',
      types: [
        'Key-range partitioning (Bigtable, HBase, MongoDB before 2.4)',
        'Hash partitioning (Cassandra, MongoDB hashed sharding)',
        'Compound key: hash the first column, sort by the rest',
        'Directory-based: a lookup table maps keys to shards',
      ],
      tradeoffs:
        'Range partitioning keeps scans cheap, but sequential keys such as timestamps send every write to one hot partition; hashing spreads the load but scatters adjacent keys, so range queries hit every partition. Either way, cross-shard joins, transactions and resharding become your problem.',
      phrase:
        'I’d hash-partition messages by conversation_id and sort by timestamp within each shard, so the hottest query, recent messages in one chat, stays on one shard.',
      hook: 'Shard by the query you run most.',
      tldr: 'Ranges keep order but invite hot spots; hashes spread load but lose range scans.',
      details: [
        'Range hot spot (DDIA): sensor readings keyed by timestamp all land in the current day’s partition. Prefixing the key with the sensor name spreads the writes, at the cost of one range query per sensor when reading a time window across sensors.',
        'The hash need not be cryptographic, but it must be stable across processes: MongoDB uses MD5 and Voldemort uses Fowler–Noll–Vo, whereas Java’s Object.hashCode() can differ between processes. With hashed sharding, MongoDB sends range queries to every partition.',
        'Pick the shard key from the access pattern: the attribute most queries filter on, with high cardinality and an even spread, which is Xu’s main criterion. A skewed key such as country or a celebrity’s user ID concentrates load however many shards you add.',
        'Xu’s sharding challenges: resharding when a shard fills up or exhausts faster than others; the celebrity (hotspot key) problem; and joins across shards, usually answered by denormalizing. Acing adds that joins on the shard-key column stay efficient and that sums and counts aggregate easily across shards, while medians and percentiles do not.',
        'Partitioning and replication combine: each partition has a leader and followers on different nodes, so one node leads some partitions and follows others.',
      ],
      quiz: {
        q: 'An IoT store keys readings by timestamp in a range-partitioned database; one node runs at 100% CPU while nine sit idle. Most queries read one device’s readings for a day. Which key fixes this?',
        choices: [
          'Hash of the timestamp, so writes scatter across partitions',
          '(device_id, timestamp): partition by device, sort by time',
          'A random UUID per reading plus a secondary index on time',
          'Keep timestamp keys and add read replicas to the hot node',
        ],
        answer: 1,
        why: 'Leading with device_id spreads concurrent writes across devices, and sorting by timestamp within a device keeps the common query a single-partition range scan. Hashing the timestamp or using random UUIDs also spreads writes but turns each per-device query into a scatter across partitions, and read replicas cannot relieve a write hot spot, since every write still goes to one leader.',
      },
      refs: [
        { src: 'ddia', ch: 6, sec: 'Partitioning by Key Range' },
        { src: 'ddia', ch: 6, sec: 'Partitioning by Hash of Key' },
        { src: 'xu1', ch: 1, sec: 'Database scaling' },
        { src: 'acing', ch: 4, sec: '4.4' },
      ],
    },
    {
      id: 'consistent-hashing',
      title: 'Consistent hashing and virtual nodes',
      difficulty: 'medium',
      meaning:
        'A scheme that hashes servers and keys onto the same ring; each key belongs to the first server clockwise from it, so adding or removing a server moves only the keys in one arc, about k/n of k keys on n servers, instead of nearly all of them.',
      why: 'With serverIndex = hash(key) % N, changing N remaps most keys: a cache cluster that loses one of four servers sends most clients to the wrong server and causes a storm of cache misses (Xu). The ring limits movement to the affected range.',
      when: 'Clusters whose membership changes: distributed caches and Dynamo-style key-value stores. Xu lists Dynamo’s and Cassandra’s partitioning, Discord, the Akamai CDN and Google’s Maglev load balancer as users.',
      example:
        'Four cache servers sit on a ring with 200 virtual nodes each. A fifth joins and takes over the arcs just counter-clockwise of its 200 points, so about a fifth of the keys move, all to the new server. With hash % N, going from 4 to 5 servers would move about 4 keys in 5.',
      types: [
        'Basic ring (one point per server)',
        'Virtual nodes (many points per server)',
        'Weighted virtual nodes for larger servers',
        'Fixed partitions mapped to nodes (DDIA’s alternative)',
      ],
      tradeoffs:
        'More virtual nodes give a more even spread but cost memory for ring metadata; the ring does nothing for a single hot key. Random boundaries can split unevenly, and DDIA notes the scheme works poorly for databases, most of which use fixed or dynamic partitions instead.',
      phrase:
        'I’d put cache servers on a hash ring with a couple of hundred virtual nodes each, so adding a node moves about a 1/N slice of keys instead of reshuffling everything.',
      hook: 'Move one arc, not every key.',
      tldr: 'Hash servers and keys onto one ring; membership changes move only neighboring keys.',
      details: [
        'Two flaws of the basic ring (Xu): arcs end up different sizes, and removing a server doubles its neighbor’s share; keys can also cluster so one server holds most of the data. Virtual nodes fix both by giving every server many points on the ring.',
        'Balance improves with more virtual nodes: Xu cites an experiment where the standard deviation of load is about 10% of the mean with 100 virtual nodes and about 5% with 200. More virtual nodes cost more metadata storage.',
        'Affected keys: adding s4 moves only the keys between s4 and the next server counter-clockwise, s3; removing s1 moves the keys between s0 and s1 to the next server clockwise, s2.',
        'Heterogeneous hardware gets more virtual nodes per larger server. For replication, walk clockwise and take the first N distinct physical servers, skipping extra virtual nodes of servers already chosen (Xu).',
        'DDIA’s caveat: “consistent” here has nothing to do with replica or ACID consistency, database documentation often uses the term inaccurately, and most databases use a fixed number of partitions or dynamic splitting instead. Cassandra’s scheme, partitions proportional to nodes with random split points, is closest to the original definition.',
      ],
      quiz: {
        q: 'A 10-node cache cluster routes with hash(key) % 10. After an 11th node is added, the database behind it is overloaded for an hour. What explains it, and what fixes it?',
        choices: [
          'Most keys now map to another node; route with a ring of vnodes',
          'The new node starts empty; pre-warm only it before adding it',
          'The hash is skewed; switch from MD5 to SHA-256 for evenness',
          'The step was too small; add the 11th and 12th nodes together',
        ],
        answer: 0,
        why: 'Going from % 10 to % 11 changes the node for about 10 of every 11 keys, so nearly the whole cache misses at once; on a ring, the new node takes only about 1/11 of the keys. Pre-warming the new node does not help because the misses are spread over every node, a different hash function does not change the modulo arithmetic, and adding two nodes remaps keys again.',
      },
      refs: [
        { src: 'xu1', ch: 5, sec: 'Virtual nodes' },
        { src: 'xu1', ch: 5, sec: 'The rehashing problem' },
        { src: 'ddia', ch: 6, sec: 'Partitioning by Hash of Key' },
        { src: 'ddia', ch: 6, sec: 'Strategies for Rebalancing' },
      ],
    },
    {
      id: 'hot-partitions',
      title: 'Hot keys and skewed load',
      difficulty: 'medium',
      meaning:
        'Skew is load spread unevenly across partitions; a hot spot is a partition with disproportionate load, often caused by a single hot key, such as a celebrity’s user ID or a viral post’s ID, that receives far more reads or writes than any other.',
      why: 'Hashing spreads distinct keys, but every request for one key lands on the same partition, so one key can saturate a node while the rest of the cluster idles. In DDIA’s extreme, 9 of 10 nodes sit idle and the cluster runs at one node’s throughput.',
      when: 'Social graphs and feeds with celebrity accounts, like and view counters, flash sales on one product, trending hashtags, and any shard key with a heavy-tailed distribution.',
      example:
        'A viral post receives 50 K likes/s, all incrementing one counter row on one shard. Splitting the counter into 100 sub-keys (post_id#00 to post_id#99), each taking random increments, spreads the writes across partitions; reading the total sums 100 values, which a short-lived cache absorbs.',
      types: [
        'Read-hot keys (viral content, celebrity profiles)',
        'Write-hot keys (counters, flash-sale inventory)',
        'Key salting: split one key into N sub-keys',
        'Caching or extra replicas for hot reads',
        'Dedicated shards for celebrity keys',
      ],
      tradeoffs:
        'Salting multiplies read cost by the number of sub-keys and needs a record of which keys are split; caching hot reads adds staleness; dedicated celebrity shards and special-case code paths add operational work and must follow popularity as it shifts.',
      phrase:
        'Celebrity keys will be hot however we shard, so I’d split their write-heavy counters across 100 salted sub-keys and serve their reads from cache.',
      hook: 'Hashing cannot split one key.',
      tldr: 'Even sharding fails when one key is famous; split it, cache it or isolate it.',
      details: [
        'DDIA’s salting: append a random two-digit number to a hot key and its writes spread over 100 keys on different partitions. Every read must then fetch all 100 and combine them, so apply it only to the few keys known to be hot and keep a record of which keys are split.',
        'Most data systems cannot detect and compensate for skew automatically, so the application owns it (DDIA). Xu’s answer to the celebrity problem is a shard per celebrity, which may itself need further partitioning.',
        'Separate read heat from write heat: read-hot keys yield to caching and extra replicas of their partition; write-hot keys need splitting, or increments batched and aggregated before they reach storage.',
        'Detect per partition: alert on per-shard QPS, p99 latency, CPU and queue lag, and track the top keys by request rate. A cluster-wide average hides one saturated shard.',
        'Interview tell: when the prompt has celebrities or viral items (news feed, likes, ticket on-sales), raise skew before the interviewer does, and say whether you would split, cache or isolate on each path.',
      ],
      quiz: {
        q: 'A like counter for one viral post takes 40 K increments/s. Its shard is at 100% CPU while the others sit at 10%. Which change relieves that shard?',
        choices: [
          'Add more shards and rehash so keys spread more evenly',
          'Add read replicas behind the hot shard’s leader',
          'Cache the counter value in Redis with a 1 s TTL',
          'Split the counter into 100 sub-keys and sum on read',
        ],
        answer: 3,
        why: 'Every increment for one key hashes to the same shard, so only splitting the key spreads the writes; reads then sum 100 sub-counters, which a cache can absorb. More shards or a rehash still put that key on one shard, read replicas still send every write to the leader, and a cache helps reads, not 40 K increments per second.',
      },
      refs: [
        { src: 'ddia', ch: 6, sec: 'Skewed Workloads and Relieving Hot Spots' },
        { src: 'xu1', ch: 1, sec: 'Database scaling' },
      ],
    },
    {
      id: 'secondary-indexes',
      title: 'Secondary indexes on partitioned data',
      difficulty: 'hard',
      meaning:
        'A secondary index (cars by color, orders by merchant) does not follow the primary-key partitioning, so it is either local, with each partition indexing only its own records, or global, covering all records but itself partitioned by the indexed term.',
      why: 'Many queries filter on something other than the primary key. Without a plan, each such query must visit every partition, and its latency is set by the slowest one.',
      when: 'Any partitioned store queried by non-key attributes: search filters such as color, make and price; all orders for a merchant when orders are sharded by order ID; user lookup by email when users are sharded by user ID.',
      example:
        'Used-car listings are sharded by listing ID across 20 partitions. With local indexes, “red cars” is a scatter/gather to all 20 and waits for the slowest. With a global index partitioned by term, color:red lives on one index partition, so the read touches one node, but each new listing may update index partitions on other nodes, usually asynchronously.',
      types: [
        'Local (document-partitioned) index',
        'Global (term-partitioned) index, by term or by hash of term',
        'Scatter/gather query',
        'Asynchronously updated global index',
      ],
      tradeoffs:
        'Local indexes keep writes on one partition and cost scatter/gather reads with tail-latency amplification; global indexes give single-partition reads and cost writes that span partitions, either as slow distributed transactions or as asynchronous, briefly stale updates.',
      phrase:
        'Orders are sharded by order_id, so for merchant lookups I’d add a global index partitioned by merchant_id, updated asynchronously, and accept brief index lag over scatter/gather on every query.',
      hook: 'Local writes or local reads, pick one.',
      tldr: 'Local indexes make reads scatter; global indexes make writes span partitions.',
      details: [
        'Local index: each partition indexes only its own documents, so a write touches one partition, but a query by color goes to all partitions and merges the results. Even in parallel, scatter/gather is prone to tail latency amplification, since the answer waits for the slowest partition.',
        'DDIA lists MongoDB, Riak, Cassandra, Elasticsearch, SolrCloud and VoltDB as using document-partitioned secondary indexes. Vendors advise partitioning so that common secondary queries hit one partition, which stops working once a query filters on two attributes, such as color and make.',
        'Global index: color:red lists matches from every partition, and the index is partitioned by term (good for range scans, such as on price) or by a hash of the term (more even). A read touches one index partition; a write may touch as many index partitions as the document has indexed terms.',
        'Keeping a global index exactly current needs a distributed transaction across partitions, so updates are usually asynchronous. DynamoDB’s global secondary indexes normally update within a fraction of a second but can lag longer during infrastructure faults; Riak’s search and Oracle’s data warehouse also offer global indexes (DDIA).',
        'Hand-rolled indexes in a key-value store, a value-to-IDs mapping maintained by application code, drift out of sync through race conditions and partial write failures unless the record and index writes are made atomic.',
      ],
      quiz: {
        q: 'Product search filters 200 M items by brand across 50 partitions keyed by product ID. Reads outnumber writes 50 to 1, p99 must stay low, and a new item may take a second to appear. Which design fits?',
        choices: [
          'Local indexes on each partition, queried by scatter/gather',
          'A global index partitioned by brand, updated asynchronously',
          'One unpartitioned global index on a single large node',
          'A global index kept exact by a distributed transaction per write',
        ],
        answer: 1,
        why: 'With reads dominating and a second of lag allowed, a term-partitioned global index sends each brand query to one partition, and asynchronous updates keep writes cheap. Local indexes make every query wait for the slowest of 50 partitions, a single index node becomes the bottleneck partitioning was meant to remove, and a distributed transaction per write buys freshness nobody asked for at a cost in write latency and availability.',
      },
      refs: [
        { src: 'ddia', ch: 6, sec: 'Partitioning Secondary Indexes by Document' },
        { src: 'ddia', ch: 6, sec: 'Partitioning Secondary Indexes by Term' },
        { src: 'ddia', ch: 6, sec: 'Partitioning and Secondary Indexes' },
      ],
    },
    {
      id: 'rebalancing-routing',
      title: 'Rebalancing and request routing',
      difficulty: 'hard',
      meaning:
        'Rebalancing moves partitions between nodes as data, load or membership changes, ideally while serving traffic and moving no more data than necessary. Request routing is how a request for a key reaches the node that currently owns its partition.',
      why: 'Clusters grow, shrink and lose machines. Hash mod N moves most keys on every change, an eager automatic rebalance can start a cascading failure, and stale routing metadata sends requests to nodes that no longer hold the data.',
      when: 'Adding capacity to a sharded database, replacing a failed node, splitting a partition that grew too large, and whenever a design says “we will add shards later”.',
      example:
        'A 10-node cluster starts with 1,000 partitions, about 100 per node. An 11th node takes about 91 whole partitions from the others, roughly 9% of the data, while every key stays in its partition. ZooKeeper records the new partition-to-node map and notifies the routing tier, which updates its table.',
      types: [
        'Fixed number of partitions (Riak, Elasticsearch, Couchbase, Voldemort)',
        'Dynamic splitting and merging (HBase, RethinkDB, MongoDB)',
        'Partitions proportional to nodes (Cassandra, Ketama)',
        'Routing via any node, a routing tier, or partition-aware clients',
        'Coordination via ZooKeeper or gossip',
      ],
      tradeoffs:
        'Fixed partitions are simple but cap the cluster at the partition count and grow large if data outgrows the plan; dynamic splitting adapts, but an empty database starts on one partition; automatic rebalancing saves operator time but can overload the network at the worst moment; a coordination service adds a dependency, and gossip puts that complexity in every node.',
      phrase:
        'I’d pre-create many more partitions than nodes, move whole partitions when nodes join, keep the assignment in ZooKeeper, and have a human approve each rebalance.',
      hook: 'Move partitions, never re-hash keys.',
      tldr: 'Move whole partitions, not keys, and keep one authoritative map of who owns what.',
      details: [
        'Why not hash mod N (DDIA): a key with hash 123456 lives on node 6 of 10, node 3 of 11 and node 0 of 12, so every change to N moves most keys. Mapping hash ranges to partitions and partitions to nodes decouples keys from the node count.',
        'Fixed partitions: only whole partitions move, and keys never change partition, but the count chosen at creation caps the number of nodes, and partitions grow with the data, making rebalancing and recovery slow when they get large.',
        'Dynamic partitioning splits a partition when it exceeds a size threshold (10 GB by default in HBase) and merges small ones, so the partition count follows the data. An empty database starts with one partition on one node, so HBase and MongoDB allow pre-splitting.',
        'Partitions proportional to nodes (Cassandra, which used 256 per node by default when DDIA was written): a joining node splits randomly chosen partitions and takes half of each. Automatic rebalancing combined with automatic failure detection can cascade, so Couchbase, Riak and Voldemort only propose an assignment and wait for an administrator to commit it.',
        'Routing: send to any node and let it forward (Cassandra and Riak, which spread cluster state by gossip); use a routing tier (MongoDB’s mongos with its config servers; HBase, SolrCloud and LinkedIn’s Espresso, through Helix, track assignments in ZooKeeper); or make clients partition-aware. DNS is usually enough to find the routing nodes themselves.',
      ],
      quiz: {
        q: 'A cluster rebalances automatically. One node slows under a load spike, its peers mark it dead and start moving its partitions, and soon three nodes are overloaded. Which change best prevents a repeat?',
        choices: [
          'Lower the failure-detection timeout so dead nodes are found faster',
          'Switch from fixed partitions to hash mod N placement for simplicity',
          'Require an operator to approve the rebalances the system proposes',
          'Use smaller partitions so that each move finishes more quickly',
        ],
        answer: 2,
        why: 'The node was slow, not dead, and automatic failure detection combined with automatic rebalancing turned one hot node into a cascade by adding transfer load. DDIA recommends a human in the loop, which Couchbase, Riak and Voldemort build in. A shorter timeout triggers this more often, hash mod N moves far more data on every change, and smaller partitions still move load off a node that only needed time.',
      },
      refs: [
        { src: 'ddia', ch: 6, sec: 'Strategies for Rebalancing' },
        { src: 'ddia', ch: 6, sec: 'Operations: Automatic or Manual Rebalancing' },
        { src: 'ddia', ch: 6, sec: 'Request Routing' },
      ],
    },
  ],
};
