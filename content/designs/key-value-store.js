/** Design Distributed Key-Value Store. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'key-value-store',
  title: 'Design Distributed Key-Value Store',
  category: 'infrastructure',
  difficulty: 'hard',
  tags: ['partitioning', 'replication', 'consistency', 'consistent-hashing'],
  concepts: [],
  refs: [
    { text: 'Alex Xu Vol.1: Key-Value Store' },
    { text: 'DDIA Ch.5: Replication' },
    { text: 'DDIA Ch.6: Partitioning' },
    { text: 'DDIA Ch.9: Consistency' },
  ],
  steps: [
    {
      name: 'Problem understanding',
      points: [
        'Build a service that stores and retrieves values by key.',
        'The important part is not the API shape; it is how we distribute keys, replicate data, handle failures, and define consistency.',
      ],
    },
    {
      name: 'Clarifying questions',
      points: [
        'Ask value size, QPS, read/write ratio, durability needs, consistency requirement, allowed latency, multi-region or single-region, and whether range scans are needed.',
        'If only simple key lookup is needed, hash partitioning is a natural fit.',
      ],
    },
    {
      name: 'API + data model',
      points: [
        'Minimal APIs: put(key, value), get(key), delete(key).',
        'Metadata may include version/vector clock/timestamp, TTL, and replication info.',
        'If conflicts are possible, values may need versions instead of a single overwrite.',
      ],
    },
    {
      name: 'Partitioning',
      points: [
        'Use consistent hashing with virtual nodes to assign key ranges to storage nodes.',
        'This reduces data movement when nodes join or leave and helps balance load.',
      ],
      diagram: `Client
  │ get(key) / put(key,value)
  ▼
Coordinator / Router
  │ hash(key) finds owners
  ▼
Storage Nodes on Hash Ring
  ├─ Node A owns partitions
  ├─ Node B owns partitions
  └─ Node C owns partitions`,
    },
    {
      name: 'Replication',
      points: [
        'Replicate each partition to multiple nodes for availability and durability.',
        'A leader-based design is easier to reason about.',
        'A leaderless/quorum design can improve availability but needs conflict resolution.',
      ],
    },
    {
      name: 'Consistency tradeoff',
      points: [
        'For low-latency high availability, allow tunable consistency using R/W/N quorums.',
        'For stronger consistency, require leader writes or majority acknowledgement, accepting higher latency and lower availability during failures.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'If a node fails, route to replicas.',
        'Use hinted handoff or repair mechanisms for missed writes.',
        'Use background anti-entropy/repair to make replicas converge.',
        'Track per-partition health and rebalance carefully.',
      ],
    },
    {
      name: 'Bottlenecks',
      points: [
        'Hot keys, uneven partitions, large values, network fanout to replicas, and rebalancing traffic.',
        'Fix hot keys with caching, salting, replication, or special handling.',
      ],
    },
    {
      name: 'Tradeoffs',
      points: [
        'Consistent hashing reduces reshuffling but adds routing complexity.',
        'Quorum improves fault tolerance but increases latency.',
        'Strong consistency simplifies correctness but can reduce availability during partitions.',
      ],
    },
  ],
  summary:
    'I would design a distributed key-value store using consistent hashing for partitioning, replication for availability, optional quorum reads/writes for tunable consistency, and repair/rebalancing mechanisms for node failures. I would call out hot keys and consistency as the main tradeoffs.',
};

export const practice = {
  prompt: 'Design a distributed key-value store like DynamoDB at a simplified interview level.',
  stages: [
    {
      q: 'What should you clarify first?',
      sample:
        'Clarify value size, read/write QPS, latency target, consistency requirement, durability, single vs multi-region, and whether range queries are needed.',
      keywords: ['value size', 'QPS', 'latency', 'consistency', 'multi-region'],
    },
    {
      q: 'How would you split keys across machines?',
      sample:
        'Use hash partitioning, ideally consistent hashing with virtual nodes, so keys are distributed and node changes move only a subset of keys.',
      keywords: ['hash partitioning', 'consistent hashing', 'virtual nodes', 'keys'],
    },
    {
      q: 'How would you keep data available if a node fails?',
      sample: 'Replicate partitions across multiple nodes. Route reads/writes to healthy replicas and repair missed updates later.',
      keywords: ['replication', 'replicas', 'repair', 'failover'],
    },
    {
      q: 'What tradeoff would you discuss?',
      sample:
        'Strong consistency simplifies correctness but increases latency and may reduce availability. Tunable quorum gives flexibility but requires conflict/repair handling.',
      keywords: ['strong consistency', 'latency', 'availability', 'quorum', 'conflict'],
    },
  ],
  summary:
    'Clarify value size, read/write QPS, latency target, consistency requirement, durability, single vs multi-region, and whether range queries are needed. Use hash partitioning, ideally consistent hashing with virtual nodes, so keys are distributed and node changes move only a subset of keys. Replicate partitions across multiple nodes. Route reads/writes to healthy replicas and repair missed updates later. Strong consistency simplifies correctness but increases latency and may reduce availability. Tunable quorum gives flexibility but requires conflict/repair handling.',
};
