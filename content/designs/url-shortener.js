/** Design URL Shortener. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'url-shortener',
  title: 'Design URL Shortener',
  category: 'web-social',
  difficulty: 'medium',
  tags: ['url shortener', 'cache', 'database', 'hashing', 'redirects'],
  concepts: [],
  refs: [
    { text: 'Alex Xu Vol.1: URL Shortener' },
    { text: 'Acing SDI: API design and data model' },
    { text: 'DDIA Ch.3: Storage and Retrieval' },
  ],
  steps: [
    {
      name: 'Frame the problem',
      points: [
        'We are designing a service like bit.ly or tinyurl.',
        'The core job is simple: accept a long URL, create a short alias, and redirect users from the short alias to the original URL.',
        'Keep the scope focused first: shorten, redirect, custom alias if needed, expiration if needed, and basic analytics if time allows.',
      ],
    },
    {
      name: 'Clarify requirements',
      points: [
        'Ask whether users need accounts, custom aliases, link expiration, private links, deletion, analytics, QR codes, or abuse detection.',
        'Also clarify whether short links must be globally unique, whether they are case sensitive, and whether redirects should be permanent or temporary.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Reads are much heavier than writes because one short link may be clicked many times.',
        'Redirect latency should be very low, availability should be high, and the system should tolerate traffic spikes from viral links.',
        'Consistency needs are moderate: once a link is created, it should become readable quickly.',
      ],
    },
    {
      name: 'Back-of-the-envelope estimation',
      points: [
        'A strong interview move is to estimate write QPS, read QPS, and storage.',
        'Example: if 100M URLs are created per month, that is about 40 writes/sec on average.',
        'If each is clicked 100 times, reads become much larger.',
        'The exact numbers matter less than showing that redirects are read-heavy and cache-friendly.',
      ],
    },
    {
      name: 'API design',
      points: [
        'POST /api/v1/urls with long_url, optional custom_alias, optional expiry.',
        'Response returns short_url.',
        'GET /{short_code} redirects to long_url.',
        'GET /api/v1/urls/{id}/stats returns clicks if analytics is in scope.',
        'DELETE /api/v1/urls/{id} disables a link if user accounts are in scope.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'A simple table: short_code, long_url, user_id, created_at, expires_at, status.',
        'If analytics is included, keep click events separately: short_code, timestamp, referrer, country, device.',
        'Do not put every click counter update directly on the main URL row under high traffic.',
      ],
    },
    {
      name: 'Short code generation options',
      points: [
        'Option A: generate a unique numeric ID and Base62 encode it.',
        'This is predictable but simple and collision-free if the ID generator is reliable.',
        'Option B: hash the long URL and handle collisions.',
        'Option C: generate random codes and retry on collision.',
        'For interviews, Base62 over unique ID is usually easiest to explain.',
      ],
    },
    {
      name: 'High-level architecture',
      points: [
        'The write path goes through API service → ID generator → URL database → cache warmup.',
        'The read path goes through load balancer/API or redirect service → cache lookup → database fallback → HTTP redirect.',
        'Analytics events should be sent asynchronously to a queue/log.',
      ],
      diagram: `Client
  ↓ create long URL
API Service → ID Generator
  ↓
URL DB
  ↓ optional warmup
Cache

Click path:
Browser → Redirect Service → Cache → DB fallback → 301/302 redirect
                         ↘ async click event → Queue → Analytics`,
    },
    {
      name: 'Write path',
      points: [
        'For a new long URL, validate the URL, generate a short code, check custom alias uniqueness if provided, store the mapping, and return the short URL.',
        'If using random codes, collision is handled by retrying with a new code.',
        'If using Base62 ID, uniqueness comes from the ID generator.',
      ],
    },
    {
      name: 'Read/redirect path',
      points: [
        'When /{short_code} is requested, first check cache.',
        'On cache hit, return redirect immediately.',
        'On cache miss, read from database, verify status and expiry, populate cache, then redirect.',
        'Use 301 for permanent redirects when analytics/future edits are less important, and 302 when you want click tracking or future behavior changes.',
      ],
      diagram: `Browser
  ↓ GET /abc123
Redirect Service
  ↓ cache lookup
Cache hit? ─ yes → return 301/302 to long URL
  │ no
  ↓
URL DB → validate status/expiry → populate cache → redirect`,
    },
    {
      name: 'Cache strategy',
      points: [
        'Cache short_code → long_url because the mapping is read-heavy and mostly immutable.',
        'Use TTL.',
        'For expired/deleted links, either invalidate the cache or store a disabled marker with short TTL to prevent repeated DB hits.',
        'Hot links should stay in cache naturally.',
      ],
    },
    {
      name: 'Database choice and scaling',
      points: [
        'A key-value style access pattern works well: get long_url by short_code.',
        'A relational DB works initially and gives uniqueness constraints.',
        'At larger scale, shard by short_code or ID range.',
        'The important point is that the primary read query is simple and indexable.',
      ],
    },
    {
      name: 'Analytics design',
      points: [
        'Do not synchronously update detailed analytics in the redirect path.',
        'Emit click events to a queue or log, then aggregate asynchronously by link, time bucket, region, device, or referrer.',
        'This keeps redirect latency low and protects the main service during click spikes.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'If analytics pipeline is down, redirects should still work.',
        'If cache is down, fall back to database with rate limits or degraded capacity.',
        'If the database is down, cached popular links may still redirect, but new links and cold links may fail.',
      ],
    },
    {
      name: 'Security and abuse',
      points: [
        'Validate URLs, block malicious domains, rate-limit link creation, prevent custom alias squatting if needed, and avoid open redirect abuse in internal systems.',
        'For private links, require auth before redirecting.',
      ],
    },
    {
      name: 'Common mistakes',
      points: [
        'Common mistakes: putting click writes in the critical redirect path, forgetting collision handling, not discussing 301 vs 302, ignoring hot links, and using random strings without a uniqueness strategy.',
      ],
    },
    {
      name: 'Final 60-second answer',
      points: [
        'I would design a read-heavy URL mapping service.',
        'Creation validates the URL, generates a unique Base62 short code from an ID generator, stores short_code → long_url, and optionally warms cache.',
        'Redirect reads check cache first, fall back to DB, validate expiry/status, and return 301 or 302.',
        'Click analytics goes asynchronously through a queue so redirects stay fast.',
        'I would scale reads with cache/CDN-like edge support where appropriate, shard storage by short code, and handle abuse with validation and rate limits.',
      ],
    },
  ],
  summary:
    'URL shortener is mainly a read-heavy key-value mapping with careful short-code generation, fast redirects, cache-first reads, async analytics, and abuse controls.',
};

export const practice = {
  prompt: 'Design a URL shortener like bit.ly.',
  stages: [
    {
      q: 'What are the core functional requirements?',
      sample: 'Create short URL, redirect short URL to long URL, optionally support expiry/custom alias/analytics.',
      keywords: ['create', 'redirect', 'expiry', 'analytics'],
    },
    {
      q: 'Is it read-heavy or write-heavy?',
      sample: 'Read-heavy. Redirects are far more frequent than short URL creation.',
      keywords: ['read-heavy', 'redirect'],
    },
    {
      q: 'What are the core components?',
      sample: 'Load balancer, URL API, code generation service, cache, URL database, analytics queue/workers.',
      keywords: ['load balancer', 'cache', 'database', 'code generation', 'queue'],
    },
    {
      q: 'What tradeoff would you discuss?',
      sample: 'Random code vs base62 ID; cache speed vs stale/expiry invalidation; sync vs async analytics.',
      keywords: ['random', 'base62', 'cache', 'async analytics'],
    },
  ],
  summary:
    'Create short URL, redirect short URL to long URL, optionally support expiry/custom alias/analytics. Read-heavy. Redirects are far more frequent than short URL creation. Load balancer, URL API, code generation service, cache, URL database, analytics queue/workers. Random code vs base62 ID; cache speed vs stale/expiry invalidation; sync vs async analytics.',
};
