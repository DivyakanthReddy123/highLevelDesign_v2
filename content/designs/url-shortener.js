/** Design a URL shortener — the canonical read-heavy key-value design (Xu Vol. 1 ch. 8). */
export const guided = {
  id: 'url-shortener',
  title: 'Design a URL Shortener',
  category: 'web-social',
  difficulty: 'medium',
  tags: ['read-heavy', 'base62', 'unique IDs', 'cache', 'redirects'],
  concepts: [
    'requirements',
    'back-of-envelope',
    'read-write-paths',
    'unique-id-generation',
    'bloom-filters',
    'cache-aside',
    'hot-partitions',
    'sharding',
    'rate-limiting',
    'deep-dive-wrap-up',
    'interview-framework',
    'non-functional-requirements',
    'rest-api-design',
  ],
  refs: [
    { src: 'xu1', ch: 8 },
    { src: 'xu1', ch: 7 },
    { src: 'ddia', ch: 6, sec: 'Partitioning by Hash of Key' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'Shorten: a client submits a long URL and gets back a short one, e.g. https://sho.rt/zn9edcu.',
        'Redirect: GET on the short URL answers with an HTTP redirect to the original.',
        'Codes use [0-9a-zA-Z] and should be as short as possible.',
        'Assume links are never edited or deleted (Xu’s scope); custom aliases, expiry and click analytics are stretch goals.',
        'Out of scope: accounts UI, link previews, QR codes.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Redirects are the product: low latency (p99 well under 100 ms server-side) and very high availability, because one dead link breaks every page that embeds it.',
        'Codes must be unique forever; a code is never reassigned.',
        'Durable for at least 10 years.',
        'The creator must be able to use a link immediately after creating it (read-your-writes); other users can see it a few seconds later.',
        'Nice to have: codes that are hard to enumerate, so unlisted links stay unlisted.',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Writes: 100 M new URLs/day ÷ 86,400 s ≈ 1,160/s average, ~3 K/s at peak.',
        'Reads: at a 10:1 read:write ratio, ≈ 11,600 redirects/s average and ~35 K/s at peak, heavily skewed toward a few viral links.',
        'Records: 100 M × 365 days × 10 years = 365 B mappings.',
        'Storage: ~150 B per row (≈100 B URL + code + ID + timestamps) × 365 B ≈ 55 TB before replication. Xu’s chapter reaches 365 TB by multiplying by 10 years twice; always sanity-check units.',
        'Code length: 62^6 ≈ 57 B is too small and 62^7 ≈ 3.5 T is enough for 365 B, so codes are 7 characters.',
        'Cache: the hottest ~20 M mappings × 150 B ≈ 3 GB fits in memory on one node.',
      ],
    },
    {
      name: 'API',
      points: [
        'POST /api/v1/urls { longUrl, customAlias?, expiresAt? } → 201 { code, shortUrl }.',
        'GET /{code} → 301 or 302 with a Location header; 404 for an unknown code, 410 for an expired one.',
        'Optional: GET /api/v1/urls/{code}/stats for click counts.',
        'Creation is rate-limited per API key and IP; redirects are not authenticated.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'url_mapping(id BIGINT PRIMARY KEY, code CHAR(7) UNIQUE, long_url TEXT, long_url_hash BINARY(16), created_at, expires_at NULL).',
        'Over 99% of traffic is a point lookup by code, and rows are written once and never updated, so the store behaves like a key-value table.',
        'The unique constraint on code is the final guard against duplicates, whatever generates the codes.',
        'long_url_hash is only needed to return the existing code for a repeated long URL; skipping that dedup is a valid simplification.',
        'Start with a relational database plus read replicas; at ~55 TB shard by hash of code or move to a key-value store keyed by code.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Write path: API server → ID allocator → Base62-encode → insert the mapping → return the short URL.',
        'Read path: load balancer → redirect service → cache → on a miss, the database → redirect.',
        'Click events are published asynchronously, so analytics can never slow a redirect.',
        'Both tiers are stateless, so they scale horizontally behind load balancers.',
      ],
      diagram: `Client ─POST /urls─► LB ─► Write API ──► ID allocator (leased ranges)
                              │
                              ▼  insert (code UNIQUE)
                        URL store ◄──── read replicas
                              ▲
                              │ miss
Browser ─GET /{code}─► LB ─► Redirect service ─► Cache
                              │
                              └─ click event ─► Queue ─► Analytics`,
    },
    {
      name: 'Deep dive: generating short codes',
      points: [
        'Hash and truncate: take 7 characters of MD5/SHA-1 of the long URL, and on collision append a salt and retry. A repeated URL gets the same code for free, but every attempt needs a uniqueness check (a Bloom filter in front of the database saves most of the lookups).',
        'Random code: generate 7 random characters and insert; the unique constraint rejects collisions. Collisions grow as the keyspace fills: at 365 B of 3.5 T codes used, about 1 insert in 10 needs a retry.',
        'Base62 of a unique ID: no collisions by construction and no lookup before insert, but sequential IDs make codes predictable and enumerable.',
        'Decision: Base62 of a unique ID, the simplest correct option. If enumeration matters, pass the ID through a reversible permutation (for example a keyed Feistel shuffle over the ID space) before encoding.',
      ],
    },
    {
      name: 'Deep dive: the ID allocator',
      points: [
        'A single auto-increment database is a single point of failure and a coordination hop on every write.',
        'Range leasing: each write server claims a block of 1 M IDs with an atomic compare-and-set on a counter row (or in ZooKeeper) and hands them out from memory. A crashed server only wastes the rest of its block.',
        'Snowflake-style 64-bit IDs need no coordination, but the timestamp sits in the high bits, so values quickly exceed 62^7 and encode to 10–11 characters. A compact counter keeps codes at 7.',
        'At ~3 K writes/s across the fleet, 1 M-ID blocks are claimed about 11 times an hour, so the shared counter is nowhere near a bottleneck.',
      ],
    },
    {
      name: 'Deep dive: the redirect path and 301 vs 302',
      points: [
        '301 Moved Permanently is cached by browsers and proxies, so repeat clicks never reach us: less load, but no per-click analytics and no way to retarget or expire a link.',
        '302 Found sends every click through us: accurate analytics and the ability to expire or take down links, at the cost of serving every click.',
        'Pick 302 when analytics or takedowns are requirements and absorb the load with caching; pick 301 when cost and latency dominate.',
        'Unknown codes return 404; cache that negative result for a short TTL so typos and scanners do not hammer the database.',
      ],
    },
    {
      name: 'Deep dive: caching and viral links',
      points: [
        'Mappings are immutable, so cache-aside with a long TTL has no invalidation problem; only takedowns and expiries delete entries.',
        'Traffic is Zipf-like: a small set of codes takes most clicks, so even a few GB of cache reaches a high hit ratio.',
        'A viral link is a hot key: one cache shard takes all its traffic. Add a small in-process LRU cache on each redirect server for the hottest codes, and replicate the cache tier.',
        'With a 95% hit ratio, ~35 K peak redirects/s leave under 2 K/s for the database and its replicas.',
      ],
    },
    {
      name: 'Scaling the store',
      points: [
        'Shard by hash(code): every redirect miss touches exactly one shard and load spreads evenly.',
        'Dedup by long URL then needs a separate index keyed by long_url_hash, itself sharded by that hash; drop dedup if it is not a requirement.',
        'Add read replicas per shard for cache misses; writes at ~3 K/s are modest for a handful of shards.',
        'Replicate across regions asynchronously; return the short URL only after the home-region commit so the creator never sees a 404.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Cache cluster down: redirect servers fall back to replicas with a concurrency limit, and the in-process cache keeps the hottest links alive.',
        'ID coordinator down: servers keep issuing IDs from their current blocks; writes degrade only when blocks run out.',
        'Analytics pipeline down: redirects are unaffected because click events are fire-and-forget into a durable queue.',
        'Region down: GeoDNS shifts traffic to a region holding replicated mappings; links created in the last seconds may be briefly missing there.',
      ],
    },
    {
      name: 'Abuse and security',
      points: [
        'Rate-limit creation per API key and IP to stop bulk spam.',
        'Scan submitted URLs against malware and phishing lists asynchronously, and support takedowns (another reason to prefer 302).',
        'Reserve aliases such as api, admin and login, and validate custom aliases against the same character set.',
        'Non-sequential codes prevent harvesting all links by counting upward.',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Redirect p99 latency and 5xx rate, split by cache hit and miss.',
        'Cache hit ratio and the hottest keys.',
        '404 rate: a spike means scanners or a broken campaign link.',
        'ID-block consumption rate and remaining blocks; creation rate per API key for abuse.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: Base62 over a range-leased counter (7 characters, no collisions), a store sharded by code, cache-aside on the redirect path, asynchronous analytics.',
        'Tradeoffs accepted: sequential IDs need shuffling to resist enumeration; 302 costs load but buys analytics; dedup costs a second index.',
        'Next steps: custom aliases, expiry with a cleanup job, a click-stream aggregation pipeline, active-active reads across regions.',
      ],
    },
  ],
  summary:
    'A URL shortener is a read-heavy key-value mapping: about 1.2 K creates/s and 12 K redirects/s on average, 365 B mappings over 10 years (~55 TB). Creation takes an ID from a range-leased counter and Base62-encodes it into a 7-character code (62^7 ≈ 3.5 T), stored in a database sharded by code with a unique constraint. Redirects go through cache-aside, since mappings never change, and return 302 to keep analytics and takedowns possible, or 301 to shed load. Click events flow through a queue so analytics never slows a redirect. Rate limits, URL scanning and non-sequential codes handle abuse; the key metrics are redirect p99, cache hit ratio and ID-block usage.',
};

export const practice = {
  prompt:
    'Design a URL shortener like bit.ly. It creates 100 M short links per day, reads outnumber writes 10 to 1, and links must work for 10 years.',
  stages: [
    {
      q: 'Which functional and non-functional requirements do you confirm before designing?',
      sample:
        'Functionally: create a short URL from a long one and redirect from the short URL to the original; codes use [0-9a-zA-Z] and should be as short as possible; links are not edited, with custom aliases and expiry as options. Non-functionally: redirects need low latency and very high availability, codes must be unique forever, data must last 10 years, and the creator should be able to use the link immediately.',
      keywords: [
        ['shorten', 'create'],
        'redirect',
        ['short as possible', 'length', 'characters'],
        ['availability', 'available'],
        ['unique', 'collision'],
        ['latency', 'fast'],
      ],
    },
    {
      q: 'Estimate write QPS, read QPS, the number of records over 10 years, storage, and the code length you need.',
      sample:
        '100 M/day ÷ 86,400 s ≈ 1,160 writes/s, ~3 K at peak; with 10:1 reads that is ≈ 11,600 redirects/s. Over 10 years: 100 M × 3,650 days = 365 B records; at ~150 B per row that is ~55 TB before replication. 62^7 ≈ 3.5 T exceeds 365 B, so 7 characters suffice.',
      keywords: [['per second', 'qps', '/s'], ['365 billion', '365 b', 'billion'], ['tb', 'terabyte'], ['62', 'base62', 'base 62'], 'peak'],
    },
    {
      q: 'Define the API and the data model, and say which store you would start with.',
      sample:
        'POST /api/v1/urls with longUrl (optional alias and expiry) returns the code and short URL; GET /{code} returns a 301 or 302 with a Location header, or 404. Table url_mapping(id, code UNIQUE, long_url, created_at, expires_at). Almost all traffic is a point lookup by code on immutable rows, so start with a relational database plus read replicas and shard by hash of code, or use a key-value store keyed by code.',
      keywords: [
        ['post', 'create'],
        ['get', 'lookup'],
        ['301', '302'],
        ['unique', 'constraint', 'index'],
        ['key value', 'key-value', 'shard'],
      ],
    },
    {
      q: 'How do you generate the short codes? Compare at least two approaches and pick one.',
      sample:
        'Hashing the long URL and keeping 7 characters gives the same code for the same URL but collides, so each insert needs a uniqueness check, cheaper with a Bloom filter. Random codes also collide as the space fills. Base62 of a unique numeric ID never collides and needs no lookup; IDs come from blocks leased by each server, and a reversible shuffle hides the sequence if enumeration matters. I would pick Base62 over leased ID ranges.',
      keywords: [
        ['hash', 'md5', 'sha'],
        ['collision', 'collide'],
        ['base62', 'base 62'],
        ['unique id', 'counter', 'id generator', 'range'],
        ['predictable', 'enumerate', 'enumeration', 'sequential', 'shuffle'],
      ],
    },
    {
      q: 'Walk through the redirect path. How does it stay fast when one link goes viral, and should it return 301 or 302?',
      sample:
        'The redirect service checks a cache keyed by code and falls back to a read replica on a miss, then answers with the redirect. Mappings never change, so cache-aside with a long TTL works and the hit ratio is high because traffic is skewed. A viral link is a hot key, so each redirect server also keeps a small in-process LRU cache. Return 302 if we need click analytics or takedowns; 301 lets browsers cache the redirect and cuts load.',
      keywords: ['cache', ['hot key', 'viral', 'hot'], ['replica', 'database'], ['in-process', 'local cache', 'lru'], ['301', '302']],
    },
    {
      q: 'What fails in this design, and what does the user see in each case?',
      sample:
        'If the cache fails, redirect servers fall back to replicas behind a concurrency limit and the local cache keeps hot links alive. If the ID coordinator fails, servers keep issuing IDs from their current blocks. Analytics is asynchronous, so its failure never affects redirects. Creation is rate-limited against abuse, and mappings replicate across regions so a regional outage only loses links created seconds earlier.',
      keywords: [
        ['cache', 'fallback'],
        ['id', 'block', 'range'],
        ['async', 'queue', 'analytics'],
        ['rate limit', 'rate-limit', 'abuse'],
        ['region', 'replicate', 'replication', 'replica'],
      ],
    },
  ],
  summary:
    'I would build a read-heavy key-value service. Creation takes an ID from a range-leased counter, Base62-encodes it into a 7-character code, and stores code → long URL with a unique constraint in a database sharded by code. Redirects check a cache, fall back to replicas, and return 302 to keep analytics (301 if load matters more). Analytics runs off a click-event queue. At 1.2 K writes/s, 12 K reads/s and 365 B records (~55 TB), the main risks are hot links, handled with layered caching, and the ID allocator, handled by leasing blocks. Rate limiting and URL scanning cover abuse.',
};
