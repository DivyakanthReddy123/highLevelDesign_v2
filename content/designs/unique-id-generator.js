/** Design a unique ID generator for a distributed system (Xu Vol. 1 ch. 7). */
export const guided = {
  id: 'unique-id-generator',
  title: 'Design a Unique ID Generator',
  category: 'infrastructure',
  difficulty: 'medium',
  tags: ['snowflake', 'UUID', 'clocks', 'coordination', '64-bit IDs'],
  concepts: [
    'requirements',
    'back-of-envelope',
    'unique-id-generation',
    'unreliable-clocks',
    'consensus',
    'leader-election',
    'fault-tolerance',
    'deep-dive-wrap-up',
    'powers-of-two',
  ],
  refs: [
    { src: 'xu1', ch: 7 },
    { src: 'ddia', ch: 8, sec: 'Unreliable Clocks' },
    { src: 'ddia', ch: 9, sec: 'Sequence Number Ordering' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'Generate unique IDs for records created on many servers across several data centers.',
        'Xu’s requirements: unique, numeric only, fits in 64 bits, ordered by creation time, at least 10,000 IDs per second.',
        'Clarify “ordered”: strictly increasing globally, or roughly time-ordered so that later records sort after earlier ones? Strict global order needs coordination on every ID.',
        'Clarify who sees the IDs: internal primary keys, or public URLs where guessability and leaked creation times matter.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Availability: ID generation sits on every write path, so it must never be the reason a write fails.',
        'Latency: microseconds, ideally with no network hop per ID.',
        'Uniqueness is absolute; time order can be approximate (k-sorted) across machines.',
        'Operability: adding servers or data centers must not require renumbering.',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Demand: 10 K IDs/s today; plan for 100× headroom (1 M/s) because IDs are cheap to over-provision and painful to change.',
        'Lifetime: 41 bits of milliseconds = 2^41 ms ≈ 2.2 × 10^12 ms ≈ 69 years from the chosen epoch.',
        'Per-worker throughput: 12 sequence bits = 4,096 IDs per millisecond ≈ 4 M/s per worker.',
        'Fleet size: 10 bits of worker identity (5 data-center + 5 machine bits) = 1,024 concurrent generators.',
        'Size: 8 bytes per ID versus 16 for a UUID, which halves primary-key and index size on billions of rows.',
      ],
    },
    {
      name: 'API',
      points: [
        'Library: nextId() inside each service process. No network hop and no shared runtime dependency, but every process needs a unique worker ID.',
        'Service: GET /v1/ids?count=100 returns a batch, amortizing the network round trip. Simpler to govern, but now a dependency on every write path.',
        'Prefer the library (or a sidecar) for latency and availability, with worker IDs leased from a coordination service.',
      ],
    },
    {
      name: 'Option: multi-master auto-increment',
      points: [
        'k databases each step their auto-increment by k with different offsets (server 1 issues 1, 3, 5…; server 2 issues 2, 4, 6…).',
        'Pros: numeric and simple, and throughput grows with the number of databases.',
        'Cons: IDs are not time-ordered across servers, adding or removing a server breaks the stepping scheme, and it does not stretch across data centers.',
      ],
    },
    {
      name: 'Option: UUID',
      points: [
        'A random (version 4) UUID carries 122 random bits; servers generate them independently, with collisions negligible in practice.',
        'Pros: no coordination at all, so it scales with the fleet.',
        'Cons for these requirements: 128 bits instead of 64, not numeric, not time-ordered, and random keys scatter inserts across a B-tree index.',
        'Time-ordered UUIDv7 (millisecond timestamp plus random bits) fixes index locality, but it is still 128 bits.',
      ],
    },
    {
      name: 'Option: ticket server',
      points: [
        'One database row with an auto-increment counter hands out IDs (Flickr’s approach); clients may fetch ranges to cut round trips.',
        'Pros: numeric, compact, strictly increasing, easy to build.',
        'Cons: a single point of failure and a network hop per ID or batch. Running two ticket servers (odd and even IDs) removes the single point but gives up strict ordering.',
      ],
    },
    {
      name: 'Option: Snowflake-style IDs',
      points: [
        'Split 64 bits into sections: 1 sign bit (0), 41-bit millisecond timestamp since a custom epoch, 5-bit data-center ID, 5-bit machine ID, 12-bit per-millisecond sequence.',
        'Each worker generates IDs locally: same timestamp → increment the sequence; new millisecond → reset it to 0.',
        'Meets every requirement: unique (worker bits differ), numeric, 64-bit, time-ordered, ~4 M/s per worker.',
        'Decision: Snowflake-style generation in-process, with worker IDs assigned centrally.',
      ],
      diagram: `┌───────┬─────────────────┬─────────────┬──────────┬───────────┐
│ sign  │ timestamp (ms)  │ data center │ worker   │ sequence  │
│ 1 bit │ 41 bits         │ 5 bits      │ 5 bits   │ 12 bits   │
├───────┼─────────────────┼─────────────┼──────────┼───────────┤
│ 63    │ 62–22           │ 21–17       │ 16–12    │ 11–0      │
└───────┴─────────────────┴─────────────┴──────────┴───────────┘`,
    },
    {
      name: 'Deep dive: assigning worker IDs',
      points: [
        'Two processes with the same worker ID will generate duplicate IDs, so assignment is the real correctness problem.',
        'Static configuration works for a fixed fleet but breaks with autoscaling and container rescheduling.',
        'Dynamic leasing: on startup a process claims a free worker ID in ZooKeeper or etcd as an ephemeral node, or takes a lease row in a database with compare-and-set, and renews it while running.',
        'If the lease is lost (for example after a long garbage-collection pause), the process must stop issuing IDs before another process can take that worker ID; size the lease timeout accordingly.',
      ],
    },
    {
      name: 'Deep dive: clocks',
      points: [
        'The timestamp comes from the wall clock, which NTP can step backwards; reusing a past millisecond with the same worker ID can repeat a sequence.',
        'Guard: remember the last timestamp used; if the clock reads earlier, wait until it catches up (small skew) or refuse to issue IDs and alert (large skew).',
        'Ordering is only k-sorted across machines: their clocks differ by milliseconds, so two IDs generated close together on different machines may sort out of real-time order.',
        'Use a custom epoch close to launch to push overflow out to ~69 years; plan the migration before then.',
      ],
    },
    {
      name: 'Deep dive: tuning the bit layout',
      points: [
        'Bits trade off between lifetime, fleet size and per-worker throughput, and must be fixed before the first ID is issued.',
        'Low-concurrency, long-lived systems can move bits from sequence to timestamp; a fleet of thousands of short-lived containers needs more worker bits.',
        'Running out of sequence within a millisecond means spinning until the next millisecond; at 10 K/s fleet-wide this never happens.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Generators run in-process, so there is no central service whose outage stops writes.',
        'Coordination service down: running workers keep their leased IDs and keep generating; only new processes cannot start until it returns (or fall back to a reserved static range).',
        'Clock jumps: workers stop generating rather than risk duplicates, so the error surfaces as failed writes on one host, not silent corruption.',
        'Defense in depth: keep a unique constraint on primary keys so a duplicate is rejected instead of overwriting data.',
      ],
    },
    {
      name: 'Security and observability',
      points: [
        'Snowflake IDs reveal creation time and roughly how many IDs a worker issues; use random IDs (UUIDv4) where IDs are public and guessing must be hard.',
        'Alert on NTP offset beyond a threshold, backward clock jumps, sequence-exhaustion waits and failed worker-ID lease renewals.',
        'Track the duplicate-key rejection rate at the database: it should be zero.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decision: 64-bit Snowflake-style IDs generated in-process, worker IDs leased from a coordination service, and guards against clocks moving backwards.',
        'Tradeoffs accepted: order is approximate across machines, IDs leak creation time, and the layout is hard to change later.',
        'Alternatives by requirement: UUIDv4 for unguessable public IDs, UUIDv7 for time-ordered 128-bit IDs, leased counter ranges for compact sequential IDs such as short URLs.',
      ],
    },
  ],
  summary:
    'IDs must be unique, numeric, 64-bit, time-ordered and generated at more than 10 K/s across data centers. Multi-master auto-increment does not order across servers or resize cleanly, UUIDs are 128-bit and unordered, and a ticket server is a single point of failure. Snowflake-style IDs pack a 41-bit millisecond timestamp (~69 years), 10 bits of data-center and worker identity (1,024 generators) and a 12-bit sequence (4,096 IDs per ms per worker) into 64 bits, generated locally with no network hop. The hard parts are leasing unique worker IDs (ZooKeeper or etcd) and refusing to issue IDs when the clock moves backwards. Order is only approximate across machines, and IDs reveal creation time.',
};

export const practice = {
  prompt:
    'Design a service that generates unique IDs for a distributed system: numeric, 64-bit, sortable by creation time, at least 10,000 per second across several data centers.',
  stages: [
    {
      q: 'What do you clarify before choosing an approach?',
      sample:
        'Whether IDs must be strictly increasing globally or only roughly time-ordered, whether they must be numeric and fit in 64 bits, the peak rate (10 K per second, with headroom), how many data centers and servers generate IDs, and whether IDs are public, since time-based IDs leak creation time.',
      keywords: [
        ['ordered', 'sortable', 'increasing'],
        ['64 bit', '64-bit'],
        ['numeric', 'number'],
        ['per second', 'rate', 'throughput'],
        ['data center', 'datacenter'],
      ],
    },
    {
      q: 'Compare multi-master auto-increment, UUIDs and a ticket server against these requirements.',
      sample:
        'Multi-master auto-increment steps by k per database, but IDs are not time-ordered across servers and adding a server breaks the scheme. UUIDs need no coordination but are 128-bit, non-numeric and not time-ordered. A ticket server gives compact increasing IDs but is a single point of failure and a network hop per ID or batch.',
      keywords: [
        ['auto increment', 'auto-increment', 'multi-master'],
        ['uuid', '128'],
        ['ticket server', 'ticket'],
        ['single point of failure', 'spof'],
        ['time-ordered', 'not ordered', 'ordered'],
      ],
    },
    {
      q: 'Describe the bit layout you would use and the capacity it gives you.',
      sample:
        'Snowflake: 1 sign bit, a 41-bit millisecond timestamp since a custom epoch (about 69 years), 5 data-center bits and 5 machine bits (1,024 generators), and a 12-bit sequence that resets each millisecond (4,096 IDs per millisecond per worker). IDs are generated locally without coordination.',
      keywords: [
        ['41', 'timestamp'],
        ['69 years', 'epoch'],
        ['sequence', '12 bit', '12-bit'],
        ['machine', 'worker', 'datacenter'],
        ['4096', '4,096', 'per millisecond'],
      ],
    },
    {
      q: 'How do worker IDs get assigned safely when servers autoscale?',
      sample:
        'Each process leases a free worker ID at startup from ZooKeeper or etcd as an ephemeral node, or via a compare-and-set lease row, and renews it while running. If it loses the lease, for example after a long pause, it stops issuing IDs before the timeout lets another process take the same worker ID, because two processes sharing one would create duplicates.',
      keywords: [
        ['lease', 'leasing'],
        ['zookeeper', 'etcd', 'coordination'],
        ['ephemeral', 'renew'],
        ['duplicate', 'same worker'],
      ],
    },
    {
      q: 'What goes wrong with clocks, and how do you protect uniqueness and ordering?',
      sample:
        'NTP can step the wall clock backwards, so a worker could reuse an old millisecond. Remember the last timestamp; if the clock is behind it, wait for small skew or stop issuing IDs and alert for large skew. Across machines, clocks differ slightly, so IDs are only roughly time-ordered, not strictly.',
      keywords: [
        ['ntp', 'clock'],
        ['backward', 'backwards'],
        ['last timestamp', 'wait', 'refuse', 'stop'],
        ['skew', 'roughly', 'approximate'],
      ],
    },
    {
      q: 'What fails in this design, and what would you monitor?',
      sample:
        'There is no central service, so generation survives most outages; if the coordination service is down, running workers continue and only new workers cannot start. A clock jump makes one host refuse writes rather than create duplicates, and a unique constraint on primary keys catches anything else. Monitor NTP offset, backward clock events, sequence exhaustion waits, lease renewal failures and duplicate-key errors.',
      keywords: [
        ['coordination', 'zookeeper', 'etcd'],
        ['unique constraint', 'duplicate'],
        ['ntp offset', 'clock'],
        ['lease', 'renewal'],
        ['monitor', 'alert'],
      ],
    },
  ],
  summary:
    'I would generate 64-bit Snowflake-style IDs inside each service: a 41-bit millisecond timestamp (69 years from a custom epoch), 10 bits of data-center and worker identity (1,024 workers) and a 12-bit sequence (4,096 IDs per ms per worker). That meets uniqueness, numeric, 64-bit, time order and 10 K/s without a network hop, unlike multi-master stepping (unordered), UUIDs (128-bit) or a ticket server (single point of failure). Worker IDs are leased from ZooKeeper or etcd, and generation stops if the clock moves backwards. Order is only approximate across machines, and IDs reveal creation time, so public IDs may need UUIDv4.',
};
