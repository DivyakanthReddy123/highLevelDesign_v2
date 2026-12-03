/** Design Rate Limiter. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'rate-limiter',
  title: 'Design Rate Limiter',
  category: 'infrastructure',
  difficulty: 'medium',
  tags: ['rate limiter', 'api protection', 'redis', 'token bucket', 'sliding window'],
  concepts: [],
  refs: [{ text: 'Alex Xu Vol.1: Rate Limiter' }, { text: 'Acing SDI Ch.8: Distributed Rate Limiting' }],
  steps: [
    {
      name: 'Frame the problem',
      points: [
        'A rate limiter controls how many requests a user, IP, API key, tenant, or service can make in a time window.',
        'The goal is to protect backend services from abuse, accidental loops, and sudden spikes while allowing legitimate bursts.',
      ],
    },
    {
      name: 'Clarify requirements',
      points: [
        'Ask what entity is limited: IP, user ID, API key, tenant, endpoint, or combination.',
        'Clarify limit rules, burst behavior, distributed deployment, response behavior, and whether limits must be exact or approximate.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'The limiter must be low latency because it sits on the request path.',
        'It should be highly available, scalable, and reasonably accurate.',
        'If it fails, define whether traffic should fail open or fail closed depending on risk.',
      ],
    },
    {
      name: 'API / integration point',
      points: [
        'The rate limiter may be a library, sidecar, gateway feature, or standalone service.',
        'A typical internal API: allow(request_context) returns allowed/blocked, remaining quota, retry_after, and rule matched.',
        'Public APIs return HTTP 429 when blocked.',
      ],
    },
    {
      name: 'Algorithms overview',
      points: [
        'Fixed window is simple but allows boundary bursts.',
        'Sliding log is accurate but memory-heavy.',
        'Sliding window counter is a good compromise.',
        'Token bucket allows bursts while enforcing average rate.',
        'Leaky bucket smooths traffic.',
      ],
    },
    {
      name: 'Choose an algorithm',
      points: [
        'For most API rate limiting, token bucket or sliding window counter is a strong answer.',
        'Token bucket is easy to explain: each user has tokens refilled at a fixed rate; each request consumes a token; no token means block or throttle.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'For token bucket: key = rate_limit:{rule}:{identity}.',
        'Value stores token_count and last_refill_timestamp.',
        'For sliding counter: store counters per time bucket.',
        'Rules can be stored in config: identity type, endpoint pattern, limit, window, burst size.',
      ],
    },
    {
      name: 'High-level architecture',
      points: [
        'Client requests hit API Gateway or service.',
        'The gateway asks the rate limiter or local limiter module.',
        'The limiter reads rule config, updates counters/tokens in a fast store such as Redis, and returns allow/block.',
        'Logs are emitted asynchronously.',
      ],
      diagram: `Client
  ↓
API Gateway / Service
  ↓ check
Rate Limiter
  ├─ Rule Config
  ├─ Redis / Counter Store
  └─ Async Logs → Monitoring
  ↓ allow/block
Backend Service`,
    },
    {
      name: 'Single-node flow',
      points: [
        'For each request, derive the rate-limit key, read current token state, refill tokens based on elapsed time, consume one token if available, write updated state, and allow.',
        'If no token remains, return 429 with retry_after.',
      ],
      diagram: `Request
  ↓
Build key: user/api/endpoint
  ↓
Load bucket state
  ↓
Refill tokens from elapsed time
  ↓
Token available?
  ├─ yes → consume token → allow
  └─ no  → return 429 + retry_after`,
    },
    {
      name: 'Distributed rate limiting',
      points: [
        'In multiple gateway instances, counters must be shared or partitioned.',
        'A central Redis cluster is common.',
        'For very high throughput, use local counters plus periodic sync, accepting some inaccuracy.',
        'For strict limits, use atomic operations in the shared store.',
      ],
    },
    {
      name: 'Atomicity',
      points: [
        'Updating counters must be atomic.',
        'In Redis, use Lua scripts or atomic commands so two concurrent requests do not both see the same token and over-allow.',
      ],
    },
    {
      name: 'Sharding and hot keys',
      points: [
        'A celebrity user, big tenant, or popular API key can become a hot counter key.',
        'You can shard counters by suffix and aggregate, or allocate dedicated capacity for large tenants.',
        'The tradeoff is accuracy versus throughput.',
      ],
    },
    {
      name: 'Failure behavior',
      points: [
        'If Redis or limiter service is down, choose fail-open for low-risk APIs to preserve availability, or fail-closed for sensitive APIs like login, payment, or expensive ML inference.',
        'A fallback local limiter can reduce blast radius.',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Track allowed count, blocked count, 429 rate, latency added by limiter, Redis errors, hot keys, rule match distribution, and false positive complaints.',
      ],
    },
    {
      name: 'Security and abuse',
      points: [
        'Attackers can rotate IPs, accounts, or tokens.',
        'Use layered limits: per IP, per account, per tenant, per endpoint, and risk-based dynamic limits where appropriate.',
      ],
    },
    {
      name: 'Common mistakes',
      points: [
        'Common mistakes: using fixed window without explaining boundary bursts, forgetting atomic updates, ignoring distributed counters, and not defining fail-open/fail-closed behavior.',
      ],
    },
    {
      name: 'Final 60-second answer',
      points: [
        'I would place rate limiting at the gateway or service edge.',
        'Rules define identity, endpoint, limit, window, and burst.',
        'For most APIs I would use token bucket or sliding window counter backed by Redis with atomic updates.',
        'The gateway derives the key, updates the counter, and either forwards or returns 429.',
        'I would shard or special-case hot keys, monitor block rates and limiter latency, and choose fail-open or fail-closed based on endpoint risk.',
      ],
    },
  ],
  summary:
    'Rate limiter design is about choosing the right algorithm, atomic distributed counters, low-latency integration, hot-key handling, and explicit failure behavior.',
};
