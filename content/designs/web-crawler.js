/** Design a web crawler for search-engine indexing (Xu Vol. 1 ch. 9). */
export const guided = {
  id: 'web-crawler',
  title: 'Design a Web Crawler',
  category: 'web-social',
  difficulty: 'hard',
  tags: ['URL frontier', 'politeness', 'Bloom filter', 'deduplication', 'BFS'],
  concepts: [
    'back-of-envelope',
    'bloom-filters',
    'consistent-hashing',
    'sharding',
    'message-queues',
    'dns-geodns',
    'object-storage',
    'partial-failures-timeouts',
    'retries-backoff',
    'fault-tolerance',
  ],
  refs: [
    { src: 'xu1', ch: 9 },
    { src: 'xu1', ch: 5 },
    { src: 'ddia', ch: 8, sec: 'Timeouts and Unbounded Delays' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'Purpose: discover and download pages for search-engine indexing (Xu’s scope). Web archiving, web mining and copyright monitoring run the same loop with a different scope and retention.',
        'Scale: 1 billion pages per month, HTML only. Images, PDFs and video are out of scope but must be addable later without a redesign.',
        'Newly added and edited pages must be picked up, so the crawler revisits pages; it is not a one-pass download.',
        'Keep crawled HTML for 5 years, and ignore pages whose content duplicates a page already stored.',
        'Out of scope: building the index, ranking and serving queries. The crawler’s outputs are stored pages plus a “page crawled” event per page for the indexer.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Scalability: billions of pages are only reachable by fetching in parallel across many servers and threads.',
        'Robustness: malformed HTML, unresponsive servers, crashes and malicious links are routine, and none of them may stop the crawl.',
        'Politeness: an unthrottled crawler can send one site thousands of requests per second, which looks like a denial-of-service attack. Each host gets one request in flight with a pause between requests.',
        'Extensibility: a new content type is a new module, not a redesign.',
        'Throughput over latency: no user waits on any single fetch. Success is pages per second, freshness of important pages and little wasted work on duplicates, traps and spam.',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Fetch rate: a month is 30 × 86,400 s ≈ 2.6 M s, so 1 B pages ÷ 2.6 M s ≈ 390, call it 400 pages/s. Xu plans for 2× at peak: 800 pages/s.',
        'Storage: 1 B pages × 500 KB (Xu’s assumed average page) = 500 TB per month; × 12 months × 5 years = 30 PB before replication. The book’s arithmetic holds, but 500 KB is a generous average for HTML alone and HTML compresses well, so treat 30 PB as an upper bound.',
        'Bandwidth: 400 pages/s × 500 KB = 200 MB/s ≈ 1.6 Gbps on average, about 3.2 Gbps at peak.',
        'Concurrency (Little’s law): if a fetch takes about 1 s (assumption), 800 pages/s keeps ~800 downloads in flight. That suits a few servers running asynchronous I/O, not one blocked thread per fetch.',
        'Dedup load: assuming 50 links per page, 400 pages/s produces ~20 K “URL seen?” checks/s; assume the set of distinct URLs grows to about 10 B.',
      ],
    },
    {
      name: 'API and module interfaces',
      points: [
        'Control plane: POST /v1/crawls { seeds[], scope (allowed domains or URL patterns), maxDepth, recrawlPolicy } → 201 { crawlId }; GET /v1/crawls/{crawlId} → { status, pagesFetched, frontierSize, errorRate }.',
        'Host policy: PUT /v1/hosts/{host}/policy { blocked, maxFetchesPerMinute, urlFilters[] } lets an operator exclude a spider trap or slow down a fragile site without a deploy.',
        'Frontier RPCs: enqueue(urls[], priority) from the link pipeline; dequeue(workerId) → { url, host, leaseId }; complete(leaseId, outcome). A dequeued URL is leased, not removed, so a crashed worker’s URLs are handed out again.',
        'Output: a page_crawled event { url, finalUrl, statusCode, contentHash, storageRef, fetchedAt } on a log the indexer consumes, so indexing never slows crawling.',
        'Plug-in modules: every downloader implements fetch(url) and every processor implements process(page), so a PNG downloader or a copyright web monitor plugs in beside the HTML modules (Xu’s extensibility example).',
      ],
    },
    {
      name: 'Data model',
      points: [
        'url_record, keyed by url_hash (a 64-bit fingerprint of the normalized URL): url, host, depth, priority, status, last_crawled_at, next_crawl_at, etag, last_modified, content_hash, times_changed. This is Xu’s URL storage plus the history that recrawl scheduling needs.',
        'host_record, keyed by host: parsed robots.txt rules and when they were fetched, resolved IPs with an expiry, next_allowed_fetch_at, the assigned back queue (the politeness mapping table), pages discovered and recent error counts.',
        'Page bodies: compressed HTML appended to large files in object storage or HDFS (WARC-style), addressed by (file, offset). Popular content is also cached in memory, as Xu suggests.',
        'Dedup sets: “URL seen?” is a Bloom filter or a hash set of URL fingerprints; “content seen?” is a set of page checksums.',
        'Store choice: billions of rows read and written by key with no joins suit a wide-column or key-value store such as Bigtable, HBase or Cassandra. Partition url_record by url_hash for even load and host_record by host.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Seed URLs start the crawl. To cover the whole web, split the URL space by country or by topic (shopping, sports, healthcare) and seed each part with well-linked sites.',
        'Fetch: an HTML downloader takes a URL from the URL frontier, resolves the host through the DNS resolver, confirms that robots.txt allows the path and downloads the page.',
        'Check: the content parser validates the HTML in its own tier, because parsing inside the crawl servers would slow downloads; “content seen?” then drops the page if identical content is already stored.',
        'Expand: the link extractor turns relative links into absolute URLs; the URL filter drops excluded content types, file extensions, error links and blocklisted sites; “URL seen?” drops URLs already crawled or already queued.',
        'Unseen URLs enter the frontier and URL storage, closing the loop.',
      ],
      diagram: `Seed URLs ─► URL frontier ─dequeue─► HTML downloader ◄─IP─ DNS cache
                  ▲                       │ page (robots.txt allowed)
                  │                       ▼
                  │                 Content parser ─malformed─► drop
                  │                       │ valid HTML
                  │                       ▼
                  │                 Content seen? ─duplicate─► drop
                  │                       │ new ─store─► Content storage
                  │ enqueue               ▼
             URL seen? ◄─ URL filter ◄─ Link extractor
                  │ record
                  ▼
             URL storage`,
    },
    {
      name: 'Crawl order: BFS vs DFS',
      points: [
        'The web is a directed graph: pages are nodes and hyperlinks are edges, so crawling is a graph traversal that starts from the seeds.',
        'DFS is a poor fit: paths can run arbitrarily deep, so a few sites, or a trap, absorb the crawl before it reaches the rest of the web.',
        'BFS with a FIFO queue is the usual starting point, but plain BFS has two flaws. Most links on a page point back to the same host, so parallel workers flood that host; and FIFO order treats a random forum post like a site’s home page.',
        'Decision: keep BFS’s breadth but replace the single FIFO with a URL frontier, where front queues order by priority and back queues enforce politeness. The cost is a much more complex queue, and crawl order is no longer strictly breadth-first.',
      ],
    },
    {
      name: 'Deep dive: politeness with per-host queues',
      points: [
        'Goal: one download at a time per host, with a pause between downloads. A queue router looks up a mapping table (host → back queue) and appends each URL to its host’s FIFO back queue, so every queue b1…bn holds exactly one host.',
        'A queue selector binds each worker thread to one back queue; the worker downloads that host’s pages one at a time and pauses between them.',
        'Pause length: a common heuristic (beyond Xu) waits about 10× as long as the last fetch from that host took, so slow, struggling servers automatically get fewer requests.',
        'Refinement (beyond Xu): instead of pinning workers to queues, keep a min-heap of back queues keyed by each host’s next allowed fetch time. A free worker takes the earliest ready host, and an emptied queue is refilled with a new host from the front queues.',
        'Throughput math (assumed timings): a 0.5 s fetch plus a 5 s pause yields ~0.18 pages/s per host, so 400 pages/s needs ~2,200 hosts in rotation at all times.',
        'Decision: per-host back queues with one fetch in flight per host. Cost: per-host state and timers, and a huge site such as wikipedia.org is crawled at its polite pace no matter how many servers we add.',
      ],
    },
    {
      name: 'Deep dive: priority and freshness',
      points: [
        'A site’s home page is worth more than a random forum post that mentions it, so a prioritizer scores each URL by PageRank, site traffic and how often the page changes.',
        'Front queues f1…fn each hold one priority band. The front selector picks a queue at random with a bias toward high bands, so important URLs go first while low bands still drain. Front queues feed the back queues; together they form the frontier.',
        'Freshness: schedule recrawls from each page’s change history (shorten the interval when the page changed since the last visit, lengthen it when it did not), and revisit important pages first and more often.',
        'Budget math: refreshing the top 10 M pages daily costs 300 M fetches a month, 30% of the 1 B budget; refreshing 100 M pages daily would need 3× the whole budget.',
        'Conditional GETs with If-Modified-Since, or If-None-Match carrying the stored ETag, let an unchanged page cost a 304 response instead of a full download.',
        'Decision: priority bands with biased selection plus adaptive recrawl intervals. Cost: scores depend on link-graph signals computed offline, and low-priority pages can stay stale for weeks.',
      ],
      diagram: `URLs ─► Prioritizer ─► front queues f1 … fn (one per priority band)
                            │ front selector: random, biased to high bands
                            ▼
                       Queue router ◄─lookup─ mapping table (host → queue)
                            │
                            ▼
                       back queues b1 … bm (one host each)
                            │ queue selector: worker ↔ back queue
                            ▼
                       workers (one fetch per host, then a pause)`,
    },
    {
      name: 'Deep dive: URL and content deduplication',
      points: [
        'Normalize first: lowercase the scheme and host, drop the fragment and default port, resolve ./ and ../, and strip session IDs and tracking parameters. Otherwise one page enters the frontier under many spellings.',
        '“URL seen?” as a Bloom filter: about 9.6 bits per URL at a 1% false-positive rate, so 10 B URLs need ~12 GB of RAM. A false positive makes a new URL look seen, so that page is skipped (missed), never fetched twice.',
        '“URL seen?” as a hash set of 8-byte fingerprints: exact, but 10 B × 8 B = 80 GB before overhead, so it lives on disk or across shards with a memory cache of popular URLs.',
        '“Content seen?”: about 29% of pages duplicate other pages (the figure Xu cites). Comparing documents character by character does not scale, so compare a checksum of each page with the stored checksums and drop matches.',
        'Exact checksums miss near-duplicates, such as one article under different ads or timestamps. SimHash-style fingerprints, where similar pages differ in only a few bits, catch those (beyond Xu).',
        'Decision: normalized URLs in a Bloom filter sharded by URL hash, and exact content checksums. Cost: up to ~1% of new URLs are silently skipped, and near-duplicates are stored until SimHash is added.',
      ],
    },
    {
      name: 'Deep dive: the HTML downloader',
      points: [
        'robots.txt (the Robots Exclusion Protocol) tells crawlers which paths they may fetch, per user agent. Check it before crawling a host, but cache the parsed rules in the host record and refresh them periodically, for example daily (assumption), instead of downloading the file before every page.',
        'DNS is a hidden bottleneck: a lookup takes 10–200 ms, and synchronous resolver interfaces block the calling thread. Keep a local host → IP cache refreshed by a scheduled job, and resolve asynchronously.',
        'Distributed crawl: partition the URL space so each downloader server, with many threads or async connections, owns a subset of hosts.',
        'Locality: run crawl servers, with their caches, queues and storage, in several regions, and fetch each site from the nearest one.',
        'Short timeouts: cap connect time, total download time and page size, so an unresponsive or endless server costs seconds before the worker moves on.',
        'Decision: cached robots.txt rules and DNS answers, async I/O and regional crawl pods. Cost: a robots.txt change is honored only after the next refresh, and short timeouts skip some slow but valid pages until a retry.',
      ],
    },
    {
      name: 'Deep dive: spider traps, noise and JavaScript',
      points: [
        'A spider trap generates endless URLs: infinitely deep paths such as /foo/bar/foo/bar/…, a calendar whose “next month” link never ends, or session IDs in every link.',
        'Defenses: a maximum URL length (Xu’s fix), caps on depth and on pages per host, and flagging hosts whose page count explodes. An operator confirms the trap, then excludes the site or adds a custom URL filter.',
        'Data noise such as advertisements, code snippets and spam URLs adds nothing to the index. Filter it out, and add an anti-spam classifier so low-quality pages do not consume finite storage and crawl budget.',
        'JavaScript-heavy pages build their links in the browser, so parsing the raw HTML misses them. Render such pages in a headless browser first (dynamic rendering), then parse the result.',
        'Decision: render only hosts whose raw HTML yields few links but heavy scripts, in a separate rendering pool. Cost: rendering takes far more CPU and memory than parsing, so script-heavy pages reach the index later.',
      ],
    },
    {
      name: 'Scaling and bottlenecks',
      points: [
        'Frontier storage: hundreds of millions of pending URLs (500 M × ~100 B ≈ 50 GB, assumed) are too many for memory and too slow to serve from disk alone. Keep the queues on disk and hold each queue’s head and tail in memory buffers that are flushed periodically.',
        'Partition by host with consistent hashing: each crawl node owns a set of hosts and their queues, so politeness is enforced locally with no cross-node coordination, and adding or removing a node moves only ~1/N of the hosts.',
        'Extracted links for hosts owned by another node are forwarded to that node in batches; “URL seen?” filters are sharded by URL hash.',
        'Downloaders and parsers keep no state of their own, so they scale horizontally to hundreds or thousands of servers; URL, host and content stores are sharded and replicated.',
        'At 10× (10 B pages a month ≈ 4 K pages/s): ~16 Gbps of downloads, ~200 K “URL seen?” checks/s and ~22,000 hosts in polite rotation. Regional bandwidth and the supply of distinct ready hosts run out first, so add regions and widen the host mix.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Downloader crash: its URLs were leased, not removed, so they return to the frontier when the lease expires. A repeated fetch is harmless because records are keyed by URL and content hash, and consistent hashing hands the node’s hosts to its neighbors.',
        'Crawl node crash: queues, “URL seen?” filters and host state are checkpointed to durable storage, so a disrupted crawl restarts from the last snapshot instead of from the seeds.',
        'Site errors: retry timeouts and 5xx responses with exponential backoff and an attempt cap; treat 429 or 503 as a signal to lengthen that host’s pause; mark 404 and 410 as gone.',
        'Bad input: malformed HTML or a parser exception fails only that page. Catch it, log it and move on; validate data at each stage so one page never crashes a worker.',
        'Dependency outages: serve DNS answers from cache past their refresh time; if content storage is down, stop dequeuing (backpressure) rather than download pages that cannot be kept.',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Pages fetched per second against the 400/s target, split by HTTP status class and region.',
        'Frontier health: queue depth, age of the oldest URL in the top priority band, and the number of hosts ready to fetch.',
        'Politeness: peak requests per host per minute and robots.txt violations, which must stay at zero; page someone on any breach, because it harms the sites we crawl.',
        'Efficiency: duplicate-content rate (around 30% is normal; a jump means a trap or a bug), DNS cache hit ratio and lookup latency, timeout rate.',
        'Freshness and capacity: median time since the last crawl of top-priority pages, and the Bloom filter’s fill ratio, which predicts its false-positive rate.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: a URL frontier with priority front queues and per-host back queues, stored on disk behind memory buffers; a Bloom filter for “URL seen?” and checksums for “content seen?”; cached robots.txt and DNS; hosts spread across nodes with consistent hashing; checkpointed crawl state.',
        'Tradeoffs accepted: up to ~1% of new URLs skipped by Bloom false positives, big sites crawled slowly for politeness, near-duplicates stored until SimHash is added, rendering only for script-heavy hosts.',
        'Next steps: an anti-spam and page-quality filter, near-duplicate detection, crawl analytics to tune priorities and recrawl intervals, and more content types through new modules.',
      ],
    },
  ],
  summary:
    'Crawling 1 B HTML pages a month means ~400 pages/s (800 at peak), ~200 MB/s of downloads and 500 TB a month, 30 PB over 5 years. Seed URLs enter a URL frontier; downloaders resolve DNS through a cache, check cached robots.txt rules and fetch with short timeouts; a parser validates the HTML; a content checksum drops duplicate pages (about 30% of the web); extracted links are normalized, filtered and checked against a Bloom filter before entering the frontier. The frontier is the core: front queues order URLs by priority (PageRank, traffic, change rate) and back queues hold one host each, so each site sees one fetch at a time with a pause. Queues live on disk behind memory buffers, hosts are spread across nodes with consistent hashing, and crawl state is checkpointed. URL length and per-host caps stop spider traps, and script-heavy pages are rendered in a headless browser.',
};

export const practice = {
  prompt:
    'Design a web crawler for a search engine. It downloads 1 billion HTML pages per month, picks up new and edited pages, and keeps the HTML for 5 years.',
  stages: [
    {
      q: 'What do you clarify before designing, and which qualities must the crawler have?',
      sample:
        'The purpose (search indexing), the scale (1 billion pages a month), the content types (HTML only), whether new and edited pages must be recrawled, how long to keep pages (5 years) and what to do with duplicate content (ignore it). The crawler must be scalable through parallel fetching, robust against bad HTML and dead servers, polite to every site, and extensible to new content types.',
      keywords: [
        ['indexing', 'search'],
        ['billion', 'scale'],
        'html',
        ['duplicate', 'dedup'],
        ['polite', 'politeness'],
        ['extensible', 'extensibility', 'robust'],
      ],
    },
    {
      q: 'Estimate the average and peak crawl rate, the download bandwidth and the storage for 5 years.',
      sample:
        '1 billion pages ÷ about 2.6 million seconds in a month ≈ 400 pages per second, so plan for 800 at peak. At 500 KB per page that is 500 TB per month and 30 PB over 5 years before replication, plus about 200 MB/s, or 1.6 Gbps, of download bandwidth. Each page carries dozens of links, so URL-seen checks run at tens of thousands per second.',
      keywords: [
        ['400', 'per second'],
        ['peak', '800'],
        ['500 tb', 'terabyte'],
        ['30 pb', 'petabyte'],
        ['bandwidth', 'gbps'],
      ],
    },
    {
      q: 'Which interfaces does the crawler expose internally, and what data does it keep where?',
      sample:
        'The frontier exposes enqueue and a leased dequeue, and each finished page is published as an event for the indexer. URL records are keyed by a fingerprint of the normalized URL in a wide-column store; host records hold cached robots.txt rules, resolved IPs and the next allowed fetch time; page HTML goes compressed into object storage. A Bloom filter answers URL seen and a set of checksums answers content seen.',
      keywords: [
        ['enqueue', 'dequeue'],
        ['fingerprint', 'url hash'],
        ['robots', 'host record'],
        ['object storage', 'blob'],
        ['checksum', 'content hash'],
        ['bloom filter', 'bloom'],
      ],
    },
    {
      q: 'Walk through one turn of the crawl loop, from the frontier back to the frontier.',
      sample:
        'A downloader dequeues a URL from the frontier, resolves the host through a DNS cache, checks the cached robots.txt rules and downloads the page with a short timeout. The parser validates the HTML, and the content-seen check drops the page if its checksum is already stored; otherwise the page is saved and the link extractor turns its links into absolute URLs. The URL filter removes excluded types and blocklisted sites, the URL-seen check removes known URLs, and the rest are enqueued in the frontier and recorded in URL storage.',
      keywords: [
        'frontier',
        'dns',
        ['robots', 'robots.txt'],
        ['content seen', 'checksum'],
        ['link extractor', 'extract'],
        ['url seen', 'bloom'],
      ],
    },
    {
      q: 'How does the URL frontier enforce politeness and priority at the same time?',
      sample:
        'Front queues handle priority: a prioritizer scores each URL by PageRank, traffic and update frequency, and a selector picks front queues at random with a bias toward high priority. Back queues handle politeness: a router uses a host-to-queue mapping table so each back queue holds one host, and each worker downloads from one queue at a time with a delay between fetches. The queues live on disk with in-memory buffers because the frontier holds hundreds of millions of URLs.',
      keywords: [
        ['front queue', 'prioritizer'],
        ['back queue', 'one host', 'per host'],
        ['mapping table', 'mapping'],
        ['delay', 'pause'],
        ['bias', 'weighted'],
        ['disk', 'buffer'],
      ],
    },
    {
      q: 'What goes wrong in a crawl of this size, and how does the design keep going?',
      sample:
        'Downloaders crash, so dequeued URLs are leased and return to the frontier when the lease expires, and consistent hashing moves the dead node’s hosts to its neighbors. Crawl state is checkpointed, so a failed crawl resumes from the last snapshot. Slow or dead servers hit short timeouts and retries with backoff, and spider traps are cut off by a maximum URL length and per-host page caps. A Bloom filter false positive skips a page we never crawled, which we accept at about 1%.',
      keywords: [
        ['lease', 'leased'],
        'consistent hashing',
        ['checkpoint', 'crawl state', 'snapshot'],
        ['timeout', 'backoff'],
        ['spider trap', 'trap'],
        ['false positive', 'bloom'],
      ],
    },
  ],
  summary:
    'I would build the crawl loop around a URL frontier. At 1 B pages a month that is ~400 pages/s (800 at peak), ~1.6 Gbps of downloads and up to 30 PB over 5 years. Downloaders take leased URLs, resolve DNS from a cache, obey cached robots.txt rules and use short timeouts; a parser validates pages; a checksum drops duplicate content; extracted links are normalized, filtered and checked against a Bloom filter. In the frontier, front queues order URLs by priority and back queues hold one host each, so every site gets one fetch at a time with a pause; recrawl intervals follow each page’s change history. Hosts are spread across nodes with consistent hashing, queues sit on disk behind memory buffers, and crawl state is checkpointed. URL length and per-host caps stop spider traps.',
};
