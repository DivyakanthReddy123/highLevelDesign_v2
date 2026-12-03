/** Module 09 — Distributed Systems Core. Migrated from v1; pending v2 rewrite. */
export default {
  id: 'distributed-systems',
  title: 'Distributed Systems Core',
  summary: 'Partial failure, clocks, consensus and coordination: what makes distributed systems hard.',
  cards: [
    {
      id: 'leader-election',
      title: 'Leader Election',
      difficulty: 'hard',
      meaning: 'Leader election chooses one node to coordinate work for a partition, cluster, or task group at a time.',
      why: 'Some jobs need a single coordinator: assigning partitions, running scheduled jobs, managing failover, or deciding primary ownership. Without careful election, split-brain can corrupt data.',
      when: 'Use it when exactly one active coordinator is needed, such as a database primary, scheduler leader, or shard owner.',
      example:
        'Only one scheduler instance should enqueue daily billing jobs. If it dies, another instance becomes leader and continues scheduling.',
      types: ['Consensus-backed election', 'Lease-based leader', 'Primary-replica failover', 'Coordinator service'],
      tradeoffs:
        'Leader election adds coordination dependency and failure modes. Leases require clock/timeout care. Consensus is safer but more complex.',
      phrase:
        'I would use a coordination service or consensus-backed lease for leader election and design for safe failover, fencing tokens, and idempotent work.',
      hook: 'One captain per ship.',
      tldr: 'Pick one boss, replace it safely.',
      details: [],
      quiz: {
        q: 'What failure does leader election need to avoid?',
        choices: ['Split-brain with two leaders', 'Cache hits', 'CDN fallback', 'A single SQL index'],
        answer: 0,
        why: 'Two leaders may both make conflicting decisions, especially for writes or scheduling.',
      },
      refs: [{ text: 'DDIA Ch.9: Consistency and Consensus' }, { text: 'DDIA Ch.8: Distributed Systems' }],
    },
    {
      id: 'distributed-locking',
      title: 'Distributed Locking and Fencing Tokens',
      difficulty: 'hard',
      meaning:
        'A distributed lock coordinates access to a shared resource across machines. A fencing token is a monotonically increasing value that lets downstream systems reject stale lock holders.',
      why: 'Locks can expire while the old worker is paused. Without fencing, an old worker can resume and overwrite newer work.',
      when: 'Use distributed locks carefully for rare coordination tasks, not as a default solution for high-throughput request paths.',
      example:
        'Worker A gets lock token 10 and pauses. Worker B gets token 11 and writes. Worker A resumes later, but storage rejects token 10 because it is stale.',
      types: ['Lease lock', 'Consensus lock', 'Fencing token', 'Idempotency key', 'Compare-and-set'],
      tradeoffs:
        'Distributed locks are easy to misuse. Prefer database constraints, idempotency, partition ownership, or queues when possible.',
      phrase: 'If I use a distributed lock, I would pair it with fencing tokens so stale lock holders cannot corrupt newer state.',
      hook: 'Token proves freshness.',
      tldr: 'A lock alone is not enough; reject stale owners.',
      details: [],
      quiz: {
        q: 'Why are fencing tokens useful?',
        choices: [
          'They let storage reject stale lock holders',
          'They compress images',
          'They route DNS traffic',
          'They increase cache TTL',
        ],
        answer: 0,
        why: 'A stale worker may still act after its lease expires. Fencing tokens prevent older holders from writing.',
      },
      refs: [{ text: 'DDIA Ch.8: Process pauses' }, { text: 'DDIA Ch.9: Consensus' }],
    },
  ],
};
