/** Design a distributed API rate limiter (Xu Vol. 1 ch. 4, Acing ch. 8). */
export const guided = {
  id: 'rate-limiter',
  title: 'Design a Rate Limiter',
  category: 'infrastructure',
  difficulty: 'medium',
  tags: ['token bucket', 'sliding window', 'Redis', 'distributed counters', 'HTTP 429'],
  concepts: [
    'requirements',
    'back-of-envelope',
    'rate-limiting',
    'api-gateway',
    'load-balancer',
    'consistent-hashing',
    'hot-partitions',
    'graceful-degradation',
    'retries-backoff',
    'deep-dive-wrap-up',
  ],
  refs: [
    { src: 'xu1', ch: 4 },
    { src: 'acing', ch: 8, sec: '8.1' },
    { src: 'acing', ch: 8, sec: '8.9' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'A server-side API rate limiter: client-side limits are advisory, because clients can be modified or forged.',
        'Rules must be flexible: limit by user ID, API key, IP address or endpoint, for example 5 logins per minute per user or 100 requests per second per API key.',
        'It runs across many API servers in several regions.',
        'Throttled callers get a clear error (HTTP 429) and know when to retry.',
        'Out of scope: billing quotas and paid tiers. A subscription quota needs exact, durable accounting and belongs in a quota service, not a shared best-effort limiter (Acing 8.2).',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Low added latency: the check sits on every request, so its p99 must be a few milliseconds at most.',
        'High throughput and low memory per client.',
        'Accuracy is important but not exact: briefly admitting a few extra requests is acceptable, admitting 2× the limit is not.',
        'Fault tolerance: a limiter outage must never take the API down with it.',
        'Rule changes take effect within seconds without redeploying API servers.',
      ],
    },
    {
      name: 'Why not just autoscale?',
      points: [
        'Autoscaling reacts in minutes (provision a host, pull images, start, register with the load balancer); a spike can take the service down in seconds.',
        'Scaling out still serves abusive traffic and pays for it, including per-call fees to third-party APIs such as payment or credit checks.',
        'A load balancer can cap requests per host but cannot tell an expensive client from a cheap one.',
        'Rate limiting is the backstop: it sheds excess load per client immediately and protects shared capacity.',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Assume 1 M requests/s at peak across the fleet, 10 M distinct clients per day and 3 rules per client.',
        'Token bucket state: a token count plus a last-refill timestamp, about 100 B per key in Redis including per-key overhead. 10 M × 3 × 100 B ≈ 3 GB, comfortable for a small cluster.',
        'A sliding-window log at 100 requests/min per client stores up to 100 timestamps per key: roughly 100× the memory of a counter, which is why logs are reserved for low limits.',
        'Throughput: one atomic Redis operation per check, so 1 M checks/s needs about 10–20 shards at roughly 100 K operations/s each.',
      ],
    },
    {
      name: 'Where the limiter runs',
      points: [
        'In-process library: no extra hop, but every service reimplements or embeds it, and counts must still be shared.',
        'API gateway middleware: one place for rate limiting next to auth and TLS termination; the usual choice if a gateway already exists.',
        'Sidecar: per-host proxy that keeps the logic out of application code (Acing 8.10).',
        'Dedicated rate-limiting service: shared by many teams, but every check becomes a network call.',
        'Xu’s guidance: follow the existing stack, keep control of the algorithm if you need a specific one, and buy a gateway if engineering time is short.',
      ],
    },
    {
      name: 'Rules and the API',
      points: [
        'Rules live in configuration, in Lyft’s style: domain auth, key auth_type = login, 5 requests per minute.',
        'Workers load rules from the config store into a local cache; API servers never read rules from disk on the request path.',
        'Interface: check(key, rule) → { allowed, remaining, limit, retryAfterSeconds }.',
        'Throttled requests return 429 Too Many Requests with X-Ratelimit-Limit, X-Ratelimit-Remaining and a retry-after value, so well-behaved clients slow down instead of hammering.',
        'Some throttled work, such as orders during an overload, can be queued for later instead of rejected.',
      ],
    },
    {
      name: 'Algorithms compared',
      points: [
        'Token bucket: a bucket of capacity B refills at R tokens/s and each request takes one. Allows bursts up to B while enforcing an average of R; Amazon and Stripe use it. Two parameters to tune.',
        'Leaky bucket: requests enter a FIFO queue drained at a fixed rate. Smooth output (Shopify uses it), but a burst fills the queue with old requests and new ones are dropped.',
        'Fixed window counter: one counter per calendar window. Simple and cheap, but bursts at the boundary admit up to 2× the limit: 5 at 2:00:59 and 5 at 2:01:00 is 10 requests in two seconds against a limit of 5/min.',
        'Sliding window log: store every timestamp and count those within the last window. Exact, but memory grows with the limit and rejected requests still occupy the log.',
        'Sliding window counter: current window count + previous window count × the fraction of the rolling window that overlaps it. Cheap and smooth; Cloudflare measured only 0.003% of 400 M requests wrongly allowed or limited.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'The limiter middleware derives the key (rule + client identity), runs one atomic check against the counter store, and either forwards the request or answers 429.',
        'Counters live in an in-memory store (Redis): disk-backed databases are too slow for a check on every request, and TTLs clean up idle keys automatically.',
        'Rule workers refresh the local rule cache from the config store every few seconds.',
        'Throttle decisions are logged asynchronously for analytics and abuse investigation.',
      ],
      diagram: `Client ─► LB ─► Rate-limit middleware ─check─► Redis cluster (counters, TTL)
                  │        ▲
                  │        └── rule cache ◄── rule workers ◄── config store
                  ├─ allowed ───► API servers
                  └─ throttled ─► 429 + headers (or queue for later)`,
    },
    {
      name: 'Deep dive: token bucket in practice',
      points: [
        'No background refiller: on each request compute tokens = min(B, tokens + elapsed × R), then try to take one. State is just (tokens, last_refill).',
        'Keep separate buckets per rule: one post per second, 150 friend requests per day and 5 likes per second means three buckets per user.',
        'Add a global bucket when the protected resource has an absolute ceiling, for example 10,000 requests/s to a database.',
        'Choose B from the burst you are willing to absorb and R from the sustained rate the backend handles; then tune with production data.',
      ],
    },
    {
      name: 'Deep dive: race conditions and atomicity',
      points: [
        'Read-check-write is racy: two servers read a count of 3 under a limit of 4, both write 4, and both requests pass, so the limit is exceeded.',
        'Locks around the counter would fix it but add latency to every request.',
        'Make each check a single atomic operation: a Redis Lua script that refills, checks and decrements together, or INCR with EXPIRE for fixed windows.',
        'Sliding logs use a sorted set: remove timestamps older than the window, add the new one and count, all inside one script or transaction.',
      ],
    },
    {
      name: 'Deep dive: counting across many servers',
      points: [
        'Without shared state each server sees only its own slice of a client’s traffic, because the stateless web tier spreads a client’s requests across servers.',
        'Sticky sessions pin a client to one limiter, but they defeat load balancing and fail when that host dies; Xu advises against them.',
        'Central store: a Redis cluster sharded by key (consistent hashing) gives one authoritative count per key at the cost of one network round trip.',
        'Acing’s alternatives: shard clients onto limiter hosts that keep counts in memory (a lost host just restarts its clients’ counts at zero), or let every host count locally and synchronize periodically, trading accuracy for zero network hops on the hot path.',
      ],
    },
    {
      name: 'Deep dive: hot keys and multiple regions',
      points: [
        'One very large client or a global bucket turns into a hot Redis key on a single shard.',
        'Split its quota: give each of N servers a local allowance of about limit/N and rebalance periodically, accepting small overshoot for no shared hot key.',
        'Across regions, either enforce limits per region, or replicate counts with eventual consistency and accept brief overshoot during propagation (Xu’s suggestion).',
        'Edge locations cut latency for distant clients and stop abusive traffic before it reaches the origin.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Call the counter store with a tight timeout (a few milliseconds) so a slow Redis never stalls API requests.',
        'Fail open on most endpoints: if the limiter is unavailable, let traffic through and alert. Availability beats perfect limiting.',
        'Fail closed on endpoints where abuse is costly, such as login, password reset or expensive ML inference.',
        'Keep a coarse in-process fallback limiter per server, so even fail-open has a ceiling.',
      ],
    },
    {
      name: 'Abuse and client behavior',
      points: [
        'Layer limits: per IP against anonymous floods, per user or API key against logged-in abuse, per endpoint for expensive operations.',
        'For traffic known to be malicious, Acing suggests dropping requests silently or shadow-banning instead of telling attackers they are limited.',
        'Volumetric floods are stopped lower in the stack (network-layer filtering, CDN or DDoS protection); an application limiter protects application capacity.',
        'Clients should cache responses, back off exponentially with jitter, and honor the retry-after value.',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Allowed vs throttled counts per rule: a sudden rise in throttling of known-good clients means a rule is too strict.',
        'Added latency of the limiter check (p99) and counter-store errors and timeouts.',
        'Hot keys per Redis shard and memory per shard.',
        'Traffic shape during events such as flash sales: if legitimate bursts get throttled, move that endpoint to a burst-tolerant token bucket.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: middleware at the gateway, token bucket (or sliding window counter) per rule, atomic Lua checks against a sharded Redis cluster, rules cached from config, 429 with rate-limit headers.',
        'Tradeoffs accepted: a network hop per request for one shared count, approximate limits across regions, fail-open on most endpoints.',
        'Next steps: per-tenant rule overrides, a dashboard of throttling events, local quota splitting for the largest clients.',
      ],
    },
  ],
  summary:
    'I would put the limiter in API gateway middleware. Each request maps to keys (user, API key, IP, endpoint), and one atomic Redis Lua script runs the algorithm: a token bucket allows bursts up to its capacity while enforcing the refill rate, and a sliding window counter is the cheap alternative that avoids the 2× boundary burst of fixed windows. Counters live in a Redis cluster sharded by key, about 3 GB for 10 M clients × 3 rules, and rules are cached from config. Throttled calls get 429 with limit, remaining and retry-after headers. Checks have millisecond timeouts and fail open, except on login and other costly endpoints. Hot clients split their quota across servers, and regions sync counts eventually.',
};

export const practice = {
  prompt: 'Design a rate limiter for a public API served by hundreds of servers. Limits are per user, per API key and per endpoint.',
  stages: [
    {
      q: 'What do you clarify first, and what is deliberately out of scope?',
      sample:
        'Server-side, because clients can be forged; which identities we limit by (user, API key, IP, endpoint); scale and the number of servers and regions; whether throttled users must be told (429 with headers); and how strict accuracy must be. Billing or subscription quotas are out of scope: they need exact durable accounting in a quota service, not a shared limiter.',
      keywords: [
        ['server-side', 'server side'],
        ['user', 'api key', 'ip'],
        ['429', 'too many requests'],
        ['accuracy', 'accurate', 'strict'],
        ['quota', 'billing', 'subscription'],
      ],
    },
    {
      q: 'Compare the main rate-limiting algorithms and pick one for a typical public API.',
      sample:
        'Token bucket allows bursts up to the bucket size while enforcing the refill rate; leaky bucket smooths output through a queue; fixed window is cheap but admits up to twice the limit at window boundaries; sliding window log is exact but stores every timestamp; sliding window counter approximates the rolling window cheaply. For a public API I would use a token bucket per rule, or the sliding window counter.',
      keywords: [
        ['token bucket', 'token'],
        ['leaky bucket', 'leaking bucket', 'leaky'],
        ['fixed window', 'boundary'],
        ['sliding window log', 'log', 'timestamp'],
        ['sliding window counter', 'counter'],
      ],
    },
    {
      q: 'Estimate the memory and throughput needed for 10 M clients, 3 rules each and 1 M requests per second.',
      sample:
        'A token bucket key holds a count and a timestamp, roughly 100 bytes in Redis with overhead, so 10 M × 3 × 100 B is about 3 GB. At one atomic operation per request and around 100 K operations per second per Redis node, 1 M requests per second needs roughly 10 to 20 shards. A sliding window log would need about 100 times the memory at 100 requests per minute.',
      keywords: [
        ['gb', 'gigabyte'],
        ['100 bytes', '100 b', 'bytes'],
        ['shard', 'nodes'],
        ['per second', 'ops'],
        ['sliding window log', 'log'],
      ],
    },
    {
      q: 'How do you keep counts correct when hundreds of servers check the same client concurrently?',
      sample:
        'A read-check-write sequence races: two servers both read 3 under a limit of 4 and both admit. Each check must be one atomic operation, a Redis Lua script that refills, checks and decrements, or INCR with EXPIRE for fixed windows. Counts live in a Redis cluster sharded by key with consistent hashing, since sticky sessions break load balancing and lose state on host failure.',
      keywords: [
        ['race', 'race condition'],
        ['atomic', 'lua'],
        ['redis', 'central store'],
        ['shard', 'consistent hashing'],
        ['sticky session', 'sticky'],
      ],
    },
    {
      q: 'What happens when the counter store is slow or down, and how do you treat different endpoints?',
      sample:
        'Calls to Redis get a timeout of a few milliseconds so the limiter never stalls requests. Most endpoints fail open, letting traffic through and alerting, because availability matters more than perfect limiting; login, password reset and expensive inference fail closed. A coarse in-process fallback limiter on each server caps traffic even while failing open.',
      keywords: [
        ['timeout', 'milliseconds'],
        ['fail open', 'fail-open'],
        ['fail closed', 'fail-closed'],
        ['login', 'password', 'expensive'],
        ['fallback', 'in-process', 'local'],
      ],
    },
    {
      q: 'How does a throttled client find out, and how do you stop one huge client from becoming a hot key?',
      sample:
        'Return 429 Too Many Requests with X-Ratelimit-Limit, X-Ratelimit-Remaining and a retry-after value; clients should back off with jitter and honor the retry-after. For a client big enough to overload one Redis shard, split its quota so each server enforces about limit divided by N locally and rebalance periodically, accepting slight overshoot.',
      keywords: [
        ['429', 'too many requests'],
        ['remaining', 'x-ratelimit'],
        ['retry-after', 'retry after', 'back off'],
        ['hot key', 'hot', 'overload'],
        ['split', 'local', 'divided'],
      ],
    },
  ],
  summary:
    'I would enforce limits in API gateway middleware with a token bucket per rule (or a sliding window counter, which avoids the fixed window’s 2× boundary burst), keyed by user, API key, IP and endpoint. Each check is one atomic Redis Lua script against a cluster sharded by key, roughly 3 GB of counters for 10 M clients with 3 rules, and rules are cached from config. Throttled calls get 429 plus limit, remaining and retry-after headers. The check has a millisecond timeout and fails open, except on login and other costly endpoints, with a local fallback limiter. Very large clients split their quota across servers, and multi-region counts converge eventually.',
};
