/** Module 03 — Scaling Foundations. From one server to many: stateless tiers, load balancing, DNS routing and service boundaries. */
export default {
  id: 'scaling-foundations',
  title: 'Scaling Foundations',
  summary: 'Grow from one server to many: stateless tiers behind load balancers, DNS routing across regions, and clean service boundaries.',
  cards: [
    {
      id: 'vertical-horizontal-scaling',
      title: 'Vertical vs horizontal scaling',
      difficulty: 'easy',
      meaning:
        'Vertical scaling (scaling up) moves a workload onto a more powerful machine with more CPU, RAM, disk or network; horizontal scaling (scaling out) spreads it across more machines that share nothing except the network.',
      why: 'Scaling up is the simplest fix but hits a hard ceiling and leaves a single point of failure. Scaling out removes both, but only once any node can serve any request and the data is replicated or partitioned.',
      when: 'Scale up while one machine has headroom; scale out when nearing the largest affordable machine, when the tier needs failover, or when load swings.',
      example:
        'Xu cites Stack Overflow serving over 10 M monthly unique visitors from one primary database in 2013, and Amazon database servers with 24 TB of RAM: a database can scale up a long way. The web tier scales out cheaply: identical stateless servers behind a load balancer.',
      types: [
        'Scale up: faster CPU, more RAM, SSD instead of HDD, faster NIC',
        'Scale out, stateless tier: identical servers behind a load balancer',
        'Scale out, data tier: read replicas',
        'Scale out, data tier: sharding by a partition key',
        'Elastic (autoscaled) vs manually scaled clusters',
      ],
      tradeoffs:
        'Scaling up costs more per unit at the high end, stops at the largest host and often needs downtime to resize. Scaling out costs complexity: load balancing, externalized state and, for data, replication lag, rebalancing and cross-shard queries.',
      phrase:
        'I’d scale the stateless web tier out behind a load balancer from day one and keep the database on one larger primary with replicas until write volume or data size forces sharding.',
      hook: 'Bigger box or more boxes.',
      tldr: 'Scale up until cost, ceiling or failover forces you out; scale stateless tiers out early.',
      details: [
        'Acing’s costs of scaling up: price outpaces performance (a multi-processor machine costs more than the same processors as commodity hosts), technology caps host size, and resizing means downtime unless state lives elsewhere.',
        'Xu’s two vertical limits: a hard ceiling on CPU and memory, and no failover, since one dead server takes the site down. Web tiers go horizontal first; databases stay vertical longer because distributing state is hard.',
        'DDIA’s middle ground: one machine is often simpler, and a few powerful machines can beat many small VMs on cost. Stateless services spread easily, so the old advice was to scale the database up until cost or availability forced otherwise.',
        'Elastic vs manual: elastic systems add capacity automatically, which suits unpredictable load; DDIA notes manual scaling is simpler, with fewer operational surprises. Autoscaling needs a stateless tier that starts fast.',
        'DDIA: a design for one level of load rarely survives 10× that. In an interview, name what breaks first at 10× (usually writes to shared storage, the hardest part to scale per Acing) and how it scales out.',
      ],
      quiz: {
        q: 'An app runs its web server and database on one host, is near its CPU limit, and must now survive a server failure. Which first step addresses both needs?',
        choices: [
          'Move the whole app to the largest instance the provider sells',
          'Shard the database across four nodes, keyed by user ID',
          'Run stateless web servers behind a load balancer, with a DB replica',
          'Put a cache in front of the database to take load off the CPU',
        ],
        answer: 2,
        why: 'Only scaling out removes the single point of failure: stateless web servers behind a load balancer survive losing one, and a replica gives the database a failover target. A bigger instance still fails as one box; sharding and caching cut load but add no redundancy.',
      },
      refs: [
        { src: 'xu1', ch: 1, sec: 'Vertical scaling vs horizontal scaling' },
        { src: 'ddia', ch: 1, sec: 'Approaches for Coping with Load' },
        { src: 'acing', ch: 3, sec: '3.1' },
        { src: 'xu1', ch: 1, sec: 'Database scaling' },
      ],
    },
    {
      id: 'stateless-services',
      title: 'Stateless services and session state',
      difficulty: 'easy',
      meaning:
        'A stateless server keeps nothing about a client between requests: session data, carts and upload progress live in a shared store (a database, Redis or Memcached) or in a signed client token, so any server can handle any request.',
      why: 'If a session lives in one server’s memory, that user’s every request must reach that server, which complicates scaling, deploys and crashes. With state moved out, any server takes any request and autoscaling can remove servers freely.',
      when: 'Before scaling a web or API tier out, enabling autoscaling or rolling deploys, or whenever per-user data sits in a server’s memory.',
      example:
        'Xu’s stateless web tier moves session data from each web server into a shared NoSQL store. Any server behind the load balancer reads the session by ID, so a crash or a scale-in event loses no logins; the price is one lookup per request, about one 500 µs round trip inside the data center.',
      types: [
        'Shared session store (Redis, Memcached, NoSQL, SQL)',
        'Client-side state: signed tokens or cookies',
        'Sticky sessions (load-balancer affinity)',
        'Session replication across a group of servers',
        'Deliberately stateful tiers (WebSocket or chat servers)',
      ],
      tradeoffs:
        'A shared store adds a network hop and a dependency that must be replicated. Client-side tokens skip the hop but are hard to revoke before expiry. Sticky sessions avoid both but make scaling, deploys and failures harder.',
      phrase:
        'I’ll keep the API servers stateless: sessions go into a replicated Redis cluster keyed by session ID, so the load balancer can use plain round robin and autoscaling can remove any server.',
      hook: 'Any server, any request.',
      tldr: 'Keep session state in a shared store so servers are interchangeable.',
      details: [
        'Sticky sessions (Acing): the balancer pins a client to a host with a cookie, duration-based or tied to the app’s session cookie. Xu’s warning: they make adding and removing servers harder, and a failed host still loses its sessions.',
        'Session replication (Acing) copies each session write to the other hosts in that session’s group, for example a backup ring A → B → C. It survives one host failure but multiplies writes and still ties clients to a few hosts.',
        'HTTP is stateless, so a backend with no per-client memory scales out with no extra machinery. The state moves rather than vanishes: into the data tier, where writes to shared storage are the hardest part to scale (Acing).',
        'Xu: autoscaling becomes easy only once state is out of the web tier, because removing a server must not destroy anything a client needs. The same property makes rolling deploys and replacing unhealthy hosts routine.',
        'Some tiers stay stateful: a chat server holds each client’s WebSocket. Xu isolates them in a stateful tier, assigns clients via service discovery and reconnects them elsewhere on failure; login and profile APIs stay stateless.',
      ],
      quiz: {
        q: 'After autoscaling is enabled on the API tier, users get logged out at random whenever the fleet shrinks. What is the most likely cause and fix?',
        choices: [
          'Sessions live in each server’s memory; move them to a shared store',
          'The balancer uses round robin; switch it to least connections',
          'Scale-in is too aggressive; remove fewer servers at a time',
          'Session cookies expire too soon; extend their lifetime to a week',
        ],
        answer: 0,
        why: 'Logouts that coincide with scale-in mean removed servers took sessions with them; a shared session store (or signed tokens) lets any server serve any user. A new algorithm or slower scale-in still loses whatever the removed server held, and longer cookies cannot restore lost data.',
      },
      refs: [
        { src: 'xu1', ch: 1, sec: 'Stateless web tier' },
        { src: 'acing', ch: 3, sec: '3.1' },
        { src: 'xu1', ch: 12, sec: 'Stateful Service' },
      ],
    },
    {
      id: 'load-balancer',
      title: 'Load balancing',
      difficulty: 'medium',
      meaning:
        'A load balancer accepts client connections on one public address and spreads them across a pool of healthy servers on private addresses, choosing a server per connection (layer 4) or per request (layer 7).',
      why: 'It turns many servers into one service: traffic spreads, unhealthy servers drop out, and capacity grows by adding servers unseen by clients. In Xu’s example, when server 1 goes offline all traffic shifts to server 2.',
      when: 'In front of every horizontally scaled tier, and wherever you need failover, zero-downtime deploys or one place to terminate TLS.',
      example:
        'An API tier of 10 servers sits behind an L7 balancer that terminates TLS, sends /upload to an upload pool and the rest to a general pool, picks the least-loaded server, and probes /health every few seconds; a server failing three probes in a row is removed, and deploys drain servers first.',
      types: [
        'Layer 4 (TCP/UDP): addresses and ports only',
        'Layer 7 (HTTP): path, headers, cookies; TLS termination',
        'Round robin and weighted round robin',
        'Least connections and least response time',
        'Hash-based routing (client IP, key, consistent hashing)',
        'Hardware appliance, software (HAProxy, NGINX) or cloud LBaaS',
      ],
      tradeoffs:
        'A balancer adds a hop and, unless redundant, a single point of failure. L7 features cost CPU (TLS, parsing) and configuration; hash routing keeps affinity but concentrates hot keys; health-check thresholds trade detection speed against flapping.',
      phrase:
        'I’d put an L7 load balancer pair in front of the stateless API servers, terminating TLS there, routing by least connections and removing servers that fail health checks.',
      hook: 'One address, many healthy servers.',
      tldr: 'Pick L4 or L7, an algorithm, health checks and a redundant pair.',
      details: [
        'L4 vs L7 (Acing): layer 4 routes on addresses from the first packets of a TCP stream and only forwards; layer 7 reads HTTP, so it can route by content, return 401 without an auth header, and terminate TLS, sparing internal hops the crypto.',
        'Algorithms: round robin for identical servers; weighted round robin for mixed sizes; least connections or least response time for varied or long-lived requests; IP or key hashing for affinity, consistent hashing to limit reshuffling.',
        'Health checks: active probes hit /health on a schedule and eject a server after N straight failures; passive checks watch live errors and timeouts. Require several passes before readmitting, so flapping servers stay out.',
        'Connection draining stops new requests to a server while in-flight ones finish; Acing drains hosts one by one to retire them during a migration. Skip it and every deploy or scale-in fails the requests mid-flight.',
        'Redundancy: in Xu’s failure plan a secondary balancer takes over when the primary’s heartbeats stop; big sites run several behind DNS or anycast. Acing: load balancing serves scalability, a reverse proxy manages traffic (routing, caching, TLS); NGINX does both.',
      ],
      quiz: {
        q: 'A chat service holds WebSocket connections for hours, and some servers carry three times as many open connections as others. Which change fixes the skew?',
        choices: [
          'Move from layer-7 to layer-4 load balancing',
          'Shorten the health-check interval to one second',
          'Enable sticky sessions keyed on a client cookie',
          'Switch from round robin to least connections',
        ],
        answer: 3,
        why: 'Round robin spreads new connections evenly but ignores how many stay open, so after restarts or uneven disconnects some servers pile up long-lived ones; least connections picks the emptiest. L4 changes what the balancer sees, health checks only find failures, and stickiness pins clients harder.',
      },
      refs: [
        { src: 'acing', ch: 3, sec: '3.1' },
        { src: 'xu1', ch: 1, sec: 'Load balancer' },
        { src: 'xu1', ch: 15, sec: 'Failure Handling' },
        { src: 'acing', ch: 7, sec: '7.7' },
      ],
    },
    {
      id: 'dns-geodns',
      title: 'DNS, GeoDNS and anycast',
      difficulty: 'medium',
      meaning:
        'DNS maps hostnames to IP addresses through a chain of cached lookups. GeoDNS answers by where the query comes from; anycast announces one IP from many sites so the network delivers each packet to the nearest.',
      why: 'DNS is every request’s first step and the cheapest place to steer traffic: GeoDNS sends users to the nearest data center and away from a failed one; anycast does it for DNS and CDN edges without waiting on caches.',
      when: 'When users span continents, when you run several data centers or plan regional failover, and when lookups show up in latency.',
      example:
        'Xu’s two-data-center setup: GeoDNS sends x% of users to US-East and the rest to US-West by location. When US-West fails, DNS returns only US-East, but resolvers and clients that cached the old answer keep trying US-West until its TTL expires, so a 60 s TTL bounds that tail far better than a 1-day one.',
      types: [
        'Recursive resolver (ISP or public) with a cache',
        'Authoritative name server for the domain',
        'Records: A/AAAA (address), CNAME (alias), NS (delegation)',
        'GeoDNS: answers by the querier’s location',
        'Weighted and health-checked failover routing',
        'Anycast: one IP announced from many sites',
      ],
      tradeoffs:
        'Short TTLs make failover fast but multiply queries and lookups; long TTLs are cheap but leave stale answers pointing at a dead site for hours. GeoDNS is only as precise as resolver locations; anycast needs BGP skills or a provider.',
      phrase:
        'I’d use GeoDNS with a short TTL to send users to the nearest region and to pull a failed region out, accepting that cached answers take up to one TTL to move.',
      hook: 'Steer at lookup, wait out the TTL.',
      tldr: 'Answers live for their TTL; GeoDNS picks a site per resolver; anycast lets routing pick.',
      details: [
        'Resolution: browser and OS caches, then a recursive resolver (ISP or public) walks root → TLD → authoritative server, caching each answer for its TTL. Xu puts a lookup at 10–200 ms, which is why his crawler caches DNS itself.',
        'TTL is the failover clock: changes land only as caches expire, and some resolvers hold answers longer. Lower the TTL at least one old TTL before a planned move, and keep the old site serving or redirecting for a while.',
        'GeoDNS (Acing): A records per location plus a default, chosen by the querying IP. That IP is usually the resolver’s, so users of a distant public resolver can land in the wrong region unless it forwards their subnet (EDNS Client Subnet).',
        'Xu’s multi-data-center challenges: traffic redirection (GeoDNS), data synchronization (a failed-over user needs their data in the new region, so replicate, as Netflix does asynchronously), and automated testing and deployment.',
        'Anycast (networking practice, not in the books): sites announce the same IP prefix over BGP and routers pick the nearest; a failed site withdraws its route, no TTL to wait out. Route changes can break long TCP sessions, so it suits DNS and short requests.',
      ],
      quiz: {
        q: 'After a GeoDNS failover from US-West to US-East, some users still hit the dead US-West address 20 minutes later. Why, and what would have helped?',
        choices: [
          'GeoDNS routes by client IP; plain round-robin DNS would avoid this',
          'Resolvers cached the old answer for its TTL; a short TTL bounds the lag',
          'US-East’s load balancer is full; add servers there before failing over',
          'DNS changes reach resolvers on a fixed hourly schedule; just wait',
        ],
        answer: 1,
        why: 'Resolvers, operating systems and browsers keep an answer until its TTL expires (a few longer), so a long TTL strands users on the dead address; a short TTL set beforehand bounds the lag. Round-robin records cache the same way, a full US-East fails there instead, and DNS has no hourly schedule.',
      },
      refs: [
        { src: 'xu1', ch: 1, sec: 'Data centers' },
        { src: 'acing', ch: 1, sec: '1.4' },
        { src: 'xu1', ch: 9, sec: 'Cache DNS Resolver' },
      ],
    },
    {
      id: 'monolith-vs-microservices',
      title: 'Monolith vs microservices',
      difficulty: 'medium',
      meaning:
        'A monolith is built, deployed and scaled as one unit; microservices split the system into loosely coupled services, each with its own code, deployment and data, talking over the network through defined APIs.',
      why: 'The split decides how teams ship and how failures spread: a monolith keeps calls in memory and transactions in one database; services deploy, scale and fail independently, paid for with network calls, duplicated plumbing and distributed transactions.',
      when: 'Start with a monolith; split along seams where a part needs different scaling, release cadence or ownership, or must fail in isolation.',
      example:
        'A shop starts as one app on one PostgreSQL database. As it grows, image processing (CPU-heavy and bursty) and search (Elasticsearch) move to their own services and clusters, while orders, payments and inventory stay together so checkout keeps one ACID transaction instead of a saga across three services.',
      types: [
        'Monolith: one deployable, one database',
        'Modular monolith: enforced internal module boundaries',
        'Functional partitioning: a few coarse shared services',
        'Microservices: each service owns its code, deploys and data',
        'Serverless functions (FaaS) for rare or spiky endpoints',
      ],
      tradeoffs:
        'Services cost duplicated plumbing, a registry, CI/CD per deployable, distributed tracing, latency per hop, and sagas where one transaction used to do. A monolith costs coupled deploys, all-or-nothing scaling and a shared blast radius.',
      phrase:
        'I’d start with a modular monolith and split out a service only where it needs independent scaling, a separate owning team or failure isolation, such as media processing.',
      hook: 'Split on seams, not on fashion.',
      tldr: 'Monoliths are cheap until teams and load diverge; services trade that for network and data costs.',
      details: [
        'Monolith strengths (Acing appendix A): faster to build at first, one database (less storage, easier privacy compliance), full-call-stack debugging, in-memory calls. Prime Video cut a system’s infrastructure cost 90% by merging most of its services into a monolith.',
        'Monolith weaknesses: every change redeploys everything, startup is slow, scaling is all-or-nothing, one bug can take down every feature, and it is tied to one language. Services counter with independent deploys and scaling, failure isolation and clear ownership.',
        'Hidden service costs: duplicated communication and security code (a larger attack surface), breaking library upgrades rolled through every service’s CI/CD, and distributed tracing (Jaeger, Zipkin) to debug fan-out, still without a call stack.',
        'Data costs: no shared database, so data is duplicated, cross-service writes need sagas, and referential integrity relies on retries, compensations or audits instead of foreign keys. Cross-service features need coordinated deploys.',
        'One Netflix homepage request fans out to many services, and a chain A → B → C stacks latency even when each endpoint meets a 1 s p99. Acing adds that early boundaries often prove wrong and are rarely practical to redraw.',
      ],
      quiz: {
        q: 'A 12-engineer startup runs one monolith on PostgreSQL. Image resizing spikes CPU during uploads and slows every other page. What is the best next step?',
        choices: [
          'Split the whole app into a dozen microservices, one per entity',
          'Give each module its own database inside the existing monolith',
          'Move image resizing into a separate worker service fed by a queue',
          'Move the monolith to a bigger instance so spikes have headroom',
        ],
        answer: 2,
        why: 'Resizing’s load profile differs from the rest of the app, the seam that justifies a split: a queue and worker pool scale and fail on their own. A dozen services brings hops, sagas and ops work a 12-person team cannot carry; per-module databases don’t touch CPU; a bigger box only delays the next spike.',
      },
      refs: [
        { src: 'acing', ch: 'A' },
        { src: 'acing', ch: 6, sec: '6.5' },
        { src: 'acing', ch: 1, sec: '1.4' },
      ],
    },
    {
      id: 'service-discovery',
      title: 'Service discovery and the sidecar pattern',
      difficulty: 'medium',
      meaning:
        'Service discovery finds the current addresses of a service’s healthy instances through a registry they join at startup and leave when they stop or fail checks. A sidecar is a proxy beside each instance that handles discovery, retries, mTLS and telemetry.',
      why: 'Cloud instances come and go constantly, so addresses cannot be configured by hand. A registry keeps the list current; sidecars apply one networking policy (encryption, retries, timeouts, metrics) to every service, in any language.',
      when: 'Once there are more than a handful of internal services or autoscaled instances, or teams keep re-implementing retries, TLS and metrics.',
      example:
        'On Kubernetes, an orders service’s 40 pods register automatically, and calls to the name orders reach only pods passing readiness checks. With Istio, each pod’s Envoy sidecar picks an instance, opens mutual TLS, retries a failed idempotent call once and exports latency metrics, without app code changes.',
      types: [
        'Client-side discovery (the caller queries the registry)',
        'Server-side discovery (a router queries the registry)',
        'Registries: ZooKeeper, etcd, Consul, Kubernetes',
        'DNS-based discovery: service names resolve to instances',
        'Service mesh: sidecar proxies (Istio with Envoy)',
        'Sidecarless mesh (proxy logic in client libraries)',
      ],
      tradeoffs:
        'The registry becomes critical: down or stale, callers find no one, so replicate it and let clients cache the last list. Sidecars add two proxy passes per call, CPU and memory on every host (Acing: nearly double the containers) and a control plane; a failed sidecar takes its host out.',
      phrase:
        'I’d have instances register in a health-checked registry and route calls through sidecars that add mTLS, retries and metrics, so service code carries only business logic.',
      hook: 'Registry finds, sidecar talks.',
      tldr: 'A registry tracks live instances; sidecars move networking concerns out of every service.',
      details: [
        'Client-side discovery: the caller fetches the instance list and balances itself (one hop fewer, logic in every client language). Server-side: a router or load balancer consults the registry (simple clients, one more hop). Acing expects this depth mainly in infrastructure interviews.',
        'Registries (DDIA): ZooKeeper, etcd and Consul. Instances register at startup and stay listed only while heartbeats or sessions last, as Acing describes. Discovery needs no consensus; slightly stale answers are fine, unlike leader election.',
        'DNS-based discovery: DNS is cached at many layers and its reads are not linearizable (DDIA). Kubernetes service names and Consul’s DNS interface build on it; clients must tolerate TTL-bound staleness, like an instance that just left.',
        'Mesh anatomy (Acing 6.2): a control plane configures proxies and gets certificates from a CA; the data plane is the Envoy proxies; an observability plane gathers logs, metrics and traces. Sidecars reach their service over localhost.',
        'Library vs service (Acing 6.6): a library has no network hop and predictable latency but needs a version per language and lets callers lag on old versions; a service is language-agnostic and scales alone but adds latency. A sidecar sits between.',
      ],
      quiz: {
        q: 'Thirty services in four languages each implement their own retries, timeouts and TLS, so behavior varies. What standardizes this with the least application code?',
        choices: [
          'Deploy a service mesh so a sidecar proxy handles each service’s calls',
          'Publish one shared client library that every service must adopt',
          'Route all internal calls through one central API gateway cluster',
          'Keep retry and TLS settings in a shared configuration service',
        ],
        answer: 0,
        why: 'A sidecar takes over the network calls of whatever runs beside it, so retries, timeouts and mTLS become mesh configuration, not code in 30 codebases. A shared library needs a version per language and willing upgraders, a gateway adds a hop to every internal call, and a config store standardizes settings, not code.',
      },
      refs: [
        { src: 'acing', ch: 6, sec: '6.4' },
        { src: 'ddia', ch: 9, sec: 'Membership and Coordination Services' },
        { src: 'acing', ch: 6, sec: '6.2' },
        { src: 'acing', ch: 6, sec: '6.6' },
      ],
    },
    {
      id: 'api-gateway',
      title: 'API gateway and reverse proxy',
      difficulty: 'medium',
      meaning:
        'An API gateway is a reverse proxy at the edge that receives client requests, applies cross-cutting policies (authentication, rate limiting, validation, TLS, logging) and routes each request to the right backend service.',
      why: 'Without one, every service re-implements auth, throttling, validation and logging, inconsistently. Acing notes shared libraries fix this poorly: services keep running old versions, and the shared logic cannot scale on its own.',
      when: 'When several services face external clients, when auth, quotas and API keys need one home, or when clients need a stable public API.',
      example:
        'A mobile app calls api.example.com. The gateway terminates TLS, validates the JWT, allows 100 requests a minute per API key (answering 429 beyond that), rejects malformed JSON, routes /feed to the feed service and /media to the media service, and logs every request for billing and debugging.',
      types: [
        'Managed gateway (Amazon API Gateway, Kong)',
        'Reverse proxy configured as a gateway (NGINX, Envoy)',
        'Backend for frontend (BFF): one API layer per client type',
        'Edge gateway for external traffic, mesh for internal calls',
        'Gateway in front of serverless functions',
      ],
      tradeoffs:
        'Every request pays an extra hop and the fleet scales with all traffic; Acing calls it a large cluster that adds latency. It is a shared dependency: an outage or bad config push hits every API, and logic creeping in couples teams to one deploy.',
      phrase:
        'I’d put a replicated API gateway at the edge for TLS, auth, rate limits, validation and request logging, and keep all business logic in the services behind it.',
      hook: 'Policy at the door, logic inside.',
      tldr: 'One replicated front door for cross-cutting policy; no business logic.',
      details: [
        'Acing’s duty groups: security (authentication, authorization, TLS termination, encryption), error checking (validation, deduplication by request ID), performance (caching, rate limiting, dispatch isolated by bulkheads and circuit breakers) and logging for audit and billing.',
        'Rate limiting is the classic gateway job: Xu notes managed gateways bundle it with TLS termination, authentication and IP allowlisting, and suggests placing the limiter there if a gateway exists, at the cost of algorithm choice. Throttled requests get 429.',
        'Backend for frontend: Acing’s web layer (for example Node.js) gives the browser one API and fans out to backend services inside the data center, so a page makes one call over the internet instead of many. One BFF per client type keeps each API small.',
        'Keep it thin: Acing describes a lightweight service of stateless machines across several data centers, kept as simple as possible. Business rules belong in services, or every product change needs a shared-infrastructure deploy.',
        'No single point of failure: run several stateless instances behind a load balancer per region, roll config out gradually, and decide whether to fail open or closed if the rate-limit store dies. For internal calls, Acing prefers a service mesh.',
      ],
      quiz: {
        q: 'A team wants to compute discounts in the API gateway “because every checkout request passes through it anyway.” What is the strongest objection?',
        choices: [
          'Gateways cannot run custom code, so it would need a vendor plugin',
          'It couples a business rule to shared edge infrastructure every API uses',
          'Discounts need a database, and a gateway must never call other services',
          'It adds a network hop to checkout that the service avoids today',
        ],
        answer: 1,
        why: 'Every API depends on the gateway, so a business rule there makes each pricing change a deploy of shared infrastructure, owned by another team, where one bug breaks all traffic. Gateways can run custom code and call services, and computing there adds no hop: the issue is coupling, not capability.',
      },
      refs: [
        { src: 'acing', ch: 6, sec: '6.1' },
        { src: 'xu1', ch: 4, sec: 'Where to put the rate limiter?' },
        { src: 'acing', ch: 6, sec: '6.5' },
        { src: 'acing', ch: 1, sec: '1.4' },
      ],
    },
  ],
};
