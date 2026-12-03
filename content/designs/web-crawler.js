/** Design Web Crawler. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'web-crawler',
  title: 'Design Web Crawler',
  category: 'web-social',
  difficulty: 'hard',
  tags: ['crawl', 'queue', 'dedup', 'storage', 'politeness'],
  concepts: [],
  refs: [{ text: 'Alex Xu Vol.1: Web Crawler' }, { text: 'DDIA Ch.11: Stream Processing' }],
  steps: [
    {
      name: 'Problem understanding',
      points: [
        'Build a system that discovers web pages, downloads them, extracts links, and stores crawled content for indexing or analysis.',
        'Scope should clarify whether this is general web search scale or domain-limited crawling.',
      ],
    },
    {
      name: 'Clarifying questions',
      points: [
        'Ask crawl scale, freshness, allowed domains, robots.txt handling, duplicate detection, content types, politeness requirements, and whether indexing/ranking is in scope.',
      ],
    },
    {
      name: 'Functional requirements',
      points: [
        'Seed URLs, fetch pages, parse links, schedule newly discovered URLs, avoid duplicates, respect robots.txt, store page content/metadata, and expose crawl status.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'High throughput, fault tolerance, bounded duplicate work, politeness per host, retry safety, observability, and horizontal scalability.',
      ],
    },
    {
      name: 'High-level architecture',
      points: [
        'Use a URL frontier to prioritize and schedule URLs.',
        'Fetcher workers download pages.',
        'Parser workers extract links.',
        'Dedup service prevents repeated crawling.',
        'Storage keeps raw pages and metadata.',
      ],
      diagram: `Seed URLs → URL Frontier / Scheduler → Fetcher Workers
                         │               │
                         │               ├─► Robots / Politeness Check
                         │               └─► Raw Page Store
                         ▼
                    Parser Workers → Link Extractor → Dedup → Frontier`,
    },
    {
      name: 'Data model',
      points: [
        'URL table: url_hash, normalized_url, host, status, next_crawl_at, last_crawled_at.',
        'Page metadata: url_hash, content_hash, fetch_status, content_type, checksum, storage_pointer.',
        'Host policy: host, crawl_delay, robots_rules.',
      ],
    },
    {
      name: 'URL normalization and dedup',
      points: [
        'Normalize URLs by lowercasing host, removing fragments, sorting query params when safe, and canonicalizing redirects.',
        'Use URL hash for URL-level dedup and content hash/simhash for near-duplicate content.',
      ],
    },
    {
      name: 'Politeness and rate limiting',
      points: [
        'The crawler should not overload one site.',
        'Partition frontier by host and apply per-host crawl delay, robots.txt rules, and max concurrent fetches per domain.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Fetcher timeouts and transient HTTP failures are retried with backoff.',
        'Permanent 4xx can be marked terminal.',
        'Poison URLs go to DLQ or quarantine.',
        'Workers must be idempotent because URL jobs can be retried.',
      ],
    },
    {
      name: 'Bottlenecks and scaling',
      points: [
        'Bottlenecks include DNS lookup, network bandwidth, parser CPU, frontier hot hosts, and storage write throughput.',
        'Scale fetchers horizontally and partition frontier by host or URL hash.',
      ],
    },
    {
      name: 'Tradeoffs',
      points: [
        'Freshness requires recrawling often, increasing cost and politeness pressure.',
        'Strict duplicate detection saves work but adds compute/memory.',
        'BFS finds nearby pages quickly but priority scheduling is better for important pages.',
      ],
    },
    {
      name: 'Final 60-second answer',
      points: [
        'I would use a URL frontier with host-level politeness, fetcher workers, parser workers, URL/content dedup, raw page storage, and retryable queues.',
        'I would monitor crawl throughput, fetch latency, error rates, duplicate rate, queue depth, and per-host throttling.',
      ],
    },
  ],
  summary:
    'A web crawler is mainly a scheduling, deduplication, and politeness problem. The clean answer is URL frontier, fetch workers, parser workers, robots/rate limiting, duplicate detection, durable storage, and observable retry handling.',
};

export const practice = {
  prompt: 'Design a scalable web crawler that discovers and downloads pages for search indexing.',
  stages: [
    {
      q: 'What should you clarify first?',
      sample:
        'Clarify crawl scale, seed URLs, freshness, allowed domains, robots.txt, duplicate handling, content types, and whether ranking/indexing is in scope.',
      keywords: ['scale', 'freshness', 'robots.txt', 'duplicates', 'scope'],
    },
    {
      q: 'What is the high-level architecture?',
      sample:
        'Use a URL frontier/scheduler, fetcher workers, robots/politeness service, parser workers, dedup service, raw page store, and metadata DB.',
      keywords: ['URL frontier', 'fetcher', 'parser', 'dedup', 'storage'],
    },
    {
      q: 'How do you avoid duplicate crawling?',
      sample:
        'Normalize URLs, hash canonical URLs, track seen URLs, follow redirects carefully, and optionally detect near-duplicate content with content hashes or simhash.',
      keywords: ['normalize', 'hash', 'seen URLs', 'redirects', 'content hash'],
    },
    {
      q: 'How do you protect external sites?',
      sample:
        'Respect robots.txt, use per-host rate limits, limit concurrent fetches per host, and schedule by host to avoid hammering one domain.',
      keywords: ['robots.txt', 'per-host', 'rate limit', 'concurrent fetches'],
    },
    {
      q: 'What metrics matter?',
      sample:
        'Crawl throughput, fetch latency, HTTP error rate, queue depth, duplicate rate, robots blocks, per-host throttling, and storage write failures.',
      keywords: ['throughput', 'latency', 'error rate', 'queue depth', 'duplicate rate'],
    },
  ],
  summary:
    'Clarify crawl scale, seed URLs, freshness, allowed domains, robots.txt, duplicate handling, content types, and whether ranking/indexing is in scope. Use a URL frontier/scheduler, fetcher workers, robots/politeness service, parser workers, dedup service, raw page store, and metadata DB. Normalize URLs, hash canonical URLs, track seen URLs, follow redirects carefully, and optionally detect near-duplicate content with content hashes or simhash. Respect robots.txt, use per-host rate limits, limit concurrent fetches per host, and schedule by host to avoid hammering one domain. Crawl throughput, fetch latency, HTTP error rate, queue depth, duplicate rate, robots blocks, per-host throttling, and storage write failures.',
};
