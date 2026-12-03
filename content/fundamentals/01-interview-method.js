/** Module 01 — Interview Method. How to run a design interview before any component is chosen. */
export default {
  id: 'interview-method',
  title: 'Interview Method',
  summary: 'Run a 45-minute design interview: scope with numbers, sketch end to end, go deep where it is hard, critique your own design.',
  cards: [
    {
      id: 'interview-framework',
      title: 'The four-step interview framework',
      difficulty: 'easy',
      meaning:
        'A time-boxed structure for a 45–60 minute design interview: clarify scope, propose a high-level design and get buy-in, deep-dive the hardest components, then wrap up with bottlenecks and next steps.',
      why: 'Interviewers grade the process (clarifying, reasoning about tradeoffs, collaborating) more than the final diagram. Without a structure, candidates either spend half the time on requirements or sink into one component and never reach the parts that carry senior-level signal.',
      when: 'Every design question. Say the plan out loud in the first minute so the interviewer can redirect you early.',
      example:
        'Design a news feed in 45 minutes: 5 min scope (post and read feed, 10 M DAU, reverse-chronological, media allowed), 12 min high-level (publish flow, read flow, fan-out service, feed cache), 22 min deep dive (fan-out on write vs read, celebrity accounts, cache sizing), 5 min wrap-up (bottlenecks, monitoring, 10× growth).',
      types: [
        'Step 1 — scope and requirements (3–10 min)',
        'Step 2 — high-level design and buy-in (10–15 min)',
        'Step 3 — deep dive (10–25 min)',
        'Step 4 — wrap-up (3–5 min)',
      ],
      tradeoffs:
        'A rigid script ignores the interviewer’s cues; no script at all runs out the clock before the deep dive. Treat the time budget as a default that the interviewer can override.',
      phrase:
        'I’ll spend a few minutes on requirements and scale, sketch the end-to-end design, then go deep on the two hardest parts. Tell me if you’d rather focus somewhere else.',
      hook: 'Scope, sketch, dig, debrief.',
      tldr: 'Clarify, sketch, deep-dive, wrap up, with a clock on each step.',
      details: [
        'Xu’s rough budget for a 45-minute session is 3–10 min of scoping, 10–15 min of high-level design, 10–25 min of deep dive and 3–5 min of wrap-up. Protect the deep dive: it is where seniority shows.',
        'Close step 2 with buy-in: summarize the sketch and ask which components the interviewer wants to explore. A wrong turn caught at minute 15 is cheap; at minute 35 it is fatal.',
        'Think out loud. Acing points out that anything you do not mention, the interviewer has to assume you do not know.',
        'Common red flags: designing before clarifying, over-engineering (sharding or Kafka with no load to justify them), ignoring hints, and detailing one box before the whole flow exists.',
        'Adapt the order to the question. Infrastructure prompts (rate limiter, key-value store) pull the API and core algorithm forward; consumer-product prompts spend longer on scope and user flows.',
      ],
      quiz: {
        q: 'Twelve minutes into a 45-minute interview you have agreed requirements and drawn a rough end-to-end diagram. What is the best next move?',
        choices: [
          'Write out the full schema for every table before moving on',
          'Recap the flow and agree with the interviewer which parts to go deep on',
          'Ask another round of clarifying questions to be sure nothing was missed',
          'Add sharding, a message bus and multi-region replication to show breadth',
        ],
        answer: 1,
        why: 'Step 2 ends with buy-in, and the interviewer should help choose the deep-dive topics. Writing every table first spends deep-dive time on low-signal detail, another round of questions eats the time the deep dive needs, and components added without load to justify them read as over-engineering.',
      },
      refs: [
        { src: 'xu1', ch: 3, sec: 'A 4-step process for effective system design interview' },
        { src: 'xu1', ch: 3, sec: 'Time allocation on each step' },
        { src: 'acing', ch: 2 },
      ],
    },
    {
      id: 'requirements',
      title: 'Clarify requirements and scope',
      difficulty: 'easy',
      meaning:
        'Turn a vague prompt into a bounded problem: the features in scope (functional requirements), the qualities they need with numbers (non-functional requirements), and what is explicitly out of scope.',
      why: 'Every later choice follows from scope: “1 M users reading” and “500 M users writing in real time” are different systems. Answering before clarifying is the first red flag in Xu’s framework.',
      when: 'The first 3–10 minutes of every question, and again whenever the interviewer adds a constraint mid-way.',
      example:
        '“Design YouTube”: in scope are upload, transcoding and adaptive-bitrate playback; out of scope are comments, recommendations, ads and live streaming. Numbers: 5 M DAU, 5 videos watched per user per day, 10% of users upload one 300 MB video per day, web and mobile, global audience.',
      types: [
        'Functional requirements (user stories, API-level operations)',
        'Non-functional requirements (scale, latency, availability, consistency)',
        'Constraints (existing stack, regions, budget, compliance)',
        'Out of scope, stated explicitly',
      ],
      tradeoffs:
        'Too narrow a scope gives a shallow design; too broad leaves no time to go deep. Acing caps functional scoping at about 10 minutes, already 20% of the interview.',
      phrase:
        'Before designing, I’d like to pin down the core use cases, the scale, and the latency and consistency we need, and agree on what is out of scope for today.',
      hook: 'Every requirement gets a number.',
      tldr: 'Know what you are building, for whom and at what scale before drawing a box.',
      details: [
        'Brainstorm the whole feature list quickly, then prune it with the interviewer. Acing warns that discussing requirements one at a time tends to miss some.',
        'Attach a number to every requirement: how many users, items, requests, how fast, how fresh. “Low latency” is not a requirement; “p99 under 200 ms for feed reads” is.',
        'Identify user roles and clients: consumers vs internal or programmatic callers, mobile vs web, viewers vs creators. Roles often need different APIs and service levels.',
        'If the interviewer says “you decide”, state the assumption and write it down; your estimates will reuse it.',
        'Ask what already exists (auth, payments, CDN, a metadata store). Reusing a service is a legitimate design decision and saves time for the interesting parts.',
      ],
      quiz: {
        q: 'Which clarifying question yields the most design-relevant information early in “Design a chat app”?',
        choices: [
          'Which language and framework should the servers use?',
          'Should messages live in Cassandra or in MongoDB?',
          'Is it 1:1 only or also groups, and how large can a group get?',
          'Should the backend be built as microservices or as a monolith?',
        ],
        answer: 2,
        why: 'Group size changes fan-out, storage layout and delivery: a 500-member group is a different problem from 1:1. Choosing a database or a service architecture before knowing the requirements is solution-first thinking, and the server language rarely changes a high-level design.',
      },
      refs: [
        { src: 'xu1', ch: 3, sec: 'Step 1 - Understand the problem and establish design scope' },
        { src: 'acing', ch: 2, sec: '2.1' },
      ],
    },
    {
      id: 'non-functional-requirements',
      title: 'Non-functional requirements checklist',
      difficulty: 'medium',
      meaning:
        'The qualities a system must have beyond its features (scalability, availability, latency, consistency, durability, fault tolerance, accuracy, security, privacy, cost and maintainability), each stated as a target.',
      why: 'Non-functional requirements choose the architecture: 99.99% availability forces redundancy across zones, strongly consistent balances rule out last-write-wins replication, and a global p99 under 100 ms forces edge caching. Customers rarely state them, so you have to ask.',
      when: 'Right after functional scope, and again whenever a component choice hinges on one, such as picking a datastore.',
      example:
        'Payments: correctness and durability first (no double charge, zero data loss), p99 under 1 s for authorization, a full audit trail, PCI scope kept small. News feed: availability first, seconds of staleness acceptable, p99 under 200 ms for reads.',
      types: [
        'Scalability and performance (QPS, p99 latency, throughput)',
        'Availability and fault tolerance (nines, RPO/RTO)',
        'Consistency and accuracy (strong vs eventual, exact vs approximate)',
        'Durability (how much data loss is tolerable)',
        'Security and privacy (authN/authZ, PII, compliance)',
        'Cost, complexity and maintainability',
      ],
      tradeoffs:
        'These goals conflict. Stronger consistency costs latency and availability during partitions, extra nines cost money and operational complexity, and exact counts cost far more than approximate ones. Pick the two or three that matter most and say what you are trading away.',
      phrase:
        'For this product I’d prioritize availability and fast reads and accept a few seconds of staleness in the feed, but require strong consistency and durability for anything touching money.',
      hook: 'Features say what; qualities say how well.',
      tldr: 'Get numbers for scale, latency, availability and consistency, then name the tradeoff.',
      details: [
        'Acing’s checklist: scalability, availability, fault tolerance, performance (latency and throughput), consistency, accuracy, complexity and maintainability, cost, security, privacy, and cloud-native operation.',
        'State latency as a percentile. DDIA shows that averages hide the slowest requests, which often belong to the most valuable users because they have the most data.',
        'Accuracy is a real lever: an approximate top-K or unique-visitor count (count-min sketch, HyperLogLog) can be orders of magnitude cheaper and is fine for a dashboard, though never for billing.',
        'One product can need different guarantees per path: the like counter can be eventually consistent while checkout is strongly consistent. Saying so explicitly is a senior signal.',
        'Privacy is not security: security keeps attackers out, privacy limits who, including your own services, can see personal data. One pattern is keeping PII in a single user service and passing only user IDs elsewhere.',
      ],
      quiz: {
        q: 'The interviewer says: “The leaderboard can be a few seconds stale, but a submitted score must never be lost.” Which requirements did you just receive?',
        choices: [
          'Eventual consistency for reads, durability for writes',
          'Strong consistency for reads, high availability for writes',
          'Low read latency plus linearizable score updates',
          'Exactly-once delivery plus serializable transactions',
        ],
        answer: 0,
        why: '“A few seconds stale” permits eventually consistent reads; “never lost” is a durability requirement on accepted writes. Strong consistency or linearizable updates are stricter than asked and would cost latency, and exactly-once delivery is a messaging property, not what was requested.',
      },
      refs: [
        { src: 'acing', ch: 3 },
        { src: 'acing', ch: 3, sec: '3.6' },
        { src: 'ddia', ch: 1, sec: 'Describing Performance' },
      ],
    },
    {
      id: 'read-write-paths',
      title: 'Read path vs write path',
      difficulty: 'easy',
      meaning:
        'Describe separately, hop by hop, what happens when data is written and when it is read: the services, stores, caches and queues each request touches, and which steps are on the user’s critical path.',
      why: 'Reads and writes usually differ in volume and bottleneck. Separating them shows where to cache, where to precompute and where correctness must be enforced; many designs make one path cheap by moving work onto the other.',
      when: 'Immediately after the first diagram, and again inside each deep dive.',
      example:
        'URL shortener: the write path (~1 K QPS) validates the URL, allocates a unique ID, Base62-encodes it and stores the mapping. The read path (~100 K QPS) checks the cache, falls back to the database and returns a redirect. A 100:1 ratio justifies caching and read replicas, not write sharding.',
      types: [
        'Synchronous write path',
        'Asynchronous side-effect path (events, indexing, notifications)',
        'Read path (cache → store → fallback)',
        'Failure and retry path',
      ],
      tradeoffs:
        'Doing work at write time (fan-out, denormalization, precomputed views) makes reads fast but writes heavier and more complex; doing it at read time keeps writes cheap and pushes latency onto every reader.',
      phrase:
        'Let me walk the write path first, what we store, where, and what happens asynchronously, then the read path, since reads outnumber writes about a hundred to one here.',
      hook: 'Tell the save story, then the fetch story.',
      tldr: 'Trace one write and one read end to end; the bottlenecks fall out.',
      details: [
        'State the read:write ratio early. It decides whether you optimize reads (cache, replicas, precomputation) or writes (append-only logs, batching, partitioning).',
        'For each path, name the hops (API → service → store → cache → events) and mark which ones the user waits for.',
        'Move slow work off the critical path with a queue: thumbnails, search indexing, notifications and analytics belong on the asynchronous path.',
        'DDIA’s Twitter example: 4.6 K tweets/s against 300 K home-timeline reads/s. Twitter moved from merging timelines at read time to fanning tweets out to follower caches at write time, keeping read-time merging only for celebrities.',
        'Include the failure path: what the user sees when an asynchronous step fails (a retry, a dead-letter queue, a “processing” state).',
      ],
      quiz: {
        q: 'A service handles 50 K reads/s and 500 writes/s on the same records, and reads tolerate one second of staleness. Which change helps most?',
        choices: [
          'Shard the primary database by record ID to spread the writes',
          'Buffer all writes in a queue and apply them asynchronously',
          'Raise the database isolation level to serializable',
          'Serve reads from a cache and read replicas in front of the primary',
        ],
        answer: 3,
        why: 'At 100 reads per write with staleness allowed, offload the reads: a cache plus replicas absorb most of the traffic. Sharding fixes write or storage limits that 500 writes/s does not hit, queuing writes adds lag without relieving reads, and stricter isolation only adds contention.',
      },
      refs: [
        { src: 'ddia', ch: 1, sec: 'Describing Load' },
        { src: 'xu1', ch: 3, sec: 'Step 2 - Propose high-level design and get buy-in' },
        { src: 'acing', ch: 2, sec: '2.3' },
      ],
    },
    {
      id: 'deep-dive-wrap-up',
      title: 'Deep dive and wrap-up',
      difficulty: 'medium',
      meaning:
        'The second half of the interview: choose the two or three hardest components, compare concrete options for each and commit to one with its cost; then close with bottlenecks, failure modes, operations and what changes at 10× scale.',
      why: 'Most high-level diagrams for a given problem look alike. The deep dive shows whether you understand mechanisms and tradeoffs, and the wrap-up shows you can find the weaknesses in your own design.',
      when: 'After buy-in on the high-level design (around minute 15–20 of 45), and in the last 3–5 minutes.',
      example:
        'URL shortener deep dive: hash-and-truncate vs Base62 of a unique ID (collisions, predictability, how IDs are generated), then 301 vs 302 redirects (cacheability vs analytics). Wrap-up: the ID generator is a single point of failure, so pre-allocate ID ranges per server; monitor redirect p99, cache hit ratio and 404 rate.',
      types: [
        'Bottleneck deep dive (hot keys, fan-out, write throughput)',
        'Algorithm deep dive (ID generation, geohash, rate-limit algorithm)',
        'Correctness deep dive (consistency, idempotency, concurrency)',
        'Wrap-up: bottlenecks, failures, operations, next scale step',
      ],
      tradeoffs:
        'Depth on one component costs breadth elsewhere. Spend it where this problem is uniquely hard, not on generic parts such as load-balancer internals.',
      phrase:
        'The two parts I’d go deep on are short-code generation and the redirect path, because they decide correctness and latency. For each I’ll compare options, pick one and call out its cost.',
      hook: 'Options, decision, cost.',
      tldr: 'Go deep where this problem is hard; finish by attacking your own design.',
      details: [
        'Pick topics unique to the problem: chat → delivery and presence; URL shortener → short-code generation; news feed → fan-out; maps → routing over tiles.',
        'Structure every deep dive the same way: the problem in one sentence, two or three options, a comparison on the requirements that matter, the decision, and the cost you accept.',
        'Never call the design perfect. Xu’s wrap-up menu: bottlenecks and improvements, a short recap, error cases (server failure, network loss), operations (metrics, logs, rollout), the next scale step (1 M → 10 M users), and refinements given more time.',
        'Avoid rabbit holes that do not show design skill, such as the math of a ranking model; say what inputs it needs and move on.',
        'A 30-second recap before the interviewer’s questions makes your decisions easy to remember and to write up.',
      ],
      quiz: {
        q: 'Which deep-dive topic is the best use of 15 minutes in “Design a chat system”?',
        choices: [
          'Round-robin versus least-connections load balancing',
          'REST versus GraphQL for the user-profile API',
          'Delivering to online and offline users, and tracking presence',
          'How TCP’s three-way handshake works under WebSocket',
        ],
        answer: 2,
        why: 'Getting messages to online and offline recipients, and knowing who is online, is what makes chat hard, so it is where interviewers probe. Load-balancer algorithms and TCP internals are generic, and the profile API style does not touch the core design.',
      },
      refs: [
        { src: 'xu1', ch: 3, sec: 'Step 3 - Design deep dive' },
        { src: 'xu1', ch: 3, sec: 'Step 4 - Wrap up' },
        { src: 'acing', ch: 2, sec: '2.7' },
      ],
    },
  ],
};
