/** Module 02 — Estimation & Numbers. Sizing traffic, storage and bandwidth, and the size, latency and availability numbers behind design choices. */
export default {
  id: 'estimation',
  title: 'Estimation & Numbers',
  summary:
    'Turn users into QPS, storage and bandwidth in two minutes, using the latency, size and availability numbers that drive design choices.',
  cards: [
    {
      id: 'back-of-envelope',
      title: 'Back-of-the-envelope estimation',
      difficulty: 'medium',
      meaning:
        'A quick calculation that turns usage assumptions into load numbers: average and peak requests per second, storage over the retention period, bandwidth and cache memory, each rounded to one or two significant figures.',
      why: 'The numbers decide the architecture: one database, or caching, replicas, sharding, object storage and a CDN. They also expose the dominant cost early (fan-out writes, media storage, video egress), so the deep dive lands on the part that matters.',
      when: 'Right after scoping, before the high-level design, and again whenever a choice depends on volume: shard, cache-node or worker counts.',
      example:
        'Xu Vol. 1’s Twitter exercise (illustrative, not Twitter’s real numbers): 300 M MAU with 50% active daily gives 150 M DAU; 2 tweets each per day is 150 M × 2 ÷ 86,400 s ≈ 3,500 tweets/s, about 7,000 at a 2× peak. If 10% of tweets carry 1 MB of media, that is 150 M × 2 × 10% × 1 MB = 30 TB/day, about 55 PB over 5 years.',
      types: [
        'Traffic: average and peak QPS',
        'Storage: per day and over the retention period',
        'Bandwidth: ingress and egress',
        'Cache memory: the hot working set',
        'Fleet size: peak QPS ÷ per-server throughput',
      ],
      tradeoffs:
        'It costs a few interview minutes and assumptions you must defend. Precision past two significant figures buys nothing, while a dropped unit or factor (peak, replication, retention) is off by 10× or more.',
      phrase:
        'I’ll size it quickly: 100 M DAU at 10 reads a day is about 12 K QPS average, 35 K at peak, so reads need a cache in front of the database.',
      hook: 'Numbers pick the components.',
      tldr: 'DAU → requests/day → QPS → peak, then storage, bandwidth and cache, rounded and labeled.',
      details: [
        'Rates: divide daily counts by 86,400 s, or by 10^5 as Xu Vol. 2 does (about 14% low). Anchors: 1 M/day ≈ 12/s, 1 billion/day ≈ 12 K/s; Acing’s 1 billion users × 10 searches is 10 billion requests a day, ~420 M an hour.',
        'Size for peak: traffic bunches into waking hours and events, so multiply by 2–3. Xu assumes 2×; DDIA’s real 2012 Twitter numbers were 4.6 K tweets/s average and over 12 K peak, about 2.6×. Add headroom for a lost server.',
        'Storage = items/day × size × retention × replicas. Apply retention once: 100 M records/day for 10 years is 365 billion records, about 36.5 TB at 100 bytes; counting the 10 years twice is a tenfold error. Media dominates, so Xu sizes only the 1 MB attachments.',
        'Bandwidth = QPS × payload, in and out separately: Xu’s 30 TB/day of uploads is ~350 MB/s (≈ 2.8 Gbps), and egress is usually far larger. Shape matters too: DDIA’s 100 K requests/s of 1 KB and 3 requests/min of 2 GB both move 100 MB/s yet need different designs.',
        'Cache: assuming 80/20 (say so), hold about 20% of the data read per day, an upper bound since repeat reads share an entry. Xu’s tips: round hard (99,987 ÷ 9.1 → 100,000 ÷ 10), write assumptions down, label every unit.',
      ],
      quiz: {
        q: 'A feed service has 50 M DAU, and each user opens the feed 20 times a day. What read rate should the read path be designed to handle?',
        choices: [
          'About 12 K reads/s: 1 billion daily reads spread evenly over 86,400 s',
          'About 1.2 K reads/s: the cache will absorb 90% of those 12 K/s',
          'About 25–35 K reads/s: the ~12 K/s average times a 2–3× peak',
          'About 280 K reads/s: 1 billion daily reads divided by 3,600 s',
        ],
        answer: 2,
        why: '50 M × 20 = 1 billion reads/day ≈ 12 K/s average, and peaks run 2–3× that, so plan for about 25–35 K/s. The average fails every evening peak, subtracting cache hits sizes the database rather than the read path, and dividing by 3,600 forgets the 24 hours in a day.',
      },
      refs: [
        { src: 'xu1', ch: 2, sec: 'Example: Estimate Twitter QPS and storage requirements' },
        { src: 'xu1', ch: 2, sec: 'Tips' },
        { src: 'ddia', ch: 1, sec: 'Describing Load' },
        { src: 'acing', ch: 2, sec: '2.1' },
      ],
    },
    {
      id: 'powers-of-two',
      title: 'Data sizes and powers of two',
      difficulty: 'easy',
      meaning:
        'The unit ladder behind every estimate: 2^10 ≈ 10^3 bytes (KB), 2^20 ≈ 10^6 (MB), 2^30 ≈ 10^9 (GB), 2^40 ≈ 10^12 (TB) and 2^50 ≈ 10^15 (PB), plus the seconds in a day and a year and the rough size of common objects.',
      why: 'Most estimation mistakes are unit mistakes: mixing up MB and GB, or per day and per second, is off by 1,000× or more and picks the wrong storage tier or fleet size. With the ladder memorized, sizing is adding exponents: 10^9 × 10^3 bytes = 1 TB.',
      when: 'Every storage, memory and bandwidth estimate, and whenever a count per day has to become a rate per second.',
      example:
        'Chat history: 1 billion messages a day at about 100 bytes each is 10^9 × 10^2 = 10^11 bytes = 100 GB/day, about 36.5 TB a year before replication. The write rate is 10^9 ÷ 86,400 s ≈ 12 K messages/s on average.',
      types: [
        '2^10 ≈ 1 thousand bytes: kilobyte (KB)',
        '2^20 ≈ 1 million: megabyte (MB)',
        '2^30 ≈ 1 billion: gigabyte (GB)',
        '2^40 ≈ 1 trillion: terabyte (TB)',
        '2^50 ≈ 1 quadrillion: petabyte (PB)',
        'Time: 86,400 s a day (≈ 10^5), about 31.5 M s a year',
      ],
      tradeoffs:
        'Treating 2^10 as 1,000 costs precision that grows per step: 2.4% at KB, about 10% at TB, 13% at PB, which is why a “1 TB” drive shows about 931 GiB. Fine for estimates; use exact binary units (GiB) for quotas and billing.',
      phrase:
        'I’ll assume 1 KB per record and 100 M new records a day: 100 GB a day, about 36 TB a year, roughly 110 TB with three replicas.',
      hook: 'Three zeros per rung.',
      tldr: 'KB to PB in steps of 10^3; a day is about 10^5 seconds; size the object, then multiply.',
      details: [
        'Multiply by adding exponents: 1 M × 1 KB = 1 GB; 1 billion × 1 KB = 1 TB; 1 M × 1 MB = 1 TB. Keep numbers as a coefficient and a power of ten (3.5 × 10^3) and the arithmetic stays in your head.',
        'Time: 86,400 s a day, which Xu Vol. 2 rounds to 10^5; about 2.6 M s in a 30-day month and 31.5 M s in a year. Rates: 1 M/day ≈ 12/s, 100 M/day ≈ 1,200/s, 1 billion/day ≈ 12 K/s.',
        'Exact sizes: ASCII character 1 byte, UTF-8 character 1–4; 64-bit ID or timestamp 8 bytes; UUID 16 bytes binary, 36 characters as text; IPv4 address 4 bytes, IPv6 16. Don’t confuse 64-bit (8 bytes) with 64 bytes.',
        'Rough sizes, stated as assumptions (Xu’s figures): URL ~100 bytes, tweet text 140 bytes, search query 20 bytes, web page or uploaded file ~500 KB, photo ~1 MB, video ~300 MB. Media dwarfs text, so size it separately.',
        'Add hidden factors: replicas (HDFS defaults to three, Acing notes), index and metadata overhead, and compression in the other direction. Xu’s 55 PB of 5-year media is ~165 PB as three copies, hence erasure coding and cold tiers.',
      ],
      quiz: {
        q: 'A metrics pipeline ingests 1 M data points per second at 16 bytes each and keeps 30 days of raw data. Roughly how much storage is that before replication?',
        choices: [
          'About 40 TB: 16 MB/s is about 1.4 TB a day, times 30 days',
          'About 40 GB: 16 MB/s is about 1.4 GB a day, times 30 days',
          'About 40 PB: 16 MB/s is about 1.4 PB a day, times 30 days',
          'About 480 MB: 1 M points × 16 bytes, kept for 30 days',
        ],
        answer: 0,
        why: '1 M points/s × 16 bytes = 16 MB/s; × 86,400 s ≈ 1.4 × 10^12 bytes = 1.4 TB a day; × 30 days ≈ 41 TB. The GB and PB answers slip a factor of 1,000 when multiplying about 10^7 bytes/s by about 10^5 s/day, and 480 MB treats a per-second rate as a one-off total.',
      },
      refs: [
        { src: 'xu1', ch: 2, sec: 'Power of two' },
        { src: 'xu2', ch: 1, sec: 'Back-of-the-envelope estimation' },
      ],
    },
    {
      id: 'latency-numbers',
      title: 'Latency numbers to know',
      difficulty: 'medium',
      meaning:
        'Order-of-magnitude costs of basic operations from Jeff Dean’s list in Xu Vol. 1: a main-memory reference about 100 ns, a round trip within a data center 500 µs, a disk seek 10 ms, California to the Netherlands and back 150 ms.',
      why: 'They show which hop dominates before anything is measured: one cross-continent round trip costs as much as 300 inside a data center, and one disk seek as much as 100,000 memory references. Keep hot data in memory and chatty work in one region.',
      when: 'Whenever you choose where data lives (memory, SSD, disk, another region) or add a hop to the critical path.',
      example:
        'A product page makes 20 lookups. Against a cache in the same data center, each costs about one 500 µs round trip, so 20 sequential calls take about 10 ms and one batched multi-get about 0.5 ms. Against a database on another continent, the same 20 sequential calls take 20 × 150 ms = 3 s.',
      types: [
        'Memory: 100 ns per reference; 1 MB sequential read in 250 µs',
        'SSD (Xu’s 2020 figure): 16 µs random read; 1 MB sequential in 49 µs',
        'Spinning disk: 10 ms per seek; 1 MB sequential read in 30 ms',
        'Network inside one data center: 500 µs round trip',
        'Network across continents: 150 ms round trip',
        'Compression: 1 KB with Zippy in 10 µs',
      ],
      tradeoffs:
        'Moving data closer has a price: memory is the fastest tier but the costliest per GB and lost on restart; compression spends CPU to save bytes; a replica per region makes 150 ms reads local but adds replication lag.',
      phrase:
        'A same-region cache hit is about half a millisecond and a cross-continent round trip about 150 ms, so I’ll keep reads local and make cross-region replication asynchronous.',
      hook: 'Stay in memory, stay in region.',
      tldr: 'Memory 100 ns, same-data-center round trip 0.5 ms, disk seek 10 ms, cross-continent 150 ms.',
      details: [
        'Cache hit vs database read: a Redis hit is one same-data-center round trip (~500 µs) plus ~100 ns memory reads; a query that misses the database’s buffer pool pays a disk access, 10 ms per seek on spinning disk.',
        'Synchronous cross-region replication makes each acknowledged write wait at least one ~150 ms round trip, so three dependent writes cost ~0.5 s. DDIA: with a single leader, every remote write crosses the internet.',
        'Sequential beats random: 1 MB read sequentially from disk takes 30 ms, the cost of three seeks; the same 1 MB as random 4 KB reads needs 256 seeks, ~2.5 s. Append-only logs, LSM-trees and batching exploit this.',
        'Compress before sending: Zippy (now Snappy) compresses 1 KB in 10 µs, while sending 2 KB over 1 Gbps takes 20 µs and a cross-continent round trip 150 ms, so trading CPU for bytes pays on WAN links.',
        'The table is from 2010. Xu’s 2020 figure shows a 1 MB memory read in 3 µs and a disk seek in 2 ms, but the data-center round trip is still 500 µs and California–Netherlands still 150 ms, bounded by light in fiber.',
      ],
      quiz: {
        q: 'European users hit an app whose only database is in California, and each page makes 4 sequential database calls. Which change cuts page latency the most?',
        choices: [
          'Move the database from spinning disks to SSDs',
          'Compress query results before they are returned',
          'Add more application servers in California',
          'Serve reads from a replica or cache in Europe',
        ],
        answer: 3,
        why: 'Four sequential transatlantic calls cost about 4 × 150 ms = 600 ms in round trips; a European replica or cache makes each ~0.5 ms. SSDs only shave the ~10 ms disk part, compression saves bytes but not round trips, and more California servers leave the distance unchanged.',
      },
      refs: [
        { src: 'xu1', ch: 2, sec: 'Latency numbers every programmer should know' },
        { src: 'ddia', ch: 5, sec: 'Use Cases for Multi-Leader Replication' },
      ],
    },
    {
      id: 'availability-nines',
      title: 'Availability nines and downtime budgets',
      difficulty: 'medium',
      meaning:
        'Availability is the share of time a system accepts requests and returns the desired response, quoted in nines: 99.9% (three nines) allows about 8.77 hours of downtime a year, and each extra nine cuts that tenfold.',
      why: 'A nines target turns “highly available” into a budget to design against: four nines leave 52.6 minutes a year, which one slow manual recovery can exhaust, so every tier needs redundancy and automatic failover.',
      when: 'When setting non-functional requirements, adding a dependency to the request path, or deciding how many replicas or zones a tier needs.',
      example:
        'A request crosses a load balancer, an app tier and a database, each 99.9%: in series 0.999^3 ≈ 99.7%, about 26 hours of downtime a year instead of 8.77. Two independent app servers lift that tier to 1 − 0.001^2 = 99.9999%, but the chain only reaches ≈ 99.8%, capped by the single balancer and database.',
      types: [
        '99% (two nines): 3.65 days a year, 14.4 min a day',
        '99.9% (three nines): 8.77 hours a year, 1.44 min a day',
        '99.99% (four nines): 52.6 min a year, 8.64 s a day',
        '99.999% (five nines): 5.26 min a year, 864 ms a day',
        'In series: multiply the availabilities',
        'In parallel: 1 − (1 − a)^n, if failures are independent',
      ],
      tradeoffs:
        'Each extra nine shrinks the budget tenfold and is paid for with capacity across zones or regions, automated failover, slower rollouts and on-call staff. Acing suggests trading consistency or latency for availability where work can be acknowledged now and done later.',
      phrase:
        'Four nines leave under an hour of downtime a year, so I’d put redundancy and automatic failover in every tier on the request path and keep the dependency chain short.',
      hook: 'Series multiplies, parallel protects.',
      tldr: 'Know the downtime per nine; multiply in series; add independent redundancy in parallel.',
      details: [
        'Per month and week (Acing table 3.1): 99.9% allows 43.8 and 10.1 min; 99.99% allows 4.38 and 1.01 min; 99.999% allows 26.3 and 6.05 s. Xu’s table goes on to 99.9999%: 31.56 s a year.',
        'Hard dependencies multiply: two 99.9% services on the request path give 0.999 × 0.999 ≈ 99.8%, ten give about 99.0%. Take dependencies off the request path, make them optional, or degrade gracefully.',
        'In parallel, n independent replicas all fail with probability (1 − a)^n: two 99% replicas give 99.99%. But systematic faults (DDIA: a bad input crashing every instance, the 2012 leap-second bug) hit all replicas at once, so spread them across zones and stagger deploys.',
        'Xu notes that Amazon, Google and Microsoft set cloud SLAs at 99.9% or above. An SLA is a contract, often with refunds (DDIA): never promise more than your dependencies’ SLAs multiply to, and set a stricter internal target.',
        'Availability ≈ MTBF ÷ (MTBF + MTTR), from the incident metrics Acing mentions: halving recovery time halves downtime as surely as halving failures, so fast detection, rollback and automatic failover pay off.',
      ],
      quiz: {
        q: 'Checkout calls the payment, inventory and user services, each 99.9% available, and fails if any call fails. Which change raises checkout’s availability?',
        choices: [
          'Call the three services in parallel instead of one after another',
          'Add a second independent instance behind each of the three services',
          'Put all three services behind one shared load balancer',
          'Move all three services into the same data center as checkout',
        ],
        answer: 1,
        why: 'All three are hard dependencies, so availabilities multiply: 0.999^3 ≈ 99.7%, in sequence or in parallel. A second independent instance lifts each to 99.9999% and the chain to about 99.9997%. One shared load balancer adds a part in series; colocating cuts latency, not failures.',
      },
      refs: [
        { src: 'xu1', ch: 2, sec: 'Availability numbers' },
        { src: 'acing', ch: 3, sec: '3.2' },
        { src: 'ddia', ch: 1, sec: 'Software Errors' },
      ],
    },
    {
      id: 'latency-throughput',
      title: 'Latency, throughput and percentiles',
      difficulty: 'medium',
      meaning:
        'Response time is what the client waits (service time plus network and queueing delays); latency, strictly, is the part spent waiting to be handled; throughput is work done per second. Report response time as percentiles.',
      why: 'Averages hide the requests users complain about, and the tail sets how slow a fan-out page feels. DDIA notes Amazon targets p999 for internal services because the slowest requests often belong to its most valuable, data-heavy customers.',
      when: 'When setting latency targets, sizing thread or connection pools, adding fan-out, or choosing between batching and answering at once.',
      example:
        'A search page queries 100 shards in parallel and waits for all. If each shard exceeds its p99 on 1% of calls, 1 − 0.99^100 ≈ 63% of pages are slow, so the page’s median is worse than a shard’s p99. Fewer shards per query, a backup request when a shard lags, or partial results after a timeout fix it.',
      types: [
        'Response time (what the client sees)',
        'Latency (time spent waiting to be served)',
        'Throughput (requests or bytes per second)',
        'Percentiles: p50, p95, p99, p999',
        'Tail latency amplification (fan-out)',
        'Queueing delay and head-of-line blocking',
      ],
      tradeoffs:
        'Near capacity, throughput and latency pull apart: batching, deeper queues and higher utilization raise throughput but lengthen waits. The extreme tail is costly to cut; Amazon judged the 99.99th percentile not worth it.',
      phrase:
        'I’d set targets on percentiles, say p99 under 300 ms for the feed, and keep per-request fan-out small, because one slow backend call makes the whole request slow.',
      hook: 'Users live in the tail.',
      tldr: 'Percentiles, not averages; fan-out amplifies the tail; in flight = throughput × latency.',
      details: [
        'Say which time you mean: DDIA separates response time (what the client sees) from latency (waiting to be served); Acing uses latency strictly for packet travel and loosely for the whole request. “p99 response time at the client” is unambiguous.',
        'Percentiles: p50 is the median, p99 the time 99% of requests beat. DDIA’s sample SLA: median under 200 ms and p99 under 1 s, 99.9% of the time. Never average percentiles across hosts; merge histograms (HdrHistogram, t-digest).',
        'Tail amplification: a request fanning out to n backends waits for the slowest, so if each call is slow 1% of the time, 1 − 0.99^n of requests are slow: about 10% at n = 10, 63% at n = 100.',
        'Queueing drives the tail: a server runs a few requests at once, so slow ones hold up quick ones behind them (head-of-line blocking). Measure at the client, and load-test open-loop at a fixed rate, or queues stay artificially short.',
        'Little’s law (standard queueing theory, not from the books): in flight = throughput × latency. 2,000 QPS × 250 ms = 500 requests in flight, so at least 500 workers (5 servers × 100 threads). At 500 ms, 1,000 are needed and pools exhaust.',
      ],
      quiz: {
        q: 'A service runs 1,000 QPS at 200 ms average latency on 250 worker threads. A dependency slows and average latency rises to 400 ms. What happens?',
        choices: [
          'Nothing changes, since each request’s CPU work is the same as before',
          'Latency doubles, but the service keeps completing 1,000 QPS',
          'Throughput halves to 500 QPS, and the rest of the requests are dropped',
          'The pool saturates, since about 400 requests must now be in flight',
        ],
        answer: 3,
        why: 'Little’s law: 1,000/s × 0.4 s = 400 requests must be in flight but only 250 threads exist, so throughput caps at 250 ÷ 0.4 s = 625 QPS and a queue builds. CPU per request is unchanged, yet threads are held while waiting; nothing drops unless queues are bounded.',
      },
      refs: [
        { src: 'ddia', ch: 1, sec: 'Describing Performance' },
        { src: 'acing', ch: 3, sec: '3.4' },
      ],
    },
  ],
};
